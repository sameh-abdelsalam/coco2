package paydevices

// The phone's own routes (owner, 2026-12-03: the app fully tied to each store). Only a request
// signed with a device key reaches them: the phone saves its setup on the server so a reinstalled
// or second phone starts from it, reports its health so the dashboard shows when something
// stops, and asks what became of the receipts it sent (matched by the merchant later).

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// Setup is what the phone was set up with. The server keeps it as the phone sent it (the app reads
// the templates); only its shape and size are checked.
type Setup struct {
	Sims      []json.RawMessage `json:"sims"`
	Senders   []string          `json:"senders"`
	Templates []json.RawMessage `json:"templates"`
}

// Health is the phone's last report.
type Health struct {
	Permissions    map[string]bool `json:"permissions"`
	ServiceRunning bool            `json:"serviceRunning"`
	Waiting        int             `json:"waiting"` // receipts read but not sent yet (no internet)
	Unread         int             `json:"unread"`  // messages that need their amount and number marked
	Failed         int             `json:"failed"`  // receipts the server refused
	LastReceiptAt  *time.Time      `json:"lastReceiptAt"`
	AppVersion     string          `json:"appVersion"`
}

// ReceiptStatus is what became of one transfer the phone sent.
type ReceiptStatus struct {
	ID          string  `json:"id"`
	OrderID     *string `json:"orderId"`
	OrderNumber *string `json:"orderNumber"`
}

const (
	maxSims      = 4
	maxSenders   = 30
	maxTemplates = 60
	maxSetupBody = 128 << 10
	maxIDs       = 200
)

func (s Setup) check() map[string]string {
	f := map[string]string{}
	if len(s.Sims) > maxSims {
		f["sims"] = "عدد الشرائح أكبر من المسموح."
	}
	if len(s.Senders) > maxSenders {
		f["senders"] = "عدد الجهات المرسلة أكبر من المسموح."
	}
	for _, x := range s.Senders {
		if strings.TrimSpace(x) == "" || len(x) > 60 {
			f["senders"] = "اسم جهة مرسلة غير صالح."
			break
		}
	}
	if len(s.Templates) > maxTemplates {
		f["templates"] = "عدد أشكال الرسائل أكبر من المسموح."
	}
	return f
}

func (s *Store) saveSetup(ctx context.Context, tid, did uuid.UUID, in Setup) error {
	raw, err := json.Marshal(in)
	if err != nil {
		return err
	}
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE pay_devices SET setup = $3, setup_at = NOW() WHERE tenant_id = $1 AND id = $2 AND revoked_at IS NULL`, tid, did, raw)
		if err == nil && tag.RowsAffected() == 0 {
			err = ErrRevoked // revoked between the key check and the save: say so, never pretend
		}
		return err
	})
}

// loadSetup returns the phone's own setup; a phone that never saved one gets the newest setup
// of another phone in the store without its SIMs (a SIM belongs to one phone), and from = "store".
func (s *Store) loadSetup(ctx context.Context, tid, did uuid.UUID) (Setup, string, error) {
	var raw []byte
	from := "phone"
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `SELECT setup FROM pay_devices WHERE tenant_id = $1 AND id = $2 AND setup_at IS NOT NULL`, tid, did).Scan(&raw)
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		from = "store"
		err = tx.QueryRow(ctx, `SELECT setup FROM pay_devices WHERE tenant_id = $1 AND id <> $2 AND setup_at IS NOT NULL AND revoked_at IS NULL
			ORDER BY setup_at DESC LIMIT 1`, tid, did).Scan(&raw)
		if errors.Is(err, pgx.ErrNoRows) {
			from, raw = "", nil
			return nil
		}
		return err
	})
	out := Setup{Sims: []json.RawMessage{}, Senders: []string{}, Templates: []json.RawMessage{}}
	if err != nil || raw == nil {
		return out, from, err
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return Setup{Sims: []json.RawMessage{}, Senders: []string{}, Templates: []json.RawMessage{}}, "", nil
	}
	if from == "store" || out.Sims == nil {
		out.Sims = []json.RawMessage{}
	}
	if out.Senders == nil {
		out.Senders = []string{}
	}
	if out.Templates == nil {
		out.Templates = []json.RawMessage{}
	}
	return out, from, nil
}

func (s *Store) saveHealth(ctx context.Context, tid, did uuid.UUID, h Health) error {
	if h.Permissions == nil {
		h.Permissions = map[string]bool{}
	}
	raw, err := json.Marshal(h)
	if err != nil {
		return err
	}
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE pay_devices SET health = $3, health_at = NOW(), last_seen_at = NOW() WHERE tenant_id = $1 AND id = $2 AND revoked_at IS NULL`, tid, did, raw)
		if err == nil && tag.RowsAffected() == 0 {
			err = ErrRevoked
		}
		return err
	})
}

