package orders

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/metachannels"
	"coco/services/api/internal/msglinks"
)

// Confirming new orders on WhatsApp, same as confirmation.ts: the message goes out through the
// outbox (sent by coco-worker through the store's official number), the customer's button moves the
// order, no reply after the reply time needs the merchant, and an optional auto cancel closes
// unconfirmed orders.

// whatsappReady: the store's number is linked and confirmation by WhatsApp is on. confirmReady
// adds that the confirmation request can reach the customer: on the official number Meta approved
// its template; before that the order stays with the merchant instead of claiming to wait for a
// reply that never comes (owner 2026-12-11).
func whatsappReady(ctx context.Context, tx pgx.Tx, tid uuid.UUID, fs flowSettings) (ready, confirmReady bool, err error) {
	if !fs.WhatsAppEnabled {
		return false, false, nil
	}
	// One way at a time: an official number chosen for confirmations, or else the quick link (CoCo
	// Done, parked, which needs no template).
	var waba string
	err = tx.QueryRow(ctx, `SELECT COALESCE(waba_id, '') FROM meta_channels WHERE tenant_id = $1 AND confirmations AND status = 'connected' LIMIT 1`, tid).Scan(&waba)
	if err == nil {
		c, _ := metachannels.FindCopy("order_confirm")
		err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2 AND name = $3 AND status = 'APPROVED')`,
			tid, waba, c.Name).Scan(&confirmReady)
		return true, confirmReady, err
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return false, false, err
	}
	var state string
	err = tx.QueryRow(ctx, `SELECT state FROM whatsapp_links WHERE tenant_id = $1`, tid).Scan(&state)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, false, nil
	}
	return state == "connected", state == "connected", err
}

// IntlPhone turns an Egyptian mobile (01...) into WhatsApp's international digits (201...).
func IntlPhone(phone string) string {
	d := customers.NormalizePhone(phone)
	if strings.HasPrefix(d, "0") && len(d) == 11 {
		return "2" + d
	}
	return d
}

// LocalPhone turns WhatsApp's international digits back into the stored form (01...).
func LocalPhone(intl string) string {
	d := customers.NormalizePhone(intl)
	if strings.HasPrefix(d, "20") && len(d) == 12 {
		return d[1:]
	}
	return d
}

// setConfirmation changes the confirmation state with a log line, like set() in confirmation.ts.
func (s *step) setConfirmation(state, text string, edit func(c *ConfirmationCheck)) {
	c := ConfirmationCheck{Channel: "manual"}
	if s.order.Confirmation != nil {
		c = *s.order.Confirmation
	}
	c.State = state
	// The problem line stays with a state that waits on the merchant, and goes with any other.
	c.Why, c.Fix = "", ""
	if ConfirmationNeedsMerchant[state] {
		c.Why = text
	}
	if edit != nil {
		edit(&c)
	}
	s.order.Confirmation = &c
	s.note("message", text)
}

// stepSendConfirmation sends (or sends again) the WhatsApp confirmation message.
func stepSendConfirmation(s *step, _ ActionInput) error {
	if !s.rules.ConfirmReady || !hasWhatsApp(s.order) {
		s.setConfirmation("send_failed", "تعذّر إرسال رسالة التأكيد: واتساب غير مربوط، أو رسالة التأكيد لم توافق عليها Meta بعد، أو رقم العميل ليس عليه واتساب", func(c *ConfirmationCheck) { c.Channel = "whatsapp" })
		return nil
	}
	if err := s.waQueue("confirmation", "order_confirm", nil, "", ""); err != nil {
		return err
	}
	sentAt := s.now.UTC().Format(time.RFC3339)
	s.setConfirmation("waiting_reply", fmt.Sprintf("رسالة التأكيد في طريقها للإرسال عبر واتساب، ومهلة الرد %s بعد وصولها", waitText(s.settings.ReplyHours, s.settings.ReplyAt)),
		func(c *ConfirmationCheck) { c.Channel, c.SentAt, c.Reminders, c.RemindedAt = "whatsapp", sentAt, 0, "" })
	return nil
}

// Reply is what the customer answered.
type Reply string

// The replies: the message's buttons (their payloads), or typing 1 or 3 (no change option since
// 2026-12-08: the customer writes to the store for a change).
const (
	ReplyConfirm Reply = "confirm"
	ReplyCancel  Reply = "cancel"
)

// ParseReply reads a customer's text: 1/١ confirm, 3/٣ cancel. Any other text is not a reply (it
// stays a normal chat message for the merchant).
func ParseReply(text string) (Reply, bool) {
	t := strings.ToLower(strings.TrimSpace(text))
	switch t {
	case "1", "١":
		return ReplyConfirm, true
	case "3", "٣":
		return ReplyCancel, true
	}
	return "", false
}

// CustomerReply applies a WhatsApp reply to the customer's newest new order that waits for one.
// It returns false when no order waits for this customer's reply.
func (s *Store) CustomerReply(ctx context.Context, tid uuid.UUID, phone string, reply Reply, note string) (bool, error) {
	applied := false
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		applied = false
		id, err := waitingOrder(ctx, tx, tid, phone)
		if id == "" || err != nil {
			return err
		}
		st, err := s.beginStep(ctx, tx, tid, id, Actor{Name: "العميل عبر واتساب"})
		if err != nil {
			return err
		}
		// The order must still wait for the answer it was found by: between the search above and
		// this lock the merchant may have confirmed or cancelled it, and a second confirmation
		// would hold the stock twice.
		c := st.order.Confirmation
		if st.order.DeliveryStatus != "new" || c == nil || !waitsAnswer[c.State] {
			return nil
		}
		if err := applyReply(st, reply, note); err != nil {
			return err
		}
		applied = true
		_, err = s.finishStep(st)
		return err
	})
	return applied, err
}

// waitsAnswer: the confirmation states a customer's WhatsApp answer still moves; after a text of
// theirs (change_requested) a button press still confirms or cancels.
var waitsAnswer = map[string]bool{"waiting_reply": true, "no_reply": true, "change_requested": true}

// waitingOrder is the customer's newest new order that waits for their WhatsApp answer, or "".
func waitingOrder(ctx context.Context, tx pgx.Tx, tid uuid.UUID, phone string) (string, error) {
	var id string
	err := tx.QueryRow(ctx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND delivery_status = 'new'
		AND confirmation->>'channel' = 'whatsapp' AND confirmation->>'state' IN ('waiting_reply', 'no_reply', 'change_requested')
		AND customer_phone_digits = $2 ORDER BY created_at DESC LIMIT 1`,
		tid, LocalPhone(phone)).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return id, err
}

