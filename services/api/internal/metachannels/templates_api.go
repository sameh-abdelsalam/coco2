package metachannels

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// The WhatsApp messages page (Settings > رسائل واتساب): every fixed message with a preview and
// Meta's review of it on the store's number, and a button under each missing or refused one that sends it
// for review. Meta is asked only while a message is not approved, at most once every two minutes.

// templateView is one message and Meta's review of its template.
type templateView struct {
	Key      string   `json:"key"`
	Title    string   `json:"title"`
	Category string   `json:"category"`
	Preview  string   `json:"preview"` // the message with example values
	Buttons  []string `json:"buttons"`
	Status   string   `json:"status"` // APPROVED | PENDING | REJECTED | PAUSED | MISSING ("" without a number)
	Reason   string   `json:"reason,omitempty"`
	Slots    []string `json:"slots"`         // the values the merchant may use in their own wording
	Own      *ownView `json:"own,omitempty"` // the merchant own wording, if written
}

// ownView is the merchant wording of a message with Meta review of it.
type ownView struct {
	Body    string `json:"body"`
	Preview string `json:"preview"`
	Status  string `json:"status"`
	Reason  string `json:"reason,omitempty"`
}

// previewOf is a copy filled with the example values.
func previewOf(c TplCopy) string {
	values := map[string]string{}
	for _, s := range c.Slots {
		values[s] = example(s)
	}
	return c.FillText(values)
}

const recheckEvery = 2 * time.Minute

// templateViews lists the messages with their previews and no review yet.
func templateViews() []templateView {
	out := []templateView{}
	for _, d := range Templates {
		v := templateView{Key: d.Key, Title: d.Title, Category: d.Category, Preview: previewOf(build(d)), Buttons: []string{}, Slots: OwnSlots(d.Key)}
		for _, b := range d.Buttons {
			v.Buttons = append(v.Buttons, b.Text)
		}
		out = append(out, v)
	}
	return out
}

// reviewOf joins the reviews of one message's copies: refused or paused if any is, approved only
// when all are, missing when none was created.
func reviewOf(statuses, reasons []string) (string, string) {
	missing, pending := 0, 0
	for i, s := range statuses {
		switch s {
		case "REJECTED":
			return "REJECTED", reasonText(reasons[i])
		case "PAUSED", "DISABLED":
			return "PAUSED", ""
		case "":
			missing++
		case "APPROVED":
		default:
			pending++
		}
	}
	switch {
	case missing == len(statuses):
		return "MISSING", ""
	case missing > 0 || pending > 0:
		return "PENDING", ""
	}
	return "APPROVED", ""
}

// templatesState answers the page: the store's confirmations number and every message's review.
func (h *Handler) templatesState(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	waba, stale, err := h.templateAccount(ctx, tid)
	if err != nil {
		httpx.Internal(w)
		return
	}
	if waba != "" && stale && h.cfg.SystemToken != "" {
		_ = syncTemplates(ctx, h.pool, h.cfg.SystemToken, tid, waba) // the last known review is shown if Meta does not answer
	}
	views := templateViews()
	owns, err := loadOwn(ctx, h.pool, tid)
	if err != nil {
		httpx.Internal(w)
		return
	}
	ownCopiesOf := map[string][]TplCopy{}
	for _, o := range owns {
		cs := ownCopies(o.Key, o.Body, o.Version)
		if len(cs) == 0 {
			continue
		}
		ownCopiesOf[o.Key] = cs
		p, _ := ownCopy(o.Key, o.Body, o.Version)
		for i := range views {
			if views[i].Key == o.Key {
				views[i].Own = &ownView{Body: o.Body, Preview: previewOf(p)}
			}
		}
	}
	if waba != "" {
		have := map[string][2]string{}
		err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
			rows, err := tx.Query(ctx, `SELECT name, status, reason FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2`, tid, waba)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var n, s, why string
				if err := rows.Scan(&n, &s, &why); err != nil {
					return err
				}
				have[n] = [2]string{s, why}
			}
			return rows.Err()
		})
		if err != nil {
			httpx.Internal(w)
			return
		}
		copies := map[string][]TplCopy{}
		for _, c := range Copies() {
			copies[c.Key] = append(copies[c.Key], c)
		}
		for i := range views {
			var statuses, reasons []string
			for _, c := range copies[views[i].Key] {
				statuses, reasons = append(statuses, have[c.Name][0]), append(reasons, have[c.Name][1])
			}
			views[i].Status, views[i].Reason = reviewOf(statuses, reasons)
			if views[i].Own != nil {
				statuses, reasons = nil, nil
				for _, c := range ownCopiesOf[views[i].Key] {
					statuses, reasons = append(statuses, have[c.Name][0]), append(reasons, have[c.Name][1])
				}
				views[i].Own.Status, views[i].Own.Reason = reviewOf(statuses, reasons)
			}
		}
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"connected": waba != "", "templates": views})
}

// templateAccount is the WhatsApp account of the confirmations number ("" without one), and whether
// a message there waits for Meta and was not asked about in the last two minutes.
func (h *Handler) templateAccount(ctx context.Context, tid uuid.UUID) (waba string, stale bool, err error) {
	err = db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `SELECT waba_id FROM meta_channels WHERE tenant_id = $1 AND confirmations AND status = 'connected'`, tid).Scan(&waba)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil || waba == "" {
			return err
		}
		return tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2 AND status NOT IN ('APPROVED', 'REJECTED') AND checked_at < $3)`,
			tid, waba, time.Now().Add(-recheckEvery)).Scan(&stale)
	})
	return waba, stale, err
}

// templatesEnsure creates on the account every message it is missing (one removed on Meta, or one
// that failed when the number was chosen) and reads the reviews again.
func (h *Handler) templatesEnsure(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	waba, _, err := h.templateAccount(ctx, tid)
	if err != nil {
		httpx.Internal(w)
		return
	}
	if waba == "" {
		httpx.Error(w, http.StatusConflict, "not_connected", "اربط رقم واتساب للتأكيد أولًا.", nil)
		return
	}
	key := r.URL.Query().Get("key")
	if key != "" {
		if _, ok := baseDef(key); !ok {
			httpx.Error(w, http.StatusBadRequest, "bad_request", "رسالة غير معروفة.", nil)
			return
		}
	}
	if err := ensureTemplates(ctx, h, tid, waba, key); err != nil {
		slog.Error("whatsapp templates", "tenant", tid, "error", err)
		httpx.Error(w, http.StatusBadGateway, "meta_error", "تعذّر إرسال بعض الرسائل إلى Meta للمراجعة. حاول مرة أخرى بعد قليل.", nil)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// templateRoutes are mounted with the owner's routes.
func (h *Handler) templateRoutes(r chi.Router) {
	r.Get("/meta/whatsapp/templates", h.templatesState)
	r.Get("/meta/whatsapp/prices", h.metaPrices)
	r.Post("/meta/whatsapp/templates", h.templatesEnsure)
	r.Put("/meta/whatsapp/templates/{key}", h.saveOwn)
	r.Delete("/meta/whatsapp/templates/{key}", h.deleteOwn)
}
