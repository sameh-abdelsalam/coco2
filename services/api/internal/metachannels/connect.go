package metachannels

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/metaver"
)

// Config is the Meta app as the connect flow needs it (server env, docs/09).
type Config struct {
	AppID, AppSecret string
	// Facebook Login for Business configurations: pages + Instagram, and WhatsApp Embedded Signup.
	ConfigPages, ConfigWhatsApp string
	// ConfigAds: Facebook Login for Business with a business system-user token (ads, pixel, catalog).
	ConfigAds string
	// DashboardURL: Facebook sends the merchant back to <DashboardURL>/messages/channels, where the
	// signed-in dashboard finishes the connect (POST /admin/meta/connect).
	DashboardURL string
	// ServerSecret (APP_SECRET) signs the state and seals the channel tokens.
	ServerSecret string
	// SystemToken is CoCo's own system-user token (never expires) and SystemUserID that user. The
	// merchant's Embedded Signup token ends in 60 days, so CoCo's system user is added to every
	// connected WhatsApp account and all WhatsApp calls use this token.
	SystemToken, SystemUserID string
	// LinkBase is CoCo's address for template link buttons (https://<BASE_DOMAIN>, buttons open /m/<token>).
	LinkBase string
}

// Handler connects and lists a store's channels and serves its inbox.
type Handler struct {
	pool *pgxpool.Pool
	seal *sealer
	cfg  Config
	// media holds the chats' pictures, videos and voices (media.go); off until WithMedia.
	media mediaStore
	// limit caps saves of the merchant own wording (own_api.go); nil allows all (tests).
	limit interface {
		Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, int, time.Duration, error)
	}
}

// WithLimiter sets the limiter of the merchant own wording saves.
func (h *Handler) WithLimiter(l interface {
	Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, int, time.Duration, error)
}) *Handler {
	h.limit = l
	return h
}

func NewHandler(pool *pgxpool.Pool, cfg Config) (*Handler, error) {
	s, err := newSealer(cfg.ServerSecret)
	if err != nil {
		return nil, err
	}
	return &Handler{pool: pool, seal: s, cfg: cfg}, nil
}

// OwnerRoutes: connecting and removing channels is the owner's, like linking WhatsApp.
func (h *Handler) OwnerRoutes(r chi.Router) {
	r.Get("/meta/connect-url", h.connectURL)
	r.Post("/meta/connect", h.finishConnect)
	r.Get("/meta/channels", h.listChannels)
	r.Delete("/meta/channels/{id}", h.disconnect)
	r.Get("/meta/ads", h.adsState)
	r.Put("/meta/ads", h.chooseAds)
	r.Delete("/meta/ads", h.disconnectAds)
	r.Put("/meta/ads/rate", h.setRate)
	r.Get("/meta/audiences", h.listAudiences)
	r.Put("/meta/audiences/{kind}", h.setAudience)
	r.Get("/meta/catalog", h.catalogState)
	r.Put("/meta/catalog", h.chooseCatalog)
	r.Delete("/meta/catalog", h.unlinkCatalog)
	h.confirmRoutes(r)
	h.templateRoutes(r)
	r.Get("/meta/comment-reply", h.getCommentRule)
	r.Put("/meta/comment-reply", h.saveCommentRule)
	r.Get("/meta/channels/{id}/posts", h.listPosts)
	r.Put("/meta/channels/{id}/posts/{post}/reply", h.savePostRule)
	r.Delete("/meta/channels/{id}/posts/{post}/reply", h.removePostRule)
}

func (h *Handler) redirectURI() string { return h.cfg.DashboardURL + "/messages/channels" }

const stateTTL = 15 * time.Minute

