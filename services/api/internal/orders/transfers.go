package orders

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/money"
)

// Wallet transfers. The CoCo Pay server (internal/cocopay) matches the last 4 digits the customer
// wrote (of the transaction number or of the mobile they paid from) with the message on the merchant's phone; here its word becomes money on the order, and a
// transfer that does not arrive in time fails.

// cleanReference is a transaction number in its one stored form, so numbers are compared as equals:
// English digits, no spaces.
func cleanReference(s string) string {
	return egypt.LatinDigits(strings.Join(strings.Fields(s), ""))
}

// lastFour are the last 4 digits of a transaction number, "" when it has fewer.
func lastFour(reference string) string {
	d := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, reference)
	if len(d) < 4 {
		return ""
	}
	return d[len(d)-4:]
}

// transferUsedBy is the number of another order this transfer already paid, "" when none: the same
// transaction number, or, when one side was read by CoCo Pay (which keeps the last 4 digits only), the
// same last 4 and amount within two days. So a transfer confirmed by hand on one order never pays
// another one by itself, nor the other way round.
func transferUsedBy(ctx context.Context, tx pgx.Tx, tid uuid.UUID, reference, last4 string, amount money.Piasters, auto bool, except string) (string, error) {
	var number string
	err := tx.QueryRow(ctx, `SELECT COALESCE(MAX(o.order_number), '') FROM order_money_ledger l JOIN orders o ON o.id = l.order_id AND o.tenant_id = l.tenant_id
		WHERE l.tenant_id = $1 AND l.kind = 'transfer' AND l.order_id::text <> $6 AND (l.reference = $2 OR
			(l.amount_piasters = $4 AND $3 <> '' AND (l.actor_by = 'auto') <> $5 AND l.at > NOW() - INTERVAL '2 days'
			AND CASE WHEN l.actor_by = 'auto' THEN LEFT(l.reference, 4) ELSE RIGHT(regexp_replace(l.reference, '[^0-9]', '', 'g'), 4) END = $3))`,
		tid, reference, last4, amount, auto, except).Scan(&number)
	return number, err
}

// ArrivedTransfer is money CoCo Pay matched to an order.
type ArrivedTransfer struct {
	ID     string // the transfer's own id, the same for ever
	Last4  string
	Amount money.Piasters
}

// TransferArrived records the money of a matched transfer on its order, once however many times it is
// told. Money is never dropped: an order that changed or was cancelled meanwhile still gets its line,
// and shows what is left to pay or to give back.
func (s *Store) TransferArrived(ctx context.Context, tid uuid.UUID, orderID string, in ArrivedTransfer) error {
	// Unique in the store, and the customer's digits are still readable in it.
	ref := in.Last4 + "-" + in.ID[:min(len(in.ID), 8)]
	return db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		st, err := s.beginStep(ctx, tx, tid, orderID, Actor{Name: "auto"})
		if err != nil {
			return err
		}
		o := &st.order
		for _, e := range o.Ledger {
			if e.Reference == ref {
				return nil
			}
		}
		if o.Transfer != nil && o.Transfer.State == "matched" && MoneySummary(*o).PrepaidMissing <= 0 {
			return nil // confirmed by hand before its message came
		}
		other, err := transferUsedBy(ctx, tx, tid, ref, in.Last4, in.Amount, true, o.ID)
		if err != nil {
			return err
		}
		if other != "" {
			why := fmt.Sprintf("التحويل المنتهي بالأرقام %s (%s) مسجّل من قبل على الطلب %s", in.Last4, in.Amount.Format(), other)
			if o.Transfer == nil || o.Transfer.FailReason == why {
				return nil
			}
			t := *o.Transfer
			t.State, t.Reference, t.FailReason = "failed", in.Last4, why
			o.Transfer = &t
			st.note("money", "لم يتأكد التحويل: "+why)
			_, err = s.finishStep(st)
			return err
		}
		channel := ""
		if o.Transfer != nil {
			channel = o.Transfer.Channel
		}
		st.addMoney(MoneyEntry{Kind: "transfer", Amount: in.Amount, Channel: channel, Reference: ref, By: "auto"})
		st.note("money", fmt.Sprintf("تأكد التحويل تلقائيًا: %s عبر %s، آخر أرقام العملية %s", in.Amount.Format(), integrationName(st, channel), in.Last4))
		if o.Transfer == nil { // turned to cash on delivery meanwhile: what arrived is a deposit
			o.PaymentPlan, o.DepositAmount = "deposit", min(MoneySummary(*o).Transferred, o.Total)
		} else if MoneySummary(*o).PrepaidMissing <= 0 {
			t := *o.Transfer
			t.State, t.Reference, t.FailReason = "matched", in.Last4, ""
			o.Transfer = &t
			if err := startConfirmation(st); err != nil {
				return err
			}
		}
		_, err = s.finishStep(st)
		return err
	})
}

