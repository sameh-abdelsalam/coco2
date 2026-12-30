package orders

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/numbers"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/money"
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
	// Number is the TR- number of a transfer read by CoCo Pay (internal/numbers).
	Number string `json:"number,omitempty"`
	// SenderPhone is the number the receipt says the money came from (01...), when the template reads it.
	SenderPhone string  `json:"senderPhone,omitempty"`
	OrderID     *string `json:"orderId,omitempty"` // a message is used once only
	// Suspect: the phone could not trust its source (an SMS through another message center than the
	// template's sample). It is kept for the merchant's review and never confirms an order by itself.
	Suspect bool `json:"suspect,omitempty"`
}

// walletChannels are the mobile wallets a store's phone may receive on. Wallets pay each other, so
// the customer sees one wallet method and a receipt from any of them may pay its order.
var walletChannels = map[string]bool{"vodafone_cash": true, "etisalat_cash": true, "orange_money": true}

// sameMethod says whether a receipt on one channel may pay an order waiting on another.
func sameMethod(order, receipt string) bool {
	return order == "" || order == receipt || (walletChannels[order] && walletChannels[receipt])
}

// cleanReference is a transaction number in its one stored form, so the one the customer types, the
// merchant types and the phone reads are compared as equals: English digits, no spaces.
func cleanReference(s string) string {
	return egypt.LatinDigits(strings.Join(strings.Fields(s), ""))
}

// AddIncomingTransfer saves a message from the phone and matches waiting orders at once. The same
// transaction number on the same wallet is saved once.
func (s *Store) AddIncomingTransfer(ctx context.Context, tid uuid.UUID, in IncomingTransfer) (IncomingTransfer, error) {
	in.Reference = cleanReference(in.Reference)
	if in.Channel != "instapay" && !walletChannels[in.Channel] {
		return in, &ValidationError{Fields: FieldErrors{"transfer": "طريقة التحويل غير معروفة في المنصة."}}
	}
	if in.Reference == "" || in.Amount <= 0 {
		return in, &ValidationError{Fields: FieldErrors{"transfer": "رسالة التحويل ناقصة: الطريقة ورقم العملية والمبلغ."}}
	}
	in.SenderPhone = LocalPhone(in.SenderPhone)
	if in.ReceivedAt.IsZero() || in.ReceivedAt.After(s.now().Add(10*time.Minute)) {
		in.ReceivedAt = s.now()
	}
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		// The same receipt sent again (SMS and notification) keeps its number.
		err := tx.QueryRow(ctx, `SELECT number FROM incoming_transfers WHERE tenant_id = $1 AND channel = $2 AND reference = $3`,
			tid, in.Channel, in.Reference).Scan(&in.Number)
		if errors.Is(err, pgx.ErrNoRows) {
			in.Number, err = numbers.Next(ctx, tx, tid, numbers.Transfer)
		}
		if err != nil {
			return err
		}
		err = tx.QueryRow(ctx, `INSERT INTO incoming_transfers (tenant_id, channel, amount_piasters, reference, sender, received_at, sender_phone, number, suspect)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (tenant_id, channel, reference) DO UPDATE
			SET sender_phone = CASE WHEN incoming_transfers.sender_phone = '' THEN EXCLUDED.sender_phone ELSE incoming_transfers.sender_phone END,
				-- the same receipt from a trusted source (the wallet app's notification) clears it
				suspect = incoming_transfers.suspect AND EXCLUDED.suspect
			RETURNING id::text`, tid, in.Channel, in.Amount, in.Reference, in.From, in.ReceivedAt, in.SenderPhone, in.Number, in.Suspect).Scan(&in.ID)
		if err != nil {
			return err
		}
		if err := s.matchTransfers(ctx, tx, tid); err != nil {
			return err
		}
		// The phone shows at once whether this receipt paid an order.
		if err := tx.QueryRow(ctx, `SELECT order_id::text FROM incoming_transfers WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, in.ID).Scan(&in.OrderID); err != nil {
			return err
		}
		if in.OrderID != nil {
			return nil
		}
		// Its number already confirmed an order by hand: nothing to tell.
		var used bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM order_money_ledger WHERE tenant_id = $1 AND kind = 'transfer' AND reference = $2)`,
			tid, in.Reference).Scan(&used); err != nil || used {
			return err
		}
		// An amount that paid no order is told once (owner, 2026-12-14), so it is never forgotten.
		body := "رقم العملية " + in.Reference
		if in.SenderPhone != "" {
			body += " من " + in.SenderPhone
		}
		// The order whose customer wrote this number: something else differs (amount, method), so the merchant goes straight to it.
		link := "/orders"
		var id, number string
		err = tx.QueryRow(ctx, `SELECT id::text, order_number FROM orders WHERE tenant_id = $1 AND transfer->>'state' IN ('checking', 'failed')
			AND delivery_status <> 'cancelled_before_ship' AND transfer->>'reference' = $2 ORDER BY created_at DESC LIMIT 1`, tid, in.Reference).Scan(&id, &number)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if id != "" {
			link = "/orders/" + id
			body += "، وهو الرقم الذي كتبه عميل الطلب " + number + "، ويحتاج مراجعة"
		}
		return notify.AddInTx(ctx, tx, tid, notify.KindTransferUnmatched, "تحويل وصل ولم يُطابق بطلب: "+in.Amount.Format(), body+".", link, "transfer:"+in.ID)
	})
	return in, err
}