// CustomerWrote: the customer wrote a text instead of pressing a button while their order waits
// for the answer (owner 2026-12-17). The order shows «يحتاج إجراء» with their words, so the
// merchant reads the chat and decides; the buttons still work after it.
func (s *Store) CustomerWrote(ctx context.Context, tid uuid.UUID, phone, text string) error {
	if text = strings.TrimSpace(text); text == "" {
		return nil
	}
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		id, err := waitingOrder(ctx, tx, tid, phone)
		if id == "" || err != nil {
			return err
		}
		st, err := s.beginStep(ctx, tx, tid, id, Actor{Name: "العميل عبر واتساب"})
		if err != nil {
			return err
		}
		if c := st.order.Confirmation; st.order.DeliveryStatus != "new" || c == nil || !waitsAnswer[c.State] {
			return nil
		}
		st.setConfirmation("change_requested", "أرسل العميل رسالة بخصوص الطلب: «"+quote(text)+"»", nil)
		_, err = s.finishStep(st)
		return err
	})
}

func applyReply(s *step, reply Reply, note string) error {
	o := s.order
	if note = strings.TrimSpace(note); note != "" {
		c := ConfirmationCheck{Channel: "whatsapp"}
		if s.order.Confirmation != nil {
			c = *s.order.Confirmation
		}
		c.CustomerNote = note
		s.order.Confirmation = &c
		o = s.order
	}
	switch reply {
	case ReplyConfirm:
		if MoneySummary(o).PrepaidMissing > 0 {
			// The merchant asked for a deposit after the message went out: the customer's
			// "confirm" does not waive it, and stock is not held before the money arrives.
			s.setConfirmation("manual", "أكد العميل عبر واتساب، وبانتظار تحويل العربون قبل التأكيد", nil)
			return nil
		}
		if cs := s.settings; cs.CallAbove != nil && o.Total >= *cs.CallAbove && cs.BigOrders != "whatsapp" {
			s.setConfirmation("call_needed", fmt.Sprintf("أكّد العميل على واتساب، لكن قيمة الطلب %s، والطلبات من %s فأكثر تحتاج مكالمة.", o.Total.Format(), cs.CallAbove.Format()), nil)
			return nil
		}
		if needsCall(o.CustomerTier) && s.settings.RiskyCustomers != "whatsapp" {
			s.setConfirmation("call_needed", "أكّد العميل على واتساب، لكن تقييمه «"+customers.TierLabels[o.CustomerTier]+"».", nil)
			return nil
		}
		answered := false
		err := tryStep(s, func() error {
			if err := stepConfirm(s, ActionInput{Channel: "whatsapp"}); err != nil {
				return err
			}
			answered = true
			return nil
		},
			func(why string) {
				s.setConfirmation("confirm_blocked", "أكّد العميل على واتساب، وتعذّر تأكيد الطلب: "+why, nil)
			})
		if err != nil || !answered {
			return err
		}
		return s.waQueue("reply", "order_confirmed", nil, msglinks.Track, s.order.OrderNumber)
	case ReplyCancel:
		// The customer's own answer cancels the order automatically; if that fails the merchant decides.
		answered := false
		err := tryStep(s, func() error {
			if err := stepCancel(s, ActionInput{Reason: "طلب العميل الإلغاء عبر واتساب", By: "auto"}); err != nil {
				return err
			}
			answered = true
			return nil
		},
			func(why string) {
				s.setConfirmation("declined", "طلب العميل إلغاء الطلب على واتساب، وتعذّر إلغاؤه: "+why, nil)
			})
		if err != nil || !answered {
			return err
		}
		return s.waQueue("reply", "order_cancelled", nil, msglinks.Store, "")
	}
	return nil
}

