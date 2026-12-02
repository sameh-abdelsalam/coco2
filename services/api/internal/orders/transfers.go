package orders

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/customers"
	"koko/services/api/internal/db"
	"koko/services/api/internal/numbers"
	"koko/services/api/internal/platform/money"
)

// Wallet transfers, same as transfers.ts and expireTransfers in engine.ts: the customer writes the
// transaction number, it is matched with a "money received" message from the merchant's phone by
// the same number and the exact amount, and a transfer that does not arrive in time fails.

// IncomingTransfer is a "money received" message read from the merchant's phone.
type IncomingTransfer struct {
	ID         string         `json:"id"`
	Channel    string         `json:"channel"`
	Amount     money.Piasters `json:"amount"`
	Reference  string         `json:"reference"`
	From       string         `json:"from"`
	ReceivedAt time.Time      `json:"receivedAt"`
	// Number is the TR- number of a transfer read by koko Pay (internal/numbers).
	Number string `json:"number,omitempty"`
	// SenderPhone is the number the receipt says the money came from (01...), when the template reads it.
	SenderPhone string  `json:"senderPhone,omitempty"`
	OrderID     *string `json:"orderId,omitempty"` // a message is used once only
}

// AddIncomingTransfer saves a message from the phone and matches waiting orders at once. The same
// transaction number on the same wallet is saved once.
func (s *Store) AddIncomingTransfer(ctx context.Context, tid uuid.UUID, in IncomingTransfer) (IncomingTransfer, error) {
	in.Reference = strings.TrimSpace(in.Reference)
	if in.Channel == "" || in.Reference == "" || in.Amount <= 0 {
		return in, &ValidationError{Fields: FieldErrors{"transfer": "رسالة التحويل ناقصة: الطريقة ورقم العملية والمبلغ."}}
	}
	in.SenderPhone = LocalPhone(in.SenderPhone)
	if in.ReceivedAt.IsZero() {
		in.ReceivedAt = s.now()
	}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		// The same receipt sent again (SMS and notification) keeps its number.
		err := tx.QueryRow(ctx, `SELECT number FROM incoming_transfers WHERE tenant_id = $1 AND channel = $2 AND reference = $3`,
			tid, in.Channel, in.Reference).Scan(&in.Number)
		if errors.Is(err, pgx.ErrNoRows) {
			in.Number, err = numbers.Next(ctx, tx, tid, numbers.Transfer)
		}
		if err != nil {
			return err
		}
		err = tx.QueryRow(ctx, `INSERT INTO incoming_transfers (tenant_id, channel, amount_piasters, reference, sender, received_at, sender_phone, number)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (tenant_id, channel, reference) DO UPDATE
			SET sender_phone = CASE WHEN incoming_transfers.sender_phone = '' THEN EXCLUDED.sender_phone ELSE incoming_transfers.sender_phone END
			RETURNING id::text`, tid, in.Channel, in.Amount, in.Reference, in.From, in.ReceivedAt, in.SenderPhone, in.Number).Scan(&in.ID)
		if err != nil {
			return err
		}
		if err := s.matchTransfers(ctx, tx, tid); err != nil {
			return err
		}
		// The phone shows at once whether this receipt paid an order.
		return tx.QueryRow(ctx, `SELECT order_id::text FROM incoming_transfers WHERE tenant_id = $1 AND id = koko_uuid($2)`, tid, in.ID).Scan(&in.OrderID)
	})
	return in, err
}