// ListIncomingTransfers returns the phone's messages, newest first.
func (s *Store) ListIncomingTransfers(ctx context.Context, tid uuid.UUID) ([]IncomingTransfer, error) {
	out := []IncomingTransfer{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id::text, channel, amount_piasters, reference, sender, COALESCE(sender_phone, ''), received_at, order_id::text, number, suspect
			FROM incoming_transfers WHERE tenant_id = $1 ORDER BY received_at DESC LIMIT 500`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var t IncomingTransfer
			if err := rows.Scan(&t.ID, &t.Channel, &t.Amount, &t.Reference, &t.From, &t.SenderPhone, &t.ReceivedAt, &t.OrderID, &t.Number, &t.Suspect); err != nil {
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
	reference = cleanReference(reference)
	if reference == "" {
		return OrderView{}, &StepError{Message: "اكتب رقم العملية."}
	}
	// The number the money came from is optional, but a wrong one is refused (2026-12-02).
	senderPhone = strings.TrimSpace(senderPhone)
	if senderPhone != "" && !customers.IsEgyptMobile(senderPhone) {
		return OrderView{}, &StepError{Message: "اكتب الرقم الذي حوّلت منه صحيحًا، مثل 01012345678."}
	}
	var v OrderView
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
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
// still missing, in two ways: the transaction number the customer wrote (on the wallet the order
// asked for, audit A25), or (owner, 2026-11-26) the number the money came from being the
// customer's own mobile on the order. Anything else never matches by itself.
// The receipts drive the pass (audit A23: every waiting and failed order used to be loaded and
// locked again for each message, for ever); each receipt is locked first, so two callers can
// never spend it twice. A receipt another caller holds is skipped, not waited for: that caller
// may hold an order this one needs, so waiting could deadlock; the next pass (the sweep) retries it.
// Only receipts some waiting order names (its number or a phone) are read: a phone also reads money
// that is for no order, and those would be tried one by one in every pass, more of them every day.
func (s *Store) matchTransfers(ctx context.Context, tx pgx.Tx, tid uuid.UUID) error {
	rows, err := tx.Query(ctx, `WITH waiting AS MATERIALIZED (
			SELECT transfer->>'reference' AS reference, `+plainDigits(`transfer->>'senderPhone'`)+` AS sender, `+plainDigits("customer_phone")+` AS phone
			FROM orders WHERE tenant_id = $1 AND transfer->>'state' IN ('awaiting', 'checking', 'failed') AND delivery_status <> 'cancelled_before_ship'),
		names AS MATERIALIZED (SELECT sender AS phone FROM waiting WHERE sender <> '' UNION SELECT phone FROM waiting WHERE phone <> '')
		SELECT id::text, channel, amount_piasters, reference, COALESCE(sender_phone, ''), received_at
		FROM incoming_transfers t WHERE tenant_id = $1 AND order_id IS NULL AND NOT suspect
			AND (reference IN (SELECT w.reference FROM waiting w WHERE w.reference IS NOT NULL)
				OR sender_phone IN (SELECT n.phone FROM names n) OR '2' || sender_phone IN (SELECT n.phone FROM names n))
		ORDER BY received_at FOR UPDATE OF t SKIP LOCKED`, tid)
	if err != nil {
		return err
	}
	var receipts []matchReceipt
	for rows.Next() {
		var r matchReceipt
		if err := rows.Scan(&r.id, &r.channel, &r.amount, &r.reference, &r.sender, &r.receivedAt); err != nil {
			rows.Close()
			return err
		}
		receipts = append(receipts, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, r := range receipts {
		// A receipt whose number already confirmed an order (typed by hand on the create page or a
		// manual confirm before the message arrived) can never confirm a second one: skip it before
		// any candidate is tried, so the automatic match spends each number once too. The unique
		// index, migration 0051, is the last word on a race; its scope is numbers, not blanks.
		if r.reference != "" {
			var used bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM order_money_ledger WHERE tenant_id = $1 AND kind = 'transfer' AND reference = $2)`,
				tid, r.reference).Scan(&used); err != nil {
				return err
			}
			if used {
				continue
			}
		}
		matched := false
		for _, c := range r.candidates(tid) {
			ids, err := orderIDs(ctx, tx, c.query, c.args...)
			if err != nil {
				return err
			}
			for _, id := range ids {
				matched, err = s.applyMatch(ctx, tx, tid, id, r, c.kind)
				if err != nil {
					return err
				}
				if matched {
					break
				}
			}
			if matched {
				break
			}
		}
	}
	return nil
}