// tryStep runs a step; a refusal (StepError) goes to onRefused instead of failing the reply.
func tryStep(s *step, run func() error, onRefused func(why string)) error {
	err := run()
	var se *StepError
	if errors.As(err, &se) {
		onRefused(se.Message)
		return nil
	}
	return err
}

// confirmationDelivered says when the order's latest confirmation message reached WhatsApp: the
// reply time starts then, not when the message was queued (audit A47: with at most 30 messages an
// hour per number, a busy store's messages waited for hours and orders were marked «لم يرد العميل»
// or cancelled before the customer received anything). queued is true while it still waits to be
// sent; once handed to CoCo Done it counts from then (or from when it was sent). A failed
// message, or one from before the send time was kept, counts from queuedAt.
func confirmationDelivered(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, queuedAt time.Time) (start time.Time, queued bool, err error) {
	var status string
	var done *time.Time
	err = tx.QueryRow(ctx, `SELECT status, COALESCE(done_at, handed_at) FROM whatsapp_outbox
		WHERE tenant_id = $1 AND order_id = $2::uuid AND kind = 'confirmation' ORDER BY created_at DESC LIMIT 1`, tid, orderID).Scan(&status, &done)
	if errors.Is(err, pgx.ErrNoRows) {
		return queuedAt, false, nil
	}
	if err != nil {
		return queuedAt, false, err
	}
	switch {
	case status == "queued":
		return queuedAt, true, nil
	case (status == "sent" || status == "handed") && done != nil && done.After(queuedAt):
		return *done, false, nil
	}
	return queuedAt, false, nil
}