// ListIncomingTransfers returns the phone's messages, newest first.
func (s *Store) ListIncomingTransfers(ctx context.Context, tid uuid.UUID) ([]IncomingTransfer, error) {
	out := []IncomingTransfer{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id::text, channel, amount_piasters, reference, sender, received_at, order_id::text, number
			FROM incoming_transfers WHERE tenant_id = $1 ORDER BY received_at DESC LIMIT 500`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var t IncomingTransfer
			if err := rows.Scan(&t.ID, &t.Channel, &t.Amount, &t.Reference, &t.From, &t.ReceivedAt, &t.OrderID, &t.Number); err != nil {
				return err
			}
			out = append(out, t)
		}
		return rows.Err()
	})
	return out, err
}

// SubmitTransferReference records the transaction number and the number the money came from that
// the customer wrote, then tries to match them.
func (s *Store) SubmitTransferReference(ctx context.Context, tid uuid.UUID, orderID, reference, senderPhone string) (OrderView, error) {
	reference = strings.TrimSpace(reference)
	if reference == "" {
		return OrderView{}, &StepError{Message: "اكتب رقم العملية."}
	}
	// The number the money came from is optional, but a wrong one is refused (2026-12-02).
	senderPhone = strings.TrimSpace(senderPhone)
	if senderPhone != "" && !customers.IsEgyptMobile(senderPhone) {
		return OrderView{}, &StepError{Message: "اكتب الرقم الذي حوّلت منه صحيحًا، مثل 01012345678."}
	}
	var v OrderView
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		st, err := s.beginStep(ctx, tx, tid, orderID, Actor{Name: "العميل"})
		if err != nil {
			return err
		}
		t := st.order.Transfer
		if t == nil || t.State == "matched" {
			return &StepError{Message: "لا ينتظر هذا الطلب تحويلًا."}
		}
		next := *t
		next.State, next.Reference = "checking", reference
		if senderPhone != "" {
			next.SenderPhone = senderPhone
		}
		st.order.Transfer = &next
		st.note("money", fmt.Sprintf("كتب العميل رقم العملية %s، وجارٍ التحقق", reference))
		if _, err := s.finishStep(st); err != nil {
			return err
		}
		if err := s.matchTransfers(ctx, tx, tid); err != nil {
			return err
		}
		saved, err := loadOrder(ctx, tx, tid, orderID, false)
		if err != nil {
			return err
		}
		v = viewOf(saved, st.rules)
		return nil
	})
	return v, err
}

// matchTransfers matches waiting orders with unused phone messages, always on the exact amount
// still missing, in two ways: the transaction number the customer wrote, or (owner, 2026-11-26)
// the number the money came from being the customer's own mobile on the order. Anything else never
// matches by itself.
func (s *Store) matchTransfers(ctx context.Context, tx pgx.Tx, tid uuid.UUID) error {
	// Nothing to match without an unused receipt: every waiting and failed order used to be loaded
	// and locked on every sweep, for ever (audit A23).
	var unused bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM incoming_transfers WHERE tenant_id = $1 AND order_id IS NULL)`, tid).Scan(&unused); err != nil || !unused {
		return err
	}
	ids, err := orderIDs(ctx, tx, `SELECT id::text FROM orders WHERE tenant_id = $1
		AND transfer->>'state' IN ('awaiting', 'checking', 'failed') AND delivery_status <> 'cancelled_before_ship'
		ORDER BY created_at`, tid)
	if err != nil {
		return err
	}
	for _, id := range ids {
		st, err := s.beginStep(ctx, tx, tid, id, Actor{Name: "auto"})
		if err != nil {
			return err
		}
		t := *st.order.Transfer
		missing := MoneySummary(st.order).PrepaidMissing
		if missing <= 0 {
			continue
		}
		var msgID, channel, reference string
		var amount money.Piasters
		how := ""
		// A failed transfer keeps the number the customer wrote, so money arriving late still matches.
		if (t.State == "checking" || t.State == "failed") && t.Reference != "" {
			err = tx.QueryRow(ctx, `SELECT id::text, channel, amount_piasters, reference FROM incoming_transfers WHERE tenant_id = $1
				AND order_id IS NULL AND reference = $2 AND amount_piasters = $3 ORDER BY received_at LIMIT 1 FOR UPDATE`,
				tid, t.Reference, missing).Scan(&msgID, &channel, &amount, &reference)
			how = "رقم العملية"
		} else {
			err = pgx.ErrNoRows
		}
		// Then the number the customer said the money came from (2026-12-02), then the order's own mobile.
		for _, by := range []struct{ phone, how string }{
			{LocalPhone(t.SenderPhone), "الرقم الذي حوّل منه العميل"},
			{LocalPhone(st.order.CustomerPhone), "رقم العميل"},
		} {
			if !errors.Is(err, pgx.ErrNoRows) || by.phone == "" {
				continue
			}
			err = tx.QueryRow(ctx, `SELECT id::text, channel, amount_piasters, reference FROM incoming_transfers WHERE tenant_id = $1
				AND order_id IS NULL AND sender_phone = $2 AND amount_piasters = $3 ORDER BY received_at LIMIT 1 FOR UPDATE`,
				tid, by.phone, missing).Scan(&msgID, &channel, &amount, &reference)
			how = by.how
		}
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE incoming_transfers SET order_id = $3::uuid WHERE tenant_id = $1 AND id = koko_uuid($2)`, tid, msgID, id); err != nil {
			return err
		}
		st.addMoney(MoneyEntry{Kind: "transfer", Amount: amount, Channel: channel, Reference: reference, By: "auto"})
		t.State, t.Reference, t.FailReason = "matched", reference, ""
		st.order.Transfer = &t
		st.note("money", fmt.Sprintf("تأكد التحويل تلقائيًا بمطابقة %s: %s عبر %s، رقم العملية %s", how, amount.Format(), integrationName(st, channel), reference))
		if err := startConfirmation(st); err != nil {
			return err
		}
		if _, err := s.finishStep(st); err != nil {
			return err
		}
	}
	return nil
}

// expireTransfers fails transfers that passed their waiting time: still awaiting, or with a
// transaction number the customer wrote that no received transfer matched (koko Pay matches by
// itself, so nobody reviews it by hand; owner, 2026-11-30, third live review H-4). A failed transfer
// is still matched if the money arrives later (matchTransfers).
func (s *Store) expireTransfers(ctx context.Context, tx pgx.Tx, tid uuid.UUID, now time.Time) error {
	ids, err := orderIDs(ctx, tx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND transfer->>'state' IN ('awaiting', 'checking')
		AND (transfer->>'deadline')::timestamptz <= $2`, tid, now)
	if err != nil {
		return err
	}
	for _, id := range ids {
		st, err := s.beginStep(ctx, tx, tid, id, Actor{Name: "النظام"})
		if err != nil {
			return err
		}
		if MoneySummary(st.order).PrepaidMissing <= 0 {
			continue
		}
		t := *st.order.Transfer
		minutes := t.TimeoutMinutes
		reason := "لم يصل التحويل في المهلة المحددة"
		if minutes > 0 {
			reason = fmt.Sprintf("لم يصل التحويل خلال %d دقيقة", minutes)
		}
		if t.State == "checking" && t.Reference != "" {
			reason = fmt.Sprintf("لم يصل تحويل يطابق رقم العملية %s في المهلة المحددة", t.Reference)
			if minutes > 0 {
				reason = fmt.Sprintf("لم يصل تحويل يطابق رقم العملية %s خلال %d دقيقة", t.Reference, minutes)
			}
		}
		t.State, t.FailReason = "failed", reason
		st.order.Transfer = &t
		st.note("money", "فشل التحويل: "+reason)
		if _, err := s.finishStep(st); err != nil {
			return err
		}
	}
	return nil
}

func orderIDs(ctx context.Context, tx pgx.Tx, query string, args ...any) ([]string, error) {
	rows, err := tx.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}
