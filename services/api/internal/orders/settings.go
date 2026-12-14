package orders

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/platform/money"
)

// flowSettings are the merchant's rules the order steps read (Settings > orders and payment,
// Settings > order confirmation). Only what the engine itself reads is here: trustedRate is
// decided inside customer_rating() (migration 0034) and numberAge and sendResultHours are read by
// the WhatsApp worker, each from the same saved JSON, never through this struct.
type flowSettings struct {
	StoreName       string
	CallAbove       *money.Piasters // orders at or above this need a phone call
	WhatsAppEnabled bool
	AutoSend        bool
	ReplyHours      int
	AutoCancelHours int
	WA              WAMessages // store_settings.wa_messages
}

// rawConfirmation holds the confirmation fields the order engine reads (amounts in pounds, as the
// dashboard saves them). The fields it does not hold are consumed elsewhere: customer_rating()
// (migration 0034) reads trustedRate and the WhatsApp worker reads numberAge and sendResultHours.
type rawConfirmation struct {
	CallAbove       *float64 `json:"callAbove"`
	WhatsAppEnabled *bool    `json:"whatsappEnabled"`
	AutoSend        *bool    `json:"autoSend"`
	ReplyHours      *int     `json:"replyHours"`
	AutoCancelHours *int     `json:"autoCancelHours"`
}

// defaultFlowSettings are the dashboard's defaults (settings-store.ts) for a store that saved none.
func defaultFlowSettings() flowSettings {
	return flowSettings{AutoSend: true, ReplyHours: 6}
}

func loadFlowSettings(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (flowSettings, error) {
	s := defaultFlowSettings()
	var storeName string
	var confJSON []byte
	var waJSON []byte
	err := tx.QueryRow(ctx, `SELECT COALESCE(store->>'name', ''), confirmation, wa_messages
		FROM store_settings WHERE tenant_id = $1`, tid).Scan(&storeName, &confJSON, &waJSON)
	if errors.Is(err, pgx.ErrNoRows) {
		return s, nil
	}
	if err != nil {
		return s, err
	}
	s.StoreName = storeName
	if len(waJSON) > 0 {
		if err := json.Unmarshal(waJSON, &s.WA); err != nil {
			return s, err
		}
	}
	var c rawConfirmation
	if len(confJSON) > 0 {
		if err := json.Unmarshal(confJSON, &c); err != nil {
			return s, err
		}
	}
	// Orders from 1000 EGP need a call too unless the merchant set another amount (owner, 2026-11-29).
	callAbove := 1000.0
	if c.CallAbove != nil {
		callAbove = *c.CallAbove
	}
	if callAbove > 0 {
		p := money.FromEGP(callAbove)
		s.CallAbove = &p
	}
	setBool(&s.WhatsAppEnabled, c.WhatsAppEnabled)
	setBool(&s.AutoSend, c.AutoSend)
	setInt(&s.ReplyHours, c.ReplyHours)
	setInt(&s.AutoCancelHours, c.AutoCancelHours)
	// Saved values are read defensively: a zero or negative reply time would fail every
	// confirmation at once, and an unbounded one overflows the sweep's time math.
	if s.ReplyHours <= 0 {
		s.ReplyHours = defaultFlowSettings().ReplyHours
	}
	s.ReplyHours = min(s.ReplyHours, 24*30)
	s.AutoCancelHours = min(max(s.AutoCancelHours, 0), 24*30)
	return s, nil
}

func setBool(dst *bool, v *bool) {
	if v != nil {
		*dst = *v
	}
}

func setInt(dst *int, v *int) {
	if v != nil {
		*dst = *v
	}
}