// expireConfirmations handles no reply after the reply time and the optional auto cancel.
func (s *Store) expireConfirmations(ctx context.Context, tx pgx.Tx, tid uuid.UUID, now time.Time) error {
	// Only orders whose first deadline has passed are loaded (audit A20: every waiting order was
	// loaded and locked on every tick).
	fs, err := loadFlowSettings(ctx, tx, tid)
	if err != nil {
		return err
	}
	first := shortestWait(float64(fs.ReplyHours), fs.ReplyAt)
	if fs.AutoCancelHours > 0 {
		first = min(first, shortestWait(float64(fs.AutoCancelHours), fs.AutoCancelAt))
	}
	ids, err := orderIDs(ctx, tx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND delivery_status = 'new'
		AND (CASE WHEN confirmation->>'sentAt' ~ '^[0-9]{4}-' THEN (confirmation->>'sentAt')::timestamptz END) <= $2`, tid, now.Add(-first))
	if err != nil {
		return err
	}
	for _, id := range ids {
		st, err := s.beginStep(ctx, tx, tid, id, Actor{Name: "النظام"})
		if err != nil {
			return err
		}
		// The search found this order new; between then and this lock the merchant may have moved
		// it, and the auto cancel must never cancel a second time.
		if st.order.DeliveryStatus != "new" {
			continue
		}
		c := st.order.Confirmation
		if c == nil {
			continue // the order was reopened (its confirmation starts over) between the search and the lock
		}
		sentAt, err := time.Parse(time.RFC3339, c.SentAt)
		if err != nil {
			continue
		}
		start, queued, err := confirmationDelivered(ctx, tx, tid, id, sentAt)
		if err != nil {
			return err
		}
		if queued {
			continue // the customer has not received it yet, so the reply time has not started
		}
		cs := st.settings
		cancelAt, cancels := cs.cancelEnds(start, st.loc)
		// Only an order the customer never answered is auto-cancelled: call_needed means the
		// customer confirmed and waits for the merchant's call, change_requested and declined
		// mean they answered, and manual/send_failed mean the message may never have gone out.
		waitsMerchant := c.State == "waiting_reply" || c.State == "no_reply"
		switch {
		case cancels && !now.Before(cancelAt) && waitsMerchant:
			reason := fmt.Sprintf("لم يؤكد العميل خلال %s (إلغاء تلقائي)", waitText(cs.AutoCancelHours, cs.AutoCancelAt))
			if err := tryStep(st, func() error { return stepCancel(st, ActionInput{Reason: reason, By: "auto"}) }, func(string) {}); err != nil {
				return err
			}
		case c.State == "waiting_reply" && !now.Before(cs.replyEnds(start, st.loc)):
			st.setConfirmation("no_reply", fmt.Sprintf("لم يرد العميل على رسالة التأكيد التلقائية على واتساب خلال %s.", waitText(cs.ReplyHours, cs.ReplyAt)), nil)
		default:
			continue
		}
		if _, err := s.finishStep(st); err != nil {
			return err
		}
	}
	return nil
}

// autoRemindTransfers sends the automatic WhatsApp reminder once per order, the minutes after the
// transfer started that its payment method set (RemindAfter, kept on the transfer; 2026-12-02), for
// transfers that have not arrived. Only transfers whose reminder time has come are loaded (audit A20).
// The reminder may come after the waiting time ended (owner, 2026-12-04: the merchant sets it freely,
// one or two hours later): then it sends the same link with a new waiting time, as the merchant's
// reminder button does, so the customer never opens an ended page from it.
func (s *Store) autoRemindTransfers(ctx context.Context, tx pgx.Tx, tid uuid.UUID, now time.Time) error {
	ids, err := orderIDs(ctx, tx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND transfer->>'state' IN ('awaiting', 'failed')
		AND COALESCE(transfer->>'remindedAt', '') = ''
		AND COALESCE(transfer->>'remindAfter', '') ~ '^[0-9]{1,9}$' AND (transfer->>'remindAfter')::int > 0
		AND COALESCE(transfer->>'startedAt', '') ~ '^[0-9]{4}-'
		AND (transfer->>'startedAt')::timestamptz + make_interval(mins => (transfer->>'remindAfter')::int) <= $2`, tid, now)
	if err != nil {
		return err
	}
	for _, id := range ids {
		st, err := s.beginStep(ctx, tx, tid, id, Actor{Name: "النظام"})
		if err != nil {
			return err
		}
		missing := MoneySummary(st.order).PrepaidMissing
		if !st.rules.WhatsAppReady || !hasWhatsApp(st.order) || missing <= 0 {
			continue
		}
		if st.order.Transfer == nil {
			continue // the order stopped waiting (switched to cash, confirmed) between the search and the lock
		}
		t := *st.order.Transfer
		if t.State != "awaiting" && t.State != "failed" {
			continue // the customer wrote the number or it matched between the search and the lock
		}
		if !beforeShipping(st.order) {
			continue // a cancelled or already shipped order is never reminded to pay
		}
		// The reminder runs before expireTransfers in the same pass: a deadline already passed counts as
		// ended, so the customer never gets a reminder for a time that is over.
		deadline, _ := time.Parse(time.RFC3339, t.Deadline)
		restarted := t.State == "failed" || (t.Deadline != "" && !deadline.After(now))
		minutes := t.TimeoutMinutes
		if restarted {
			if minutes <= 0 {
				p, err := LoadPrepay(ctx, tx, tid, t.Channel)
				if err != nil {
					return err
				}
				minutes = p.TimeoutMinutes
			}
			minutes = min(minutes, MaxTransferMinutes)
			t.State, t.FailReason = "awaiting", ""
			t.Deadline = now.Add(time.Duration(minutes) * time.Minute).UTC().Format(time.RFC3339)
			st.order.Transfer = &t // the message says the new deadline
		}
		if t.RemindedAt != "" || t.RemindAfter <= 0 {
			continue // the reminder went out or the method never asks for one (re-checked under the lock)
		}
		if err := st.payMessage("transfer_reminder", "payment_reminder"); err != nil {
			return err
		}
		t.RemindedAt = now.UTC().Format(time.RFC3339)
		st.order.Transfer = &t
		if restarted {
			st.note("message", fmt.Sprintf("تذكير تلقائي بالتحويل في طريقه للعميل عبر واتساب (%s)، ومهلة جديدة %d دقيقة", missing.Format(), minutes))
		} else {
			st.note("message", fmt.Sprintf("تذكير تلقائي بالتحويل في طريقه للعميل عبر واتساب (%s)", missing.Format()))
		}
		if _, err := s.finishStep(st); err != nil {
			return err
		}
	}
	return nil
}