func (h *Handler) sign(payload string) string {
	m := hmac.New(sha256.New, []byte("coco/metachannels/state/v1|"+h.cfg.ServerSecret))
	m.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

// makeState is "<tenant>.<kind>.<unix>.<sig>".
func (h *Handler) makeState(tid uuid.UUID, kind string, now time.Time) string {
	p := tid.String() + "." + kind + "." + strconv.FormatInt(now.Unix(), 10)
	return p + "." + h.sign(p)
}

func (h *Handler) readState(state string, now time.Time) (uuid.UUID, string, error) {
	parts := strings.Split(state, ".")
	if len(parts) != 4 {
		return uuid.Nil, "", errors.New("bad state")
	}
	p := strings.Join(parts[:3], ".")
	if !hmac.Equal([]byte(h.sign(p)), []byte(parts[3])) {
		return uuid.Nil, "", errors.New("bad state signature")
	}
	at, err := strconv.ParseInt(parts[2], 10, 64)
	if err != nil || now.Sub(time.Unix(at, 0)) > stateTTL {
		return uuid.Nil, "", errors.New("state expired")
	}
	tid, err := uuid.Parse(parts[0])
	if err != nil || (parts[1] != "pages" && parts[1] != "whatsapp" && parts[1] != "ads") {
		return uuid.Nil, "", errors.New("bad state")
	}
	return tid, parts[1], nil
}

func (h *Handler) whatsappReady() bool { return h.cfg.SystemToken != "" && h.cfg.SystemUserID != "" }

func (h *Handler) ready() bool {
	return h.cfg.AppID != "" && h.cfg.AppSecret != "" && h.cfg.ConfigPages != "" && h.cfg.ConfigWhatsApp != ""
}

// connectURL answers the Facebook address the dashboard opens; kind is pages (Messenger +
// Instagram), whatsapp (Embedded Signup: the number reaches the inbox and can send confirmations) or ads.
func (h *Handler) connectURL(w http.ResponseWriter, r *http.Request) {
	kind := r.URL.Query().Get("kind")
	if kind != "pages" && kind != "whatsapp" && kind != "ads" {
		httpx.Error(w, http.StatusBadRequest, "bad_kind", "نوع القناة غير معروف.", nil)
		return
	}
	if !h.ready() || (kind == "whatsapp" && !h.whatsappReady()) || (kind == "ads" && h.cfg.ConfigAds == "") {
		httpx.Error(w, http.StatusServiceUnavailable, "not_ready", "الربط مع Meta غير متاح حاليًا.", nil)
		return
	}
	q := url.Values{
		"client_id":     {h.cfg.AppID},
		"redirect_uri":  {h.redirectURI()},
		"state":         {h.makeState(auth.TenantID(r), kind, time.Now())},
		"response_type": {"code"},
	}
	switch kind {
	case "pages":
		q.Set("config_id", h.cfg.ConfigPages)
	case "ads":
		q.Set("config_id", h.cfg.ConfigAds)
	default:
		q.Set("config_id", h.cfg.ConfigWhatsApp)
		q.Set("override_default_response_type", "true")
		// The merchant may bring the number already on the WhatsApp Business app; it keeps working there
		// (coexistence) and its chats reach the inbox too.
		q.Set("extras", `{"setup":{},"featureType":"whatsapp_business_app_onboarding","sessionInfoVersion":"3"}`)
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"url": "https://www.facebook.com/" + metaver.Version + "/dialog/oauth?" + q.Encode()})
}

