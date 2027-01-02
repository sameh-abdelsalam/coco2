package cocopay

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"html/template"
	"log/slog"
	"net"
	"net/http"
	"path"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/platform/ratelimit"
)

// linkFor is how long a payment can still be confirmed: money that comes late is never lost.
const linkFor = 30 * 24 * time.Hour

type Handler struct {
	pool    *pgxpool.Pool
	orders  *orders.Store
	client  *Client
	limiter ratelimit.Limiter
}

func NewHandler(pool *pgxpool.Pool, o *orders.Store, c *Client, l ratelimit.Limiter) *Handler {
	return &Handler{pool: pool, orders: o, client: c, limiter: l}
}

// PageRoute: the link customers get (on WhatsApp and from the store), outside /api/v1.
func (h *Handler) PageRoute(r chi.Router) {
	r.Get("/pay/{token}", h.open)
	r.Get("/pay/fonts/{file}", serveFont)
}

// PublicRoutes: what the CoCo Pay server tells us.
func (h *Handler) PublicRoutes(r chi.Router) { r.Post("/webhooks/coco-pay", h.hook) }

// Routes: the store's phones, under /api/v1/admin.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/pay-devices", h.devices)
	owner := r.With(auth.RequireRole("owner"))
	owner.Post("/pay-devices/link", h.link)
	owner.Delete("/pay-devices/{id}", h.remove)
}

//go:embed fonts/*.woff2
var fonts embed.FS

func serveFont(w http.ResponseWriter, r *http.Request) {
	b, err := fonts.ReadFile("fonts/" + path.Base(chi.URLParam(r, "file")))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "font/woff2")
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	_, _ = w.Write(b)
}

//go:embed note.html
var noteHTML string
var note = template.Must(template.New("note").Parse(noteHTML))

func showNote(w http.ResponseWriter, status int, title, text string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("X-Robots-Tag", "noindex")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
	w.WriteHeader(status)
	_ = note.Execute(w, map[string]string{"Title": title, "Text": text})
}

// open asks the CoCo Pay server for the order's payment as the order is now, and sends the customer
// to its page. So a changed amount, number or store name is right without telling the server of each change.
func (h *Handler) open(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	token := chi.URLParam(r, "token")
	if ok, _, _, err := h.limiter.Allow(r.Context(), "pay-open:"+r.RemoteAddr, 120, time.Minute); err == nil && !ok {
		showNote(w, http.StatusTooManyRequests, "محاولات كثيرة", "انتظر دقيقة ثم افتح الرابط مرة أخرى.")
		return
	}
	tid, p, err := h.orders.PayRequestOf(r.Context(), token)
	switch {
	case errors.Is(err, orders.ErrPayLinkNotFound):
		showNote(w, http.StatusNotFound, "رابط الدفع غير صحيح", "افتح الرابط كما وصل إليك من المتجر.")
		return
	case err == nil && p.State == "paid":
		showNote(w, http.StatusOK, "تم تأكيد الدفع", "وصل المبلغ المطلوب للطلب "+p.Number+".")
		return
	case err == nil && p.State == "closed":
		showNote(w, http.StatusOK, "لا ينتظر هذا الطلب تحويلًا", "لا تحوّل أي مبلغ. للاستفسار عن الطلب "+p.Number+" تواصل مع المتجر.")
		return
	}
	var made payment
	if err == nil {
		err = h.client.saveStore(r.Context(), tid, p.StoreName, p.Minutes)
	}
	if err == nil {
		err = h.client.do(r.Context(), tid, http.MethodPost, "/v1/payments", requestFor(p), &made)
	}
	if err != nil {
		slog.Error("payment page", "tenant", tid, "error", err)
		showNote(w, http.StatusServiceUnavailable, "تعذّر فتح صفحة الدفع الآن", "أعد فتح الرابط بعد دقيقة. طلبك محفوظ.")
		return
	}
	http.Redirect(w, r, made.PayURL, http.StatusFound)
}

