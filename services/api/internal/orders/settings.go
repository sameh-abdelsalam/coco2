package orders

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/platform/money"
)

// flowSettings are the merchant's rules the order steps read (Settings > orders and payment,
// Settings > order confirmation). Only what the engine itself reads is here: trustedRate is
// decided inside customer_rating() (migration 0034) and numberAge and sendResultHours are read by
// the WhatsApp worker, each from the same saved JSON, never through this struct.
type flowSettings struct {
	StoreName string
	CallAbove *money.Piasters // orders at or above this need a phone call
	// BigOrders and RiskyCustomers: what an order at or above CallAbove, and a customer rated risky
	// or critical, go through: "whatsapp_call" (the message, then a call), "call" (a call only, no
	// message) or "whatsapp" (the customer's confirm is enough).
	BigOrders       string
	RiskyCustomers  string
	WhatsAppEnabled bool
	AutoSend        bool
	ReplyHours      int
	AutoCancelHours int
	// The hour (0-23, store time) a wait of whole days ends at; nil: the hour it started (waitEnds).
	ReplyAt      *int
	AutoCancelAt *int
	WA           WAMessages // store_settings.wa_messages
	Review       reviewSettings
}

// reviewSettings are the suspect orders page's settings (order_flow, its «الإعدادات» tab).
type reviewSettings struct {
	On         bool // hold suspect orders at all
	Duplicates bool // hold the second copy of an order
	Flood      bool // hold a sudden wave of orders from new numbers
	HoldHours  int  // a held order nobody touched goes on after this
}

type rawReview struct {
	On         *bool `json:"reviewOn"`
	Duplicates *bool `json:"reviewDuplicates"`
	Flood      *bool `json:"reviewFlood"`
	HoldHours  *int  `json:"reviewHours"`
}

// rawConfirmation holds the confirmation fields the order engine reads (amounts in pounds, as the
// dashboard saves them). The fields it does not hold are consumed elsewhere: customer_rating()
// (migration 0034) reads trustedRate and the WhatsApp worker reads numberAge and sendResultHours.
type rawConfirmation struct {
	CallAbove       *float64 `json:"callAbove"`
	BigOrders       string   `json:"bigOrders"`
	RiskyCustomers  string   `json:"riskyCustomers"`
	WhatsAppEnabled *bool    `json:"whatsappEnabled"`
	AutoSend        *bool    `json:"autoSend"`
	ReplyHours      *int     `json:"replyHours"`
	AutoCancelHours *int     `json:"autoCancelHours"`
	ReplyAt         *int     `json:"replyAt"`
	AutoCancelAt    *int     `json:"autoCancelAt"`
}

// defaultFlowSettings are the dashboard's defaults (settings-store.ts) for a store that saved none.
func defaultFlowSettings() flowSettings {
	return flowSettings{AutoSend: true, ReplyHours: 6, Review: reviewSettings{On: true, Duplicates: true, Flood: true, HoldHours: 2}}
}

func loadFlowSettings(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (flowSettings, error) {
	s := defaultFlowSettings()
	var storeName string
	var confJSON []byte
	var waJSON []byte
	var flowJSON []byte
	err := tx.QueryRow(ctx, `SELECT COALESCE(store->>'name', ''), confirmation, wa_messages, order_flow
		FROM store_settings WHERE tenant_id = $1`, tid).Scan(&storeName, &confJSON, &waJSON, &flowJSON)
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
	var rv rawReview
	_ = json.Unmarshal(flowJSON, &rv) // a value it cannot read keeps the default, never stops an order
	setBool(&s.Review.On, rv.On)
	setBool(&s.Review.Duplicates, rv.Duplicates)
	setBool(&s.Review.Flood, rv.Flood)
	setInt(&s.Review.HoldHours, rv.HoldHours)
	s.Review.HoldHours = min(max(s.Review.HoldHours, 1), 72)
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
	s.BigOrders, s.RiskyCustomers = callRule(c.BigOrders), callRule(c.RiskyCustomers)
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
	s.ReplyAt, s.AutoCancelAt = hourOfDay(c.ReplyAt), hourOfDay(c.AutoCancelAt)
	return s, nil
}

// replyEnds is when the merchant is told that a customer whose request arrived at start did not reply.
func (s flowSettings) replyEnds(start time.Time, loc *time.Location) time.Time {
	return waitEnds(start, float64(s.ReplyHours), s.ReplyAt, loc)
}

// cancelEnds is when that order is cancelled by itself; false when the store never cancels.
func (s flowSettings) cancelEnds(start time.Time, loc *time.Location) (time.Time, bool) {
	return waitEnds(start, float64(s.AutoCancelHours), s.AutoCancelAt, loc), s.AutoCancelHours > 0
}

// callRule reads a saved call choice; anything else is the default, the message then a call.
func callRule(v string) string {
	if v == "call" || v == "whatsapp" {
		return v
	}
	return "whatsapp_call"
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