// clearUnmatched removes the «paid no order» notice of the receipts with this number once an order
// takes it: the receipt often arrives before the customer writes its number.
func clearUnmatched(ctx context.Context, tx pgx.Tx, tid uuid.UUID, reference string) error {
	tag, err := tx.Exec(ctx, `DELETE FROM notifications WHERE tenant_id = $1 AND ref IN
		(SELECT 'transfer:' || id::text FROM incoming_transfers WHERE tenant_id = $1 AND reference = $2) AND ref <> ''`, tid, reference)
	if err != nil || tag.RowsAffected() == 0 {
		return err
	}
	return events.Notify(ctx, tx, tid, "notifications.changed", map[string]any{})
}

// matchReceipt is one unused "money received" message the pass tries to spend.
type matchReceipt struct {
	id                string
	channel           string
	amount            money.Piasters
	reference, sender string
	receivedAt        time.Time
}

// candidates are the order searches for one receipt, in the order the match tries them: the
// transaction number, then the number the customer said they transferred from, then the order's
// own mobile. A receipt that names no number or phone skips those searches.
func (r matchReceipt) candidates(tid uuid.UUID) []matchCandidate {
	openTransfer := `delivery_status <> 'cancelled_before_ship' AND transfer->>'state' IN ('awaiting', 'checking', 'failed')`
	channels := []string{"", r.channel}
	if walletChannels[r.channel] {
		channels = slices.AppendSeq(channels, maps.Keys(walletChannels))
	}
	out := []matchCandidate{{
		kind: matchByReference,
		query: `SELECT id::text FROM orders WHERE tenant_id = $1
			AND delivery_status <> 'cancelled_before_ship' AND transfer->>'state' IN ('checking', 'failed')
			AND transfer->>'reference' = $2 AND COALESCE(transfer->>'channel', '') = ANY($3::text[]) ORDER BY created_at`,
		args: []any{tid, r.reference, channels},
	}}
	if r.sender != "" {
		// The order's numbers are stored as typed, so the search reads them the way LocalPhone does:
		// Arabic digits and separators are dropped to plain digits, and a leading 20 (international
		// form) matches the local 01... form of the receipt.
		forms := []string{r.sender, "2" + r.sender}
		out = append(out,
			matchCandidate{kind: matchBySenderPhone, query: `SELECT id::text FROM orders WHERE tenant_id = $1 AND ` + openTransfer + `
				AND ` + plainDigits(`transfer->>'senderPhone'`) + ` = ANY($2::text[]) ORDER BY created_at`, args: []any{tid, forms}},
			matchCandidate{kind: matchByCustomerPhone, query: `SELECT id::text FROM orders WHERE tenant_id = $1 AND ` + openTransfer + `
				AND ` + plainDigits("customer_phone") + ` = ANY($2::text[]) ORDER BY created_at`, args: []any{tid, forms}})
	}
	return out
}

