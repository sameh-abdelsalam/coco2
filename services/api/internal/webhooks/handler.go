package webhooks

import (
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/httpx"
)

// Endpoint is a webhook address of the store. The secret is shown in full only when it is made.
type Endpoint struct {
	ID        string    `json:"id"`
	URL       string    `json:"url"`
	Events    []string  `json:"events"`
	Active    bool      `json:"active"`
	Secret    string    `json:"secret,omitempty"`
	SecretEnd string    `json:"secretEnd"` // the last 4 characters, to recognize it
	CreatedAt time.Time `json:"createdAt"`
}

// Delivery is one row of the delivery log.
type Delivery struct {
	ID           string     `json:"id"`
	EndpointID   string     `json:"endpointId"`
	Event        string     `json:"event"`
	Status       string     `json:"status"`
	Attempts     int        `json:"attempts"`
	ResponseCode int        `json:"responseCode"`
	Error        string     `json:"error,omitempty"`
	CreatedAt    time.Time  `json:"createdAt"`
	SentAt       *time.Time `json:"sentAt,omitempty"`
	NextAt       time.Time  `json:"nextAt"`
}

// Handler serves the owner's webhook routes under /admin.
type Handler struct {
	pool   *pgxpool.Pool
	sealer *Sealer
}

func NewHandler(pool *pgxpool.Pool, sealer *Sealer) *Handler {
	return &Handler{pool: pool, sealer: sealer}
}

// Routes: GET/POST /webhooks, DELETE /webhooks/{id}, POST /webhooks/{id}/test, GET /webhooks/deliveries.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/webhooks", h.list)
	r.Post("/webhooks", h.create)
	r.Delete("/webhooks/{id}", h.delete)
	r.Post("/webhooks/{id}/test", h.test)
	r.Get("/webhooks/deliveries", h.deliveries)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	out := []Endpoint{}
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(r.Context(), `SELECT id::text, url, events, active, secret_end, created_at FROM webhook_endpoints WHERE tenant_id = $1 ORDER BY created_at`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var e Endpoint
			if err := rows.Scan(&e.ID, &e.URL, &e.Events, &e.Active, &e.SecretEnd, &e.CreatedAt); err != nil {
				return err
			}
			out = append(out, e)
		}
		return rows.Err()
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out, "events": Events})
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	var req struct {
		URL    string   `json:"url"`
		Events []string `json:"events"`
	}
	if err := httpx.DecodeJSON(r, &req, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات غير صالحة.", nil)
		return
	}
	if err := CheckURL(req.URL); err != nil {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "العنوان غير صالح.", map[string]string{"url": "اكتب عنوان https على خادمك (لا يُقبل عنوان محلي أو شبكة خاصة)."})
		return
	}
	for _, e := range req.Events {
		if !slices.Contains(Events, e) {
			httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "حدث غير معروف: "+e, map[string]string{"events": "اختر من الأحداث المتاحة."})
			return
		}
	}
	secret, err := NewSecret()
	if err != nil {
		httpx.Internal(w)
		return
	}
	tid := auth.TenantID(r)
	e := Endpoint{URL: strings.TrimSpace(req.URL), Events: req.Events, Active: true, Secret: secret, SecretEnd: secret[len(secret)-4:]}
	if e.Events == nil {
		e.Events = []string{}
	}
	err = db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		// One create at a time per store, so two at once cannot both pass the cap count.
		if _, err := tx.Exec(r.Context(), `SELECT pg_advisory_xact_lock(hashtext('webhook-endpoints:' || $1::text))`, tid); err != nil {
			return err
		}
		var n int
		if err := tx.QueryRow(r.Context(), `SELECT COUNT(*) FROM webhook_endpoints WHERE tenant_id = $1`, tid).Scan(&n); err != nil {
			return err
		}
		if n >= 10 {
			return errTooMany
		}
		id := uuid.New()
		sealed, err := h.sealer.seal(tid, id, secret)
		if err != nil {
			return err
		}
		e.ID = id.String()
		return tx.QueryRow(r.Context(), `INSERT INTO webhook_endpoints (id, tenant_id, url, secret_sealed, secret_end, events) VALUES ($1, $2, $3, $4, $5, $6) RETURNING created_at`,
			id, tid, e.URL, sealed, e.SecretEnd, e.Events).Scan(&e.CreatedAt)
	})
	if errors.Is(err, errTooMany) {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "الحد الأقصى 10 عناوين لكل متجر.", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": e})
}

var errTooMany = errors.New("too many endpoints")

func (h *Handler) delete(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), `DELETE FROM webhook_endpoints WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, chi.URLParam(r, "id"))
		if err == nil && tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "not_found", "العنوان غير موجود.", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// test queues a "ping" delivery to one endpoint, sent by the worker within seconds.
func (h *Handler) test(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	id := chi.URLParam(r, "id")
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		env := Envelope{ID: uuid.NewString()}
		tag, err := tx.Exec(r.Context(), `INSERT INTO webhook_deliveries (id, tenant_id, endpoint_id, event, payload)
			SELECT $1::uuid, $2, e.id, 'ping', jsonb_build_object('id', $1::uuid::text, 'event', 'ping', 'createdAt', NOW(), 'data', $4::jsonb)
			FROM webhook_endpoints e WHERE e.tenant_id = $2 AND e.id = coco_uuid($3) AND e.active`, env.ID, tid, id, `{"message": "تجربة من CoCo Orders"}`)
		if err == nil && tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		events.Wake(tx, events.WakeWebhooks)
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "not_found", "العنوان غير موجود.", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusAccepted, map[string]any{"message": "أُرسلت التجربة، وتظهر نتيجتها في السجل خلال ثوانٍ."})
}

func (h *Handler) deliveries(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	out := []Delivery{}
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		// One order event queues a row per endpoint in one transaction, all with the same
		// created_at: the id breaks the tie so the log window never flickers between loads.
		rows, err := tx.Query(r.Context(), `SELECT id::text, endpoint_id::text, event, status, attempts, response_code, error, created_at, sent_at, next_at
			FROM webhook_deliveries WHERE tenant_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var d Delivery
			if err := rows.Scan(&d.ID, &d.EndpointID, &d.Event, &d.Status, &d.Attempts, &d.ResponseCode, &d.Error, &d.CreatedAt, &d.SentAt, &d.NextAt); err != nil {
				return err
			}
			out = append(out, d)
		}
		return rows.Err()
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}
