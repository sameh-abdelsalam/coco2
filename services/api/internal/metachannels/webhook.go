package metachannels

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/events"
)

// maxWebhookBody caps one webhook body; Meta batches entries but stays far below this.
const maxWebhookBody = 1 << 20

// Webhook receives Meta's calls for every connected store. It does no work besides the signature
// check and one insert, so Meta always gets a fast answer; the worker does the rest (Process).
type Webhook struct {
	pool        *pgxpool.Pool
	appSecret   string // META_APP_SECRET: signs every POST
	verifyToken string // META_VERIFY_TOKEN: answers the subscription check
}

func NewWebhook(pool *pgxpool.Pool, appSecret, verifyToken string) *Webhook {
	return &Webhook{pool: pool, appSecret: appSecret, verifyToken: verifyToken}
}

// PublicRoutes mounts the one address set in the Meta app (no login: Meta signs instead).
func (h *Webhook) PublicRoutes(r chi.Router) {
	r.Get("/webhooks/meta", h.verify)
	r.Post("/webhooks/meta", h.receive)
}

func (h *Webhook) verify(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	if h.verifyToken == "" || q.Get("hub.mode") != "subscribe" ||
		subtle.ConstantTimeCompare([]byte(q.Get("hub.verify_token")), []byte(h.verifyToken)) != 1 {
		w.WriteHeader(http.StatusForbidden)
		return
	}
	w.Header().Set("Content-Type", "text/plain")
	_, _ = io.WriteString(w, q.Get("hub.challenge"))
}

func (h *Webhook) receive(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(io.LimitReader(r.Body, maxWebhookBody+1))
	if err != nil || len(body) > maxWebhookBody {
		w.WriteHeader(http.StatusRequestEntityTooLarge)
		return
	}
	if !validSignature(h.appSecret, r.Header.Get("X-Hub-Signature-256"), body) {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	if !json.Valid(body) {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	if _, err := h.pool.Exec(r.Context(), `INSERT INTO meta_inbound (body) VALUES ($1)`, body); err != nil {
		// 5xx makes Meta retry later; nothing is lost.
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	events.Wake(nil, events.WakeMetaInbound)
	w.WriteHeader(http.StatusOK)
}

// validSignature checks "sha256=<hex HMAC of the raw body with the app secret>" in constant time.
func validSignature(appSecret, header string, body []byte) bool {
	sig, ok := strings.CutPrefix(header, "sha256=")
	if appSecret == "" || !ok {
		return false
	}
	got, err := hex.DecodeString(sig)
	if err != nil {
		return false
	}
	mac := hmac.New(sha256.New, []byte(appSecret))
	mac.Write(body)
	return hmac.Equal(got, mac.Sum(nil))
}