// plainDigits is an SQL expression that turns a stored phone into plain ASCII digits, as
// customers.NormalizePhone does in Go (Arabic-Indic digits converted, everything else dropped).
func plainDigits(col string) string {
	return fmt.Sprintf(`regexp_replace(translate(%s, '٠١٢٣٤٥٦٧٨٩', '0123456789'), '[^0-9]', '', 'g')`, col)
}

// matchKind says which way a receipt was matched, for the activity log.
type matchKind int

const (
	matchByReference matchKind = iota
	matchBySenderPhone
	matchByCustomerPhone
)

func (k matchKind) how() string {
	switch k {
	case matchByReference:
		return "رقم العملية"
	case matchBySenderPhone:
		return "الرقم الذي حوّل منه العميل"
	default:
		return "رقم العميل"
	}
}

// matchCandidate is one order search of a receipt.
type matchCandidate struct {
	kind  matchKind
	query string
	args  []any
}

// applyMatch spends a receipt on an order it matches. The order is re-checked under its lock: the
// state, the number and wallet (a reference match only), and the exact amount still missing; a candidate that
// no longer fits is skipped, never forced.
func (s *Store) applyMatch(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, r matchReceipt, kind matchKind) (bool, error) {
	st, err := s.beginStep(ctx, tx, tid, orderID, Actor{Name: "auto"})
	if err != nil {
		return false, err
	}
	t := st.order.Transfer
	if t == nil || st.order.DeliveryStatus == "cancelled_before_ship" {
		return false, nil
	}
	switch kind {
	case matchByReference:
		if (t.State != "checking" && t.State != "failed") || t.Reference != r.reference ||
			!sameMethod(t.Channel, r.channel) {
			return false, nil
		}
	default:
		if t.State != "awaiting" && t.State != "checking" && t.State != "failed" {
			return false, nil
		}
	}
	if MoneySummary(st.order).PrepaidMissing != r.amount {
		return false, nil
	}
	// A receipt from before this transfer started is money for something else: an old unused
	// receipt with the same sender and amount must never pay a new order. A few minutes of
	// clock difference between the phone and the server are allowed.
	if started, err := time.Parse(time.RFC3339, t.StartedAt); err == nil && r.receivedAt.Before(started.Add(-10*time.Minute)) {
		return false, nil
	}
	tag, err := tx.Exec(ctx, `UPDATE incoming_transfers SET order_id = $3::uuid
		WHERE tenant_id = $1 AND id = coco_uuid($2) AND order_id IS NULL`, tid, r.id, orderID)
	if err != nil {
		return false, err
	}
	if tag.RowsAffected() == 0 {
		return false, nil // another caller spent the receipt between our read and the claim
	}
	if err := clearUnmatched(ctx, tx, tid, r.reference); err != nil {
		return false, err
	}
	st.addMoney(MoneyEntry{Kind: "transfer", Amount: r.amount, Channel: r.channel, Reference: r.reference, By: "auto"})
	t.State, t.Reference, t.FailReason = "matched", r.reference, ""
	st.note("money", fmt.Sprintf("تأكد التحويل تلقائيًا بمطابقة %s: %s عبر %s، رقم العملية %s", kind.how(), r.amount.Format(), integrationName(st, r.channel), r.reference))
	if err := startConfirmation(st); err != nil {
		return false, err
	}
	_, err = s.finishStep(st)
	return true, err
}

// expireTransfers fails transfers that passed their waiting time: still awaiting, or with a
// transaction number the customer wrote that no received transfer matched (CoCo Pay matches by
// itself, so nobody reviews it by hand; owner, 2026-11-30, third live review H-4). A failed transfer
// is still matched if the money arrives later (matchTransfers).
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
			reason = fmt.Sprintf("لم يصل تحويل يطابق رقم العملية %s (%s) قبل الموعد %s", t.Reference, missing, waDeadline(st.order, st.loc))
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