// receipts answers what became of the given transfers (unknown ids are left out).
func (s *Store) receipts(ctx context.Context, tid uuid.UUID, ids []string) ([]ReceiptStatus, error) {
	out := []ReceiptStatus{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT t.id::text, t.order_id::text, o.order_number
			FROM incoming_transfers t LEFT JOIN orders o ON o.tenant_id = t.tenant_id AND o.id = t.order_id
			WHERE t.tenant_id = $1 AND t.id::text = ANY($2)`, tid, ids)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var r ReceiptStatus
			if err := rows.Scan(&r.ID, &r.OrderID, &r.OrderNumber); err != nil {
				return err
			}
			out = append(out, r)
		}
		return rows.Err()
	})
	return out, err
}

// MeRoutes mounts the phone's own routes (device key only).
func (h *Handler) MeRoutes(r chi.Router) {
	r.Get("/pay-devices/me/setup", h.getSetup)
	r.Put("/pay-devices/me/setup", h.putSetup)
	r.Delete("/pay-devices/me", h.signOut)
	r.Put("/pay-devices/me/health", h.putHealth)
	r.Get("/pay-devices/me/receipts", h.getReceipts)
}

// device returns the calling phone, or answers 403 for a request not signed with a device key.
func device(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	c, _ := auth.ClaimsFromContext(r.Context())
	did, err := uuid.Parse(c.DeviceID)
	if c.DeviceID == "" || err != nil {
		httpx.Error(w, http.StatusForbidden, "forbidden", "هذا المسار لتطبيق CoCo Pay فقط.", nil)
		return uuid.Nil, false
	}
	return did, true
}

// signOut stops this phone's own key, so signing out on the phone ends it on the server too.
func (h *Handler) signOut(w http.ResponseWriter, r *http.Request) {
	did, ok := device(w, r)
	if !ok {
		return
	}
	if _, err := h.store.Revoke(r.Context(), auth.TenantID(r), did); err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) getSetup(w http.ResponseWriter, r *http.Request) {
	did, ok := device(w, r)
	if !ok {
		return
	}
	s, from, err := h.store.loadSetup(r.Context(), auth.TenantID(r), did)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": s, "from": from})
}

func (h *Handler) putSetup(w http.ResponseWriter, r *http.Request) {
	did, ok := device(w, r)
	if !ok {
		return
	}
	var in Setup
	if err := httpx.DecodeJSON(r, &in, maxSetupBody); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الإعداد غير صالحة.", nil)
		return
	}
	if f := in.check(); len(f) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع بيانات الإعداد.", f)
		return
	}
	if err := h.store.saveSetup(r.Context(), auth.TenantID(r), did, in); err != nil {
		if errors.Is(err, ErrRevoked) {
			httpx.Error(w, http.StatusForbidden, "forbidden", "هذا الهاتف لم يعد مرتبطًا بالمتجر.", nil)
			return
		}
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) putHealth(w http.ResponseWriter, r *http.Request) {
	did, ok := device(w, r)
	if !ok {
		return
	}
	var in Health
	if err := httpx.DecodeJSON(r, &in, 8<<10); err != nil || in.Waiting < 0 || in.Unread < 0 || in.Failed < 0 || len(in.AppVersion) > 40 || len(in.Permissions) > 20 {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات حالة الهاتف غير صالحة.", nil)
		return
	}
	if err := h.store.saveHealth(r.Context(), auth.TenantID(r), did, in); err != nil {
		if errors.Is(err, ErrRevoked) {
			httpx.Error(w, http.StatusForbidden, "forbidden", "هذا الهاتف لم يعد مرتبطًا بالمتجر.", nil)
			return
		}
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) getReceipts(w http.ResponseWriter, r *http.Request) {
	if _, ok := device(w, r); !ok {
		return
	}
	ids := []string{}
	for _, id := range strings.Split(r.URL.Query().Get("ids"), ",") {
		if _, err := uuid.Parse(strings.TrimSpace(id)); err == nil {
			ids = append(ids, strings.TrimSpace(id))
		}
	}
	if len(ids) > maxIDs {
		ids = ids[:maxIDs]
	}
	list, err := h.store.receipts(r.Context(), auth.TenantID(r), ids)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}
