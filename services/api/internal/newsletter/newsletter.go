// Package newsletter keeps a store's newsletter subscribers (owner 2026-12-10): a visitor leaves an
// email (and a phone if they want) through the theme's data-coco-newsletter block; the merchant
// lists, exports and deletes them under Customers > النشرة البريدية.
package newsletter

import (
	"net"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/ratelimit"
	"coco/services/api/internal/storekeys"
)

// Subscriber is one email that joined the store's newsletter.
type Subscriber struct {
	ID        string    `json:"id"`
	Email     string    `json:"email"`
	Phone     string    `json:"phone"`
	Source    string    `json:"source"`
	CreatedAt time.Time `json:"createdAt"`
}

// maxList is how many subscribers the dashboard reads at once (newest first).
const maxList = 5000

// perVisitorHour is how many sign-ups one address may send a store in an hour: a person signs up
// once; a script filling the list is stopped.
const perVisitorHour = 10

var emailRe = regexp.MustCompile(`^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$`)

// Handler serves the dashboard's list and the store's sign-up.
type Handler struct {
	pool    *pgxpool.Pool
	limiter ratelimit.Limiter // nil: no per-visitor limit (tests)
}

func NewHandler(pool *pgxpool.Pool, limiter ratelimit.Limiter) *Handler {
	return &Handler{pool: pool, limiter: limiter}
}

// Routes are the dashboard's (under /admin, the customers permissions).
func (h *Handler) Routes(r chi.Router) {
	r.Get("/customers/newsletter", h.list)
	r.Delete("/customers/newsletter/{id}", h.remove)
}

// StorefrontRoutes is the store's sign-up (under /storefront, the store key).
func (h *Handler) StorefrontRoutes(r chi.Router) {
	r.Post("/newsletter", h.subscribe)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	out := []Subscriber{}
	err := db.WithTenantTx(r.Context(), h.pool, auth.TenantID(r), func(tx pgx.Tx) error {
		rows, err := tx.Query(r.Context(), `SELECT id, email, phone, source, created_at FROM newsletter_subscribers
			WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT $2`, auth.TenantID(r), maxList)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var s Subscriber
			if err := rows.Scan(&s.ID, &s.Email, &s.Phone, &s.Source, &s.CreatedAt); err != nil {
				return err
			}
			out = append(out, s)
		}
		return rows.Err()
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

func (h *Handler) remove(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "المشترك غير موجود.", nil)
		return
	}
	var n int64
	err = db.WithTenantTx(r.Context(), h.pool, auth.TenantID(r), func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), `DELETE FROM newsletter_subscribers WHERE tenant_id = $1 AND id = $2`, auth.TenantID(r), id)
		n = tag.RowsAffected()
		return err
	})
	switch {
	case err != nil:
		httpx.Internal(w)
	case n == 0:
		httpx.Error(w, http.StatusNotFound, "not_found", "المشترك غير موجود.", nil)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// Input is what the store sends; errors name the field.
type Input struct {
	Email  string `json:"email"`
	Phone  string `json:"phone"`
	Source string `json:"source"`
}

// Validate cleans the input and lists what is wrong.
func (in *Input) Validate() map[string]string {
	f := map[string]string{}
	in.Email = strings.ToLower(strings.TrimSpace(in.Email))
	if len(in.Email) > 254 || !emailRe.MatchString(in.Email) {
		f["email"] = "اكتب بريدًا إلكترونيًا صحيحًا."
	}
	// A phone of spaces is no phone: stored as-is it would overwrite the saved number on a
	// second sign-up. The +20 form is the same number as the local form.
	if in.Phone = egypt.SignInPhone(strings.TrimSpace(in.Phone)); in.Phone != "" && !egypt.IsMobile(in.Phone) {
		f["phone"] = "اكتب رقم موبايل مصري صحيحًا من 11 رقمًا."
	}
	if in.Source = strings.TrimSpace(in.Source); len([]rune(in.Source)) > 60 {
		in.Source = string([]rune(in.Source)[:60])
	}
	return f
}

func (h *Handler) subscribe(w http.ResponseWriter, r *http.Request) {
	tid := storekeys.TenantID(r)
	var in Input
	if err := httpx.DecodeJSON(r, &in, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "طلب غير صالح.", nil)
		return
	}
	if f := in.Validate(); len(f) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "راجع البيانات.", f)
		return
	}
	if h.limiter != nil {
		ip := r.RemoteAddr
		if host, _, err := net.SplitHostPort(ip); err == nil {
			ip = host
		}
		// A limiter error lets the sign-up through: Redis trouble must not lose a subscriber.
		if ok, _, _, err := h.limiter.Allow(r.Context(), "nl:"+tid.String()+":"+ip, perVisitorHour, time.Hour); err == nil && !ok {
			httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات كثيرة. حاول لاحقًا.", nil)
			return
		}
	}
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		// Signing up again keeps the first date. The phone is only filled when none is saved:
		// this form is public and unauthenticated, so it must not replace the number stored
		// for someone else's email.
		_, err := tx.Exec(r.Context(), `INSERT INTO newsletter_subscribers (tenant_id, email, phone, source) VALUES ($1, $2, $3, $4)
			ON CONFLICT (tenant_id, email) DO UPDATE SET phone = CASE WHEN newsletter_subscribers.phone = '' THEN EXCLUDED.phone ELSE newsletter_subscribers.phone END`,
			tid, in.Email, in.Phone, in.Source)
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	events.Publish(tid, "customers.changed", nil)
	httpx.JSON(w, http.StatusOK, map[string]any{"subscribed": true})
}