// TransferUnclear: the customer wrote these digits and no message with them came in time. The order
// shows them, so the merchant finds the transfer when the customer asks.
func (s *Store) TransferUnclear(ctx context.Context, tid uuid.UUID, orderID, last4 string) error {
	return db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		st, err := s.beginStep(ctx, tx, tid, orderID, Actor{Name: "العميل"})
		if err != nil {
			return err
		}
		if st.order.Transfer == nil || st.order.Transfer.State == "matched" || st.order.Transfer.Reference == last4 {
			return nil
		}
		t := *st.order.Transfer
		t.Reference = last4
		if t.State == "awaiting" {
			t.State = "checking"
		}
		st.order.Transfer = &t
		st.note("money", fmt.Sprintf("كتب العميل آخر الأرقام %s، ولم تصل رسالة تحويل بها حتى الآن", last4))
		_, err = s.finishStep(st)
		return err
	})
}

// expireTransfers fails transfers that passed their waiting time: still awaiting, or with a
// transaction number the customer wrote that no received transfer matched (CoCo Pay matches by
// itself, so nobody reviews it by hand; owner, 2026-11-30, third live review H-4). A failed transfer
// is still matched if the money arrives later (TransferArrived).
func (s *Store) expireTransfers(ctx context.Context, tx pgx.Tx, tid uuid.UUID, now time.Time) error {
	ids, err := orderIDs(ctx, tx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND transfer->>'state' IN ('awaiting', 'checking')
		AND COALESCE(transfer->>'deadline', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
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
		if st.order.Transfer == nil || (st.order.Transfer.State != "awaiting" && st.order.Transfer.State != "checking") {
			continue // the order stopped waiting between the search and the lock
		}
		t := *st.order.Transfer
		// The reason says the amount, the deadline and the reminder, so the merchant acts without
		// opening the log (owner 2026-12-08).
		missing := MoneySummary(st.order).PrepaidMissing.Format()
		reason := fmt.Sprintf("لم يصل التحويل (%s) قبل الموعد %s", missing, waDeadline(st.order, st.loc))
		if t.State == "checking" && t.Reference != "" {
			reason = fmt.Sprintf("لم يصل تحويل يطابق الأرقام %s (%s) قبل الموعد %s", t.Reference, missing, waDeadline(st.order, st.loc))
		}
		if at, err := time.Parse(time.RFC3339, t.RemindedAt); err == nil {
			reason += "، وأُرسل تذكير " + waTime(at, st.loc)
		}
		t.State, t.FailReason = "failed", reason
		st.order.Transfer = &t
		st.note("money", "فشل التحويل: "+reason)
		// The merchant's choice: cancel it, or keep it under «يحتاج إجراء» (the default).
		if st.settings.WA.NotPaid == "cancel" && st.order.DeliveryStatus == "new" {
			if err := tryStep(st, func() error {
				return stepCancel(st, ActionInput{Reason: reason + " (إلغاء تلقائي)", By: "auto"})
			}, func(string) {}); err != nil {
				return err
			}
		}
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
