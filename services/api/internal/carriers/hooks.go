package carriers

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/money"
)

// HookParser is a company that pushes status changes. It returns the tracking number, the event
// and, when the push carries it, the cash collected (only on delivery).
type HookParser interface {
	ParseHook(raw []byte) (tracking string, ev Event, collected *money.Piasters, err error)
}

// Hook is where a company pushes a store's status changes, and the secret it sends back with each.
type Hook struct {
	URL    string
	Secret string
}

// SetHooks turns on pushed status changes: publicURL is the API's public origin.
func (h *Handler) SetHooks(publicURL, appSecret string) {
	h.publicURL, h.appSecret = strings.TrimRight(publicURL, "/"), appSecret
}

// hookFor is a store's push address and secret for one company. The secret is derived from the
// application secret, so nothing is stored and a store's secret opens no other store.
func (h *Handler) hookFor(tid uuid.UUID, carrier string) (Hook, bool) {
	if h.publicURL == "" || h.appSecret == "" {
		return Hook{}, false
	}
	m := hmac.New(sha256.New, []byte(h.appSecret))
	m.Write([]byte("carrier-hook|" + carrier + "|" + tid.String()))
	return Hook{URL: h.publicURL + "/api/v1/carrier-hooks/" + carrier + "/" + tid.String(), Secret: hex.EncodeToString(m.Sum(nil))}, true
}

// PublicRoutes are reached by the companies themselves, with no session.
func (h *Handler) PublicRoutes(r chi.Router) {
	r.Post("/carrier-hooks/{carrier}/{tenant}", h.receiveHook)
}

// receiveHook checks the store's secret in constant time, reads the raw body before any parsing,
// and records the status. A duplicate push changes nothing; the company always gets a fast answer.
func (h *Handler) receiveHook(w http.ResponseWriter, r *http.Request) {
	carrier := chi.URLParam(r, "carrier")
	tid, err := uuid.Parse(chi.URLParam(r, "tenant"))
	c, ok := h.reg.Get(carrier)
	parser, canParse := c.(HookParser)
	if err != nil || !ok || !canParse {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	hook, on := h.hookFor(tid, carrier)
	got := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !on || !hmac.Equal([]byte(got), []byte(hook.Secret)) {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	raw, err := io.ReadAll(io.LimitReader(r.Body, 64<<10))
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	tracking, ev, collected, err := parser.ParseHook(raw)
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	if err := h.recordEvent(r.Context(), tid, carrier, tracking, ev, collected, true); err != nil {
		slog.Error("carrier hook not recorded", "carrier", carrier, "error", err)
		w.WriteHeader(http.StatusInternalServerError) // the company sends it again
		return
	}
	w.WriteHeader(http.StatusOK)
}

// recordEvent stores a status change once (same status and same attempt count = duplicate), keeps
// the history, and records the cash collected on delivery. The cash counts as remitted only when
// the company's statement says so, never here.
// lateMargin is how far a carrier's clock may lag ours before a push counts as late.
const lateMargin = 15 * time.Minute

// maxEventsKept bounds a shipment's stored history: a company pushing ever-rising attempt
// counts must not grow the row without end.
const maxEventsKept = 200

// cleanEvent makes a pushed or polled event safe to store: a clock far in the future would make
// every later push look late and freeze the status, and a negative attempt count is nonsense.
func cleanEvent(ev Event, now time.Time) Event {
	if ev.At.After(now.Add(lateMargin)) {
		ev.At = now
	}
	if ev.Attempts < 0 {
		ev.Attempts = 0
	}
	if r := []rune(ev.Reason); len(r) > 500 { // letters, not bytes: half a letter is refused by the database
		ev.Reason = string(r[:500])
	}
	return ev
}

// finalStatus reports a status nothing may move a shipment out of: the pieces are back at the
// store, or the shipment was cancelled. (Delivered may still become a return.)
func finalStatus(s Status) bool { return s == Returned || s == Cancelled }

func (h *Handler) recordEvent(ctx context.Context, tid uuid.UUID, carrier, tracking string, ev Event, collected *money.Piasters, push bool) error {
	ev = cleanEvent(ev, time.Now().UTC())
	if collected != nil && *collected < 0 {
		collected = nil
	}
	return db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		var id, orderID uuid.UUID
		var status string
		var attempts int
		var history []byte
		err := tx.QueryRow(ctx, `SELECT id, order_id, status, attempts, events FROM carrier_shipments WHERE tenant_id = $1 AND carrier = $2 AND tracking_number = $3 FOR UPDATE`,
			tid, carrier, tracking).Scan(&id, &orderID, &status, &attempts, &history)
		if err == pgx.ErrNoRows {
			return nil // a shipment created outside coco: nothing to update
		}
		if err != nil {
			return err
		}
		collect := func() error {
			_, err := tx.Exec(ctx, `UPDATE cod_receivables SET collected_piasters = $2, collected_at = COALESCE(collected_at, NOW()), status = 'collected'
				WHERE shipment_id = $1 AND (status = 'expected' OR ($3 AND status = 'collected'))`, id, int64(*collected), push)
			return err
		}
		// A poll may have seen the delivery first; the push that follows is what proves the cash.
		if push && h.delivered != nil && collected != nil && ev.Status == Delivered && Status(status) == Delivered {
			if err := collect(); err != nil {
				return err
			}
			return h.delivered(ctx, tx, tid, orderID.String(), tracking, collected)
		}
		if ev.Status == Unknown || (Status(status) == ev.Status && ev.Attempts <= attempts) {
			return nil
		}
		if finalStatus(Status(status)) {
			return nil // a replayed or late push never un-returns or un-cancels a shipment
		}
		var list []Event
		_ = json.Unmarshal(history, &list)
		// A push that arrives late, older than the last one recorded, never moves the status back; the
		// margin covers the company's clock against ours (polls are stamped by us).
		if n := len(list); push && n > 0 && !ev.At.IsZero() && ev.At.Before(list[n-1].At.Add(-lateMargin)) {
			return nil
		}
		list = append(list, ev)
		if len(list) > maxEventsKept {
			list = list[len(list)-maxEventsKept:]
		}
		all, _ := json.Marshal(list)
		if ev.Attempts < attempts {
			ev.Attempts = attempts
		}
		if _, err := tx.Exec(ctx, `UPDATE carrier_shipments SET status = $2, attempts = $3, exception_reason = NULLIF($4, ''), events = $5, updated_at = NOW() WHERE id = $1`,
			id, string(ev.Status), ev.Attempts, ev.Reason, all); err != nil {
			return err
		}
		if ev.Status == Delivered && collected != nil {
			if err := collect(); err != nil {
				return err
			}
		}
		if ev.Status == Delivered && h.delivered != nil {
			// A poll reads back the amount we asked for, not what the courier took: no proof of cash.
			paid := collected
			if !push {
				paid = nil
			}
			if err := h.delivered(ctx, tx, tid, orderID.String(), tracking, paid); err != nil {
				return err
			}
		}
		// Live everywhere: the order page follows the shipment without a reload.
		return events.Notify(ctx, tx, tid, "orders.changed", map[string]any{"trackingNumber": tracking, "status": string(ev.Status)})
	})
}