func requestFor(p orders.PayRequest) paymentInput {
	in := paymentInput{Reference: p.Reference, Label: p.Number, Amount: int64(p.Amount), ValidFor: int(linkFor.Seconds()), Contact: map[string]string{}}
	if !p.Since.IsZero() {
		in.Since = &p.Since
	}
	for _, a := range p.Accounts {
		if a = strings.TrimSpace(a); a != "" && len(in.Accounts) < 10 {
			kind := "wallet"
			if !customers.IsEgyptMobile(a) { // a handle or a link
				kind = "instapay"
			}
			in.Accounts = append(in.Accounts, account{kind, a})
		}
	}
	// Only numbers that are Egyptian mobiles: the page calls them and opens WhatsApp on them.
	if n := orders.LocalPhone(p.Phone); customers.IsEgyptMobile(n) {
		in.Contact["phone"] = n
	}
	if n := orders.LocalPhone(p.WhatsApp); customers.IsEgyptMobile(n) {
		in.Contact["whatsapp"] = "2" + n
	}
	return in
}

// hook: the message only says what to read; the payment or phone itself is read from the server.
func (h *Handler) hook(w http.ResponseWriter, r *http.Request) {
	// The server is on this machine; a visitor's address comes from nginx (httpx.RealIP).
	if ip := net.ParseIP(r.RemoteAddr); ip == nil || !ip.IsLoopback() {
		httpx.Error(w, http.StatusNotFound, "not_found", "الصفحة غير موجودة.", nil)
		return
	}
	var in struct {
		Type  string    `json:"type"`
		Store uuid.UUID `json:"store_id"`
		Data  struct {
			ID uuid.UUID `json:"id"`
		} `json:"data"`
	}
	// Not httpx.DecodeJSON: the message carries more than is read here, and may grow.
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&in); err != nil || in.Store == uuid.Nil || in.Data.ID == uuid.Nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	var err error
	switch in.Type {
	case "payment.paid", "payment.failed":
		err = h.settle(r.Context(), in.Store, in.Data.ID)
	case "device.silent":
		err = h.silent(r.Context(), in.Store, in.Data.ID)
	case "device.changed":
		events.Publish(in.Store, "pay-devices.changed", map[string]any{})
	}
	// Gone: made up, or its order or store was deleted. Sending it again would change nothing.
	if err != nil && !errors.Is(err, errGone) && !errors.Is(err, orders.ErrNotFound) {
		slog.Error("coco pay message", "tenant", in.Store, "type", in.Type, "error", err)
		httpx.Internal(w) // it is sent again
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) settle(ctx context.Context, tid, id uuid.UUID) error {
	var p payment
	if err := h.client.do(ctx, tid, http.MethodGet, "/v1/payments/"+id.String(), nil, &p); err != nil {
		return err
	}
	orderID, _, _ := strings.Cut(p.Reference, ":")
	switch {
	case p.Status == "paid" && p.PaidBy == "auto" && p.Transfer != nil && len(p.Transfer.Last4) > 0:
		// A message may hold more than one number: the one the customer wrote is the one that matched.
		last4 := p.Transfer.Last4[0]
		for _, n := range p.Transfer.Last4 {
			if slices.Contains(p.Claims, n) {
				last4 = n
			}
		}
		return h.orders.TransferArrived(ctx, tid, orderID, orders.ArrivedTransfer{ID: p.Transfer.ID, Last4: last4, Amount: money.Piasters(p.Transfer.Amount)})
	case p.Status == "failed" && len(p.Claims) > 0:
		return h.orders.TransferUnclear(ctx, tid, orderID, p.Claims[len(p.Claims)-1])
	}
	return nil
}

func (h *Handler) phones(ctx context.Context, tid uuid.UUID) ([]device, error) {
	var out struct {
		Data []device `json:"data"`
	}
	err := h.client.do(ctx, tid, http.MethodGet, "/v1/devices", nil, &out)
	if errors.Is(err, ErrOff) || errors.Is(err, errGone) {
		err = nil // no server here, or nothing was linked yet
	}
	return out.Data, err
}

