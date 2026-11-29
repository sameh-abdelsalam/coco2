package orders

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/platform/money"
)

// flowSettings are the merchant's rules the order steps read (Settings > orders and payment,
// Settings > order confirmation), same fields as orderFlow and confirmation in settings-store.ts.
type flowSettings struct {
	StoreName              string
	TransferTimeoutMinutes int
	TrustedRate            *int            // confirm at once when the customer's delivery rate is at least this
	CallAbove              *money.Piasters // orders at or above this need a phone call
	WhatsAppEnabled        bool
	AutoSend               bool
	Message                string // confirmation message template ({name}, {order}, {total}); empty uses the default
	ReplyHours             int
	AutoCancelHours        int
	TransferReminderAuto   bool
	TransferReminderMins   int
	NumberAge              string // old | new: sets the daily sending limit
	// Answers sent after the customer's reply; empty uses the defaults in messages.go.
	ReplyConfirmed, ReplyChange, ReplyCancelled string
}

// rawConfirmation mirrors the confirmation JSON the dashboard saves (pounds for amounts).
type rawConfirmation struct {
	TrustedRate             *int     `json:"trustedRate"`
	CallAbove               *float64 `json:"callAbove"`
	WhatsAppEnabled         *bool    `json:"whatsappEnabled"`
	AutoSend                *bool    `json:"autoSend"`
	Message                 string   `json:"message"`
	ReplyHours              *int     `json:"replyHours"`
	AutoCancelHours         *int     `json:"autoCancelHours"`
	TransferReminderAuto    *bool    `json:"transferReminderAuto"`
	TransferReminderMinutes *int     `json:"transferReminderMinutes"`
	NumberAge               string   `json:"numberAge"`
	ReplyConfirmed          string   `json:"replyConfirmed"`
	ReplyChange             string   `json:"replyChange"`
	ReplyCancelled          string   `json:"replyCancelled"`
}

// defaultFlowSettings are the dashboard's defaults (settings-store.ts) for a store that saved none.
func defaultFlowSettings() flowSettings {
	return flowSettings{TransferTimeoutMinutes: 10, AutoSend: true, ReplyHours: 6, TransferReminderAuto: true, TransferReminderMins: 5}
}

func loadFlowSettings(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (flowSettings, error) {
	s := defaultFlowSettings()
	var timeout *int
	var storeName string
	var confJSON []byte
	err := tx.QueryRow(ctx, `SELECT (order_flow->>'transferTimeoutMinutes')::int, COALESCE(store->>'name', ''), confirmation
		FROM store_settings WHERE tenant_id = $1`, tid).Scan(&timeout, &storeName, &confJSON)
	if errors.Is(err, pgx.ErrNoRows) {
		return s, nil
	}
	if err != nil {
		return s, err
	}
	s.StoreName = storeName
	if timeout != nil {
		s.TransferTimeoutMinutes = *timeout
	}
	var c rawConfirmation
	if len(confJSON) > 0 {
		if err := json.Unmarshal(confJSON, &c); err != nil {
			return s, err
		}
	}
	s.TrustedRate, s.Message, s.NumberAge = c.TrustedRate, c.Message, c.NumberAge
	s.ReplyConfirmed, s.ReplyChange, s.ReplyCancelled = c.ReplyConfirmed, c.ReplyChange, c.ReplyCancelled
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
	setBool(&s.TransferReminderAuto, c.TransferReminderAuto)
	setInt(&s.ReplyHours, c.ReplyHours)
	setInt(&s.AutoCancelHours, c.AutoCancelHours)
	setInt(&s.TransferReminderMins, c.TransferReminderMinutes)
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