// finishConnect takes the code Facebook handed back to the dashboard. The state must belong to the
// store of the signed-in owner, so a link started by another store can never attach this
// merchant's pages to it.
func (h *Handler) finishConnect(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Code  string `json:"code"`
		State string `json:"state"`
	}
	if err := httpx.DecodeJSON(r, &in, 8<<10); err != nil || in.Code == "" {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "تعذّر قراءة نتيجة الربط.", nil)
		return
	}
	if !h.ready() {
		httpx.Error(w, http.StatusServiceUnavailable, "not_ready", "الربط مع Meta غير متاح حاليًا.", nil)
		return
	}
	tid, kind, err := h.readState(in.State, time.Now())
	if err != nil || tid != auth.TenantID(r) {
		httpx.Error(w, http.StatusForbidden, "bad_state", "انتهت صلاحية طلب الربط أو بدأ من متجر آخر. ابدأ الربط من جديد.", nil)
		return
	}
	ctx := r.Context()
	token, err := h.exchange(ctx, in.Code, kind)
	if err == nil {
		switch kind {
		case "pages":
			err = h.connectPages(ctx, tid, token)
		case "ads":
			err = h.connectAds(ctx, tid, token)
		default:
			err = h.connectWhatsApp(ctx, tid, token)
		}
	}
	switch {
	case errors.Is(err, errNothingFound):
		httpx.Error(w, http.StatusUnprocessableEntity, "empty", "لم يتم اختيار أي صفحة أو رقم. أعد المحاولة واختر القناة المطلوبة.", nil)
	case errors.Is(err, errTakenByOther):
		httpx.Error(w, http.StatusConflict, "taken", "هذه القناة مربوطة بمتجر آخر على المنصة.", nil)
	case err != nil:
		slog.Error("meta connect", "tenant", tid, "kind", kind, "error", err)
		httpx.Error(w, http.StatusBadGateway, "meta_failed", "تعذّر إكمال الربط مع ميتا. حاول مرة أخرى.", nil)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

var (
	errNothingFound = errors.New("metachannels: nothing to connect")
	errTakenByOther = errors.New("metachannels: connected to another store")
)

// exchange turns the code into a token. Pages need the long-lived user token: page tokens read
// with it never expire, while a short one gives page tokens that end within hours. The WhatsApp
// business token from Embedded Signup does not expire and is used as it comes.
func (h *Handler) exchange(ctx context.Context, code, kind string) (string, error) {
	var short struct {
		AccessToken string `json:"access_token"`
	}
	if err := graph(ctx, http.MethodPost, "/oauth/access_token", url.Values{
		"client_id": {h.cfg.AppID}, "client_secret": {h.cfg.AppSecret},
		"redirect_uri": {h.redirectURI()}, "code": {code},
	}, nil, &short); err != nil {
		return "", err
	}
	if short.AccessToken == "" {
		return "", errors.New("metachannels: no token")
	}
	if kind != "pages" { // business tokens: no expiry
		return short.AccessToken, nil
	}
	var long struct {
		AccessToken string `json:"access_token"`
	}
	if err := graph(ctx, http.MethodPost, "/oauth/access_token", url.Values{
		"grant_type": {"fb_exchange_token"}, "client_id": {h.cfg.AppID},
		"client_secret": {h.cfg.AppSecret}, "fb_exchange_token": {short.AccessToken},
	}, nil, &long); err != nil {
		return "", err
	}
	if long.AccessToken == "" {
		return "", errors.New("metachannels: no long-lived token")
	}
	return long.AccessToken, nil
}

type channel struct {
	kind, externalID, name, token string
	waba                          string // WhatsApp only: the business account of the number
}

// connectPages stores every page the merchant chose (Messenger) and its Instagram account.
func (h *Handler) connectPages(ctx context.Context, tid uuid.UUID, userToken string) error {
	var pages struct {
		Data []struct {
			ID          string `json:"id"`
			Name        string `json:"name"`
			AccessToken string `json:"access_token"`
			IG          *struct {
				ID       string `json:"id"`
				Username string `json:"username"`
			} `json:"instagram_business_account"`
		} `json:"data"`
	}
	if err := graph(ctx, http.MethodGet, "/me/accounts", url.Values{
		"access_token": {userToken}, "fields": {"id,name,access_token,instagram_business_account{id,username}"}, "limit": {"100"},
	}, nil, &pages); err != nil {
		return err
	}
	// A page another store owns is refused before anything at Meta changes: subscribing first
	// would move that store's webhook fields for a connect that then fails.
	var ids []string
	for _, p := range pages.Data {
		ids = append(ids, p.ID)
		if p.IG != nil && p.IG.ID != "" {
			ids = append(ids, p.IG.ID)
		}
	}
	if err := h.checkFree(ctx, tid, ids); err != nil {
		return err
	}
	var chans []channel
	for _, p := range pages.Data {
		if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(p.ID)+"/subscribed_apps", url.Values{
			"access_token": {p.AccessToken}, "subscribed_fields": {"messages,message_echoes,message_deliveries,message_reads,messaging_postbacks,feed"},
		}, nil, nil); err != nil {
			return err
		}
		chans = append(chans, channel{"messenger", p.ID, p.Name, p.AccessToken, ""})
		if p.IG != nil && p.IG.ID != "" {
			chans = append(chans, channel{"instagram", p.IG.ID, "@" + p.IG.Username, p.AccessToken, ""})
		}
	}
	return h.save(ctx, tid, chans)
}