// Block says why no phone of the store can confirm transfers now, or "" when one can: it reads messages,
// its senders are chosen, seen within the hour. The words are the dashboard's (`phoneBlock`, lib/coco-pay.ts).
func (h *Handler) Block(ctx context.Context, tid uuid.UUID) (string, error) {
	list, err := h.phones(ctx, tid)
	if err != nil {
		return "", err
	}
	if len(list) == 0 {
		return "لم يُربط هاتف بعد. اربط هاتفًا من صفحة كوكو باي لتتأكد التحويلات تلقائيًا.", nil
	}
	why := "لم يكتمل إعداد الهاتف. افتح تطبيق كوكو باي واسمح بقراءة الرسائل واختر جهات الرسائل."
	for _, d := range list {
		if !d.Health.SMS || d.Health.Senders == 0 {
			continue
		}
		if time.Since(d.LastSeenAt) < time.Hour {
			return "", nil
		}
		// A phone that was set up is the one that should confirm, whatever a second one lacks.
		why = "لم يتصل الهاتف منذ أكثر من ساعة. افتح تطبيق كوكو باي عليه وتأكد من اتصاله بالإنترنت."
	}
	return why, nil
}

func (h *Handler) silent(ctx context.Context, tid, id uuid.UUID) error {
	list, err := h.phones(ctx, tid)
	if err != nil {
		return err
	}
	events.Publish(tid, "pay-devices.changed", map[string]any{})
	for _, d := range list {
		if d.ID != id.String() || time.Since(d.LastSeenAt) < time.Hour {
			continue
		}
		return db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
			// The last word heard names the silence: a phone that comes back and stops again tells again.
			return notify.AddInTx(ctx, tx, tid, notify.KindPayPhone, "هاتف كوكو باي توقف عن الاتصال",
				"لم يصل شيء من الهاتف «"+d.Name+"» منذ أكثر من 3 ساعات، فلا تُقرأ التحويلات الجديدة. افتح التطبيق وتأكد من الإنترنت.",
				"/settings/coco-pay", "pay_phone:"+d.ID+":"+d.LastSeenAt.Format("20060102150405"))
		})
	}
	return nil
}

type deviceView struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	CreatedAt  time.Time `json:"createdAt"`
	LastSeenAt time.Time `json:"lastSeenAt"`
	AppVersion string    `json:"appVersion"`
	SMS        bool      `json:"sms"`     // may read messages
	Senders    int       `json:"senders"` // how many senders it reads; none: the setup is not finished
	Waiting    int       `json:"waiting"` // read, not sent yet
}

func (h *Handler) devices(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	list, err := h.phones(r.Context(), tid)
	confirmed := false // the store has a transfer that paid an order by itself (the trial step)
	if err == nil {
		err = db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM order_money_ledger WHERE tenant_id = $1 AND kind = 'transfer' AND actor_by = 'auto')`, tid).Scan(&confirmed)
		})
	}
	if err != nil {
		slog.Error("pay phones", "tenant", tid, "error", err)
		httpx.Internal(w)
		return
	}
	out := make([]deviceView, 0, len(list))
	for _, d := range list {
		out = append(out, deviceView{d.ID, d.Name, d.CreatedAt, d.LastSeenAt, d.Health.AppVersion, d.Health.SMS, d.Health.Senders, d.Health.Waiting})
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out, "confirmed": confirmed})
}

// link gives a code that links one phone, once, within 10 minutes: link is what the QR holds.
func (h *Handler) link(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	var out struct {
		Link      string    `json:"link"`
		ExpiresAt time.Time `json:"expires_at"`
	}
	name, minutes, err := h.orders.PayStore(r.Context(), tid)
	if err == nil {
		err = h.client.saveStore(r.Context(), tid, name, minutes)
	}
	if err == nil {
		err = h.client.do(r.Context(), tid, http.MethodPost, "/v1/pair-codes", nil, &out)
	}
	if err != nil {
		slog.Error("pay phone link", "tenant", tid, "error", err)
		httpx.Error(w, http.StatusServiceUnavailable, "coco_pay_down", "تعذّر إنشاء كود الربط الآن. أعد المحاولة بعد دقيقة.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"link": out.Link, "expiresAt": out.ExpiresAt})
}

func (h *Handler) remove(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err == nil {
		err = h.client.do(r.Context(), auth.TenantID(r), http.MethodDelete, "/v1/devices/"+id.String(), nil, &struct{}{})
	} else {
		err = errGone
	}
	switch {
	case errors.Is(err, errGone):
		httpx.Error(w, http.StatusNotFound, "not_found", "الهاتف غير موجود.", nil)
	case err != nil:
		httpx.Internal(w)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}
