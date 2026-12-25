// Package settings serves the store's settings page: store details, tracking pixels,
// order confirmation and the order and payment rules. They are kept as the same JSON sections the
// dashboard uses (settings-store.ts), one row per store in store_settings; the order steps read
// confirmation and order_flow from there (internal/orders/settings.go).
package settings

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/httpx"
)

// Settings are the page's sections, each kept as the dashboard sends it.
type Settings struct {
	Store        json.RawMessage `json:"store"`
	Tracking     json.RawMessage `json:"tracking"`
	Confirmation json.RawMessage `json:"confirmation"`
	OrderFlow    json.RawMessage `json:"orderFlow"`
	WAMessages   json.RawMessage `json:"waMessages"` // the WhatsApp messages' choices (orders.WAMessages)
	Setup        json.RawMessage `json:"setup"`      // the guided setup of a new store (setup)
}

// Store reads and writes a store's settings row.
type Store struct{ pool *pgxpool.Pool }

func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// Get returns the store's settings; a store that saved none gets empty sections.
func (s *Store) Get(ctx context.Context, tid uuid.UUID) (Settings, error) {
	out := Settings{Store: json.RawMessage("{}"), Tracking: json.RawMessage("{}"), Confirmation: json.RawMessage("{}"), OrderFlow: json.RawMessage("{}"), WAMessages: json.RawMessage("{}"), Setup: json.RawMessage("{}")}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `SELECT store, tracking, confirmation, order_flow, wa_messages, setup FROM store_settings WHERE tenant_id = $1`, tid).
			Scan(&out.Store, &out.Tracking, &out.Confirmation, &out.OrderFlow, &out.WAMessages, &out.Setup)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	})
	return out, err
}

// SaveDashboard is Save for the settings page: the tracking section is merged with the stored
// secrets inside the save's own transaction, under the row lock, so a Meta connect that lands
// between the page reading and saving can never be rolled back to the old pixel and token.
func (s *Store) SaveDashboard(ctx context.Context, tid uuid.UUID, in Settings) (Settings, error) {
	return s.save(ctx, tid, in, true)
}

// Save replaces the sections that were sent; a missing section is kept as it was.
func (s *Store) Save(ctx context.Context, tid uuid.UUID, in Settings) (Settings, error) {
	return s.save(ctx, tid, in, false)
}

func (s *Store) save(ctx context.Context, tid uuid.UUID, in Settings, mergeSecrets bool) (Settings, error) {
	section := func(raw json.RawMessage) any {
		if len(raw) == 0 || string(raw) == "null" {
			return nil
		}
		return string(raw)
	}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO store_settings (tenant_id) VALUES ($1) ON CONFLICT (tenant_id) DO NOTHING`, tid)
		if err != nil {
			return err
		}
		if mergeSecrets && len(in.Tracking) > 0 && string(in.Tracking) != "null" {
			var stored json.RawMessage
			if err := tx.QueryRow(ctx, `SELECT tracking FROM store_settings WHERE tenant_id = $1 FOR UPDATE`, tid).Scan(&stored); err != nil {
				return err
			}
			in.Tracking = mergeTracking(in.Tracking, stored)
		}
		_, err = tx.Exec(ctx, `UPDATE store_settings SET
				store = COALESCE($2::jsonb, store),
				tracking = COALESCE($3::jsonb, tracking),
				confirmation = COALESCE($4::jsonb, confirmation),
				order_flow = COALESCE($5::jsonb, order_flow),
				wa_messages = COALESCE($6::jsonb, wa_messages),
				setup = COALESCE($7::jsonb, setup),
				updated_at = NOW()
			WHERE tenant_id = $1`,
			tid, section(json.RawMessage(egypt.LatinDigits(string(in.Store)))), section(in.Tracking), section(in.Confirmation), section(in.OrderFlow), section(in.WAMessages), section(in.Setup))
		return err
	})
	if err != nil {
		return Settings{}, err
	}
	return s.Get(ctx, tid)
}

// Handler serves GET /admin/settings (anyone signed in) and PUT /admin/settings (the owner).
type Handler struct{ store *Store }

func NewHandler(store *Store) *Handler { return &Handler{store: store} }

// Routes mounts reading; SaveRoute mounts saving and goes inside the owner-only group.
func (h *Handler) Routes(r chi.Router)    { r.Get("/settings", h.Get) }
func (h *Handler) SaveRoute(r chi.Router) { r.Put("/settings", h.Save) }

func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	s, err := h.store.Get(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	s.Tracking = maskTracking(s.Tracking)
	httpx.JSON(w, http.StatusOK, map[string]any{"data": s})
}

func (h *Handler) Save(w http.ResponseWriter, r *http.Request) {
	var in Settings
	if err := httpx.DecodeJSON(r, &in, 256<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الإعدادات غير صالحة.", nil)
		return
	}
	for _, raw := range []json.RawMessage{in.Store, in.Tracking, in.Confirmation, in.OrderFlow, in.WAMessages, in.Setup} {
		if len(raw) > 0 && string(raw) != "null" && raw[0] != '{' {
			httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الإعدادات غير صالحة.", nil)
			return
		}
	}
	for section, raw := range map[string]json.RawMessage{"confirmation": in.Confirmation, "orderFlow": in.OrderFlow} {
		if msg := badNumber(section, raw) + badChoice(section, raw); msg != "" {
			httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", msg, nil)
			return
		}
	}
	if len(in.WAMessages) > 0 && string(in.WAMessages) != "null" {
		var wa orders.WAMessages
		if json.Unmarshal(in.WAMessages, &wa) != nil {
			httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الإعدادات غير صالحة.", nil)
			return
		}
		if msg := wa.Validate(); msg != "" {
			httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", msg, nil)
			return
		}
	}
	if len(in.Setup) > 0 && string(in.Setup) != "null" {
		clean, ok := cleanSetup(in.Setup)
		if !ok {
			httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الإعدادات غير صالحة.", nil)
			return
		}
		in.Setup = clean
	}
	s, err := h.store.SaveDashboard(r.Context(), auth.TenantID(r), in)
	if err != nil {
		httpx.Internal(w)
		return
	}
	s.Tracking = maskTracking(s.Tracking)
	httpx.JSON(w, http.StatusOK, map[string]any{"data": s, "message": "تم حفظ الإعدادات"})
}