// connectWhatsApp stores the numbers of the WhatsApp account the merchant shared in Embedded Signup.
// The merchant's token only finds the account; CoCo's system user is then added to it, and the
// webhook subscription, number registration and every later send use CoCo's permanent token.
func (h *Handler) connectWhatsApp(ctx context.Context, tid uuid.UUID, token string) error {
	var dbg struct {
		Data struct {
			Granular []struct {
				Scope     string   `json:"scope"`
				TargetIDs []string `json:"target_ids"`
			} `json:"granular_scopes"`
		} `json:"data"`
	}
	if err := graph(ctx, http.MethodGet, "/debug_token", url.Values{
		"input_token": {token}, "access_token": {h.cfg.AppID + "|" + h.cfg.AppSecret},
	}, nil, &dbg); err != nil {
		return err
	}
	var chans []channel
	var onApp []string // numbers that stay on the WhatsApp Business app
	for _, g := range dbg.Data.Granular {
		if g.Scope != "whatsapp_business_management" {
			continue
		}
		for _, waba := range g.TargetIDs {
			var nums struct {
				Data []struct {
					ID      string `json:"id"`
					Number  string `json:"display_phone_number"`
					Display string `json:"verified_name"`
					OnApp   bool   `json:"is_on_biz_app"`
				} `json:"data"`
			}
			if err := graph(ctx, http.MethodGet, "/"+url.PathEscape(waba)+"/phone_numbers", url.Values{
				"access_token": {token}, "fields": {"id,display_phone_number,verified_name,is_on_biz_app"},
			}, nil, &nums); err != nil {
				return err
			}
			// Same refusal before side effects: adding CoCo's system user to, subscribing or
			// registering a number another store owns must not happen for a failed connect.
			var ids []string
			for _, n := range nums.Data {
				ids = append(ids, n.ID)
			}
			if err := h.checkFree(ctx, tid, ids); err != nil {
				return err
			}
			sys := url.Values{"access_token": {h.cfg.SystemToken}}
			if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(waba)+"/assigned_users", url.Values{
				"access_token": {h.cfg.SystemToken}, "user": {h.cfg.SystemUserID}, "tasks": {`["MANAGE"]`},
			}, nil, nil); err != nil {
				return err
			}
			if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(waba)+"/subscribed_apps", sys, nil, nil); err != nil {
				return err
			}
			for _, n := range nums.Data {
				// A number that stays on the WhatsApp Business app is already live; registering it again
				// would take it off the app.
				if !n.OnApp {
					if err := register(ctx, n.ID, h.cfg.SystemToken); err != nil {
						return err
					}
				} else {
					onApp = append(onApp, n.ID)
				}
				chans = append(chans, channel{"whatsapp", n.ID, strings.TrimSpace(n.Display + " " + n.Number), token, waba})
			}
		}
	}
	if err := h.save(ctx, tid, chans); err != nil {
		return err
	}
	// After save: the sync webhooks need the number's route to reach this store.
	for _, id := range onApp {
		syncFromApp(ctx, id, h.cfg.SystemToken)
	}
	return nil
}

// syncFromApp asks Meta, right after a number on the WhatsApp Business app is connected, for the
// names saved on the phone and the last 6 months of chats; both come later as webhooks
// (smb_app_state_sync, history). Meta allows each once and only within 24 hours of onboarding, so it
// runs here; a failure is logged and does not stop the connect.
func syncFromApp(ctx context.Context, phoneID, token string) {
	for _, kind := range []string{"smb_app_state_sync", "history"} {
		if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(phoneID)+"/smb_app_data", url.Values{"access_token": {token}},
			map[string]string{"messaging_product": "whatsapp", "sync_type": kind}, nil); err != nil {
			slog.Error("whatsapp app sync", "phone_id", phoneID, "sync", kind, "error", err)
		}
	}
}

// register turns the Cloud API on for a number. shortcut: the two-step PIN is random and not kept;
// keep it in the channel once a merchant needs to move the number elsewhere.
func register(ctx context.Context, phoneID, token string) error {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return err
	}
	err = graph(ctx, http.MethodPost, "/"+url.PathEscape(phoneID)+"/register", url.Values{"access_token": {token}},
		map[string]string{"messaging_product": "whatsapp", "pin": fmt.Sprintf("%06d", n.Int64())}, nil)
	var ge *graphError
	if errors.As(err, &ge) && ge.Status == http.StatusBadRequest {
		// shortcut: any 400 is taken as "already registered" (its own PIN); read the error code once a real number shows the cases.
		return nil
	}
	return err
}