// MarkSent writes in the order's log that CoCo Done really sent the confirmation message (owner's
// review F-4: the log says "sent" only on WhatsApp's own answer, never when the message is queued).
func (s *Store) MarkSent(ctx context.Context, tid uuid.UUID, orderID string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		st, err := s.beginStep(ctx, tx, tid, orderID, Actor{Name: "النظام"})
		if err != nil {
			return err
		}
		if st.order.Confirmation == nil || st.order.Confirmation.State != "waiting_reply" {
			return nil
		}
		st.note("message", "أُرسلت رسالة التأكيد عبر واتساب")
		_, err = s.finishStep(st)
		return err
	})
}

// MarkSendFailed records on the order a WhatsApp message that could not be sent, with the reason
// (a template Meta has not approved, a number without WhatsApp, no Meta balance, ...). The message
// the order waits on (the confirmation request, or the pay message of a prepaid order) puts the
// order under «يحتاج إجراء»; any other is a line in the order's log.
func (s *Store) MarkSendFailed(ctx context.Context, tid uuid.UUID, orderID, kind, reason, fix string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		st, err := s.beginStep(ctx, tx, tid, orderID, Actor{Name: "النظام"})
		if err != nil {
			return err
		}
		o, c := st.order, st.order.Confirmation
		switch {
		case kind == "confirmation" && o.DeliveryStatus == "new" && c != nil && c.State == "waiting_reply":
			st.setConfirmation("send_failed", "لم تصل رسالة التأكيد إلى العميل: "+reason+".", func(c *ConfirmationCheck) { c.Fix = fix })
		case kind == "payment_link" && o.DeliveryStatus == "new" && MoneySummary(o).PrepaidMissing > 0 && (c == nil || c.State != "send_failed"):
			st.setConfirmation("send_failed", "لم تصل رسالة الدفع إلى العميل: "+reason+".", func(c *ConfirmationCheck) { c.Channel, c.Fix = "whatsapp", fix })
		case kind == "confirmation" || kind == "payment_link":
			return nil // the order moved on before the result came back
		default:
			st.note("message", "تعذّر إرسال رسالة واتساب للعميل: "+reason)
		}
		_, err = s.finishStep(st)
		return err
	})
}

// hoursText is a number of hours as it is said after "خلال" or "مهلة": "ساعتين", "6 ساعات", "24 ساعة".
func hoursText(n int) string {
	switch {
	case n == 1:
		return "ساعة واحدة"
	case n == 2:
		return "ساعتين"
	case n%100 >= 3 && n%100 <= 10:
		return fmt.Sprintf("%d ساعات", n)
	}
	return fmt.Sprintf("%d ساعة", n)
}
