package orders

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/platform/money"
)

// flowSettings are the merchant's rules the order steps read (Settings > orders and payment,
// Settings > order confirmation), same fields as orderFlow and confirmation in settings-store.ts.
type flowSettings struct {
	TransferTimeoutMinutes int
	TrustedRate            *int            // confirm at once when the customer's delivery rate is at least this
	CallAbove              *money.Piasters // orders at or above this need a phone call
	AutoSend               bool
	ReplyHours             int
}

func loadFlowSettings(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (flowSettings, error) {
	s := flowSettings{TransferTimeoutMinutes: 10, AutoSend: true, ReplyHours: 6}
	var timeout, trusted, replyHours *int
	var callAbove *float64
	var autoSend *bool
	err := tx.QueryRow(ctx, `SELECT (order_flow->>'transferTimeoutMinutes')::int, (confirmation->>'trustedRate')::int,
		(confirmation->>'callAbove')::float8, (confirmation->>'autoSend')::boolean, (confirmation->>'replyHours')::int
		FROM store_settings WHERE tenant_id = $1`, tid).Scan(&timeout, &trusted, &callAbove, &autoSend, &replyHours)
	if errors.Is(err, pgx.ErrNoRows) {
		return s, nil
	}
	if err != nil {
		return s, err
	}
	if timeout != nil {
		s.TransferTimeoutMinutes = *timeout
	}
	if replyHours != nil {
		s.ReplyHours = *replyHours
	}
	if autoSend != nil {
		s.AutoSend = *autoSend
	}
	s.TrustedRate = trusted
	if callAbove != nil && *callAbove > 0 {
		p := money.FromEGP(*callAbove)
		s.CallAbove = &p
	}
	return s, nil
}