// checkFree refuses a connect whose channels another store already owns, before Meta is changed.
// save re-checks under its transaction, so a race between the two still cannot take a channel.
func (h *Handler) checkFree(ctx context.Context, tid uuid.UUID, ids []string) error {
	if len(ids) == 0 {
		return nil
	}
	var taken bool
	err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM meta_channel_routes
		WHERE external_id = ANY($1) AND tenant_id <> $2)`, ids, tid).Scan(&taken)
	if err == nil && taken {
		return errTakenByOther
	}
	return err
}

// save writes the channels with sealed tokens. A channel already owned by another store is refused.
func (h *Handler) save(ctx context.Context, tid uuid.UUID, chans []channel) error {
	if len(chans) == 0 {
		return errNothingFound
	}
	tx, err := h.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	for _, c := range chans {
		var owner uuid.UUID
		if err := tx.QueryRow(ctx, `INSERT INTO meta_channel_routes (external_id, tenant_id, waba_id) VALUES ($1, $2, $3)
			ON CONFLICT (external_id) DO UPDATE SET waba_id = EXCLUDED.waba_id RETURNING tenant_id`, c.externalID, tid, c.waba).Scan(&owner); err != nil {
			return err
		}
		if owner != tid {
			return errTakenByOther
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	return db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		for _, c := range chans {
			sealed, err := h.seal.seal(tid, c.externalID, c.token)
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `INSERT INTO meta_channels (tenant_id, kind, external_id, name, sealed_token, waba_id)
				VALUES ($1, $2, $3, $4, $5, $6)
				ON CONFLICT (external_id) DO UPDATE SET name = EXCLUDED.name, sealed_token = EXCLUDED.sealed_token, waba_id = EXCLUDED.waba_id,
					dataset_id = CASE WHEN meta_channels.waba_id = EXCLUDED.waba_id THEN meta_channels.dataset_id ELSE '' END,
					status = 'connected', connected_at = NOW()`, tid, c.kind, c.externalID, c.name, sealed, c.waba); err != nil {
				return err
			}
		}
		return nil
	})
}

// Channel is one connected page, number or account as the settings show it (never its token).
type Channel struct {
	ID          string    `json:"id"`
	Kind        string    `json:"kind"`
	Name        string    `json:"name"`
	Status      string    `json:"status"`
	ConnectedAt time.Time `json:"connectedAt"`
	// A WhatsApp number that sends the order confirmations («تأكيد الطلبات»).
	Confirmations bool `json:"confirmations"`
}

func (h *Handler) listChannels(w http.ResponseWriter, r *http.Request) {
	out := []Channel{}
	err := db.WithTenantTx(r.Context(), h.pool, auth.TenantID(r), func(tx pgx.Tx) error {
		rows, err := tx.Query(r.Context(), `SELECT id, kind, name, status, connected_at, confirmations FROM meta_channels ORDER BY kind, connected_at`)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var c Channel
			if err := rows.Scan(&c.ID, &c.Kind, &c.Name, &c.Status, &c.ConnectedAt, &c.Confirmations); err != nil {
				return err
			}
			out = append(out, c)
		}
		return rows.Err()
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

// disconnect removes a channel with its conversations; its route goes too, so Meta's messages for
// it are dropped until it is connected again.
func (h *Handler) disconnect(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "القناة غير موجودة.", nil)
		return
	}
	tid := auth.TenantID(r)
	var ext string
	err = db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		// The chats' files go with them: no record uses them now, so the daily sweep deletes them.
		if _, err := tx.Exec(r.Context(), `UPDATE uploaded_images SET used_at = NULL
			WHERE key IN (SELECT media_key FROM messages WHERE channel_id = $1 AND media_key <> '')`, id); err != nil {
			return err
		}
		return tx.QueryRow(r.Context(), `DELETE FROM meta_channels WHERE id = $1 RETURNING external_id`, id).Scan(&ext)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "not_found", "القناة غير موجودة.", nil)
		return
	}
	if err == nil {
		_, err = h.pool.Exec(r.Context(), `DELETE FROM meta_channel_routes WHERE external_id = $1 AND tenant_id = $2`, ext, tid)
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
