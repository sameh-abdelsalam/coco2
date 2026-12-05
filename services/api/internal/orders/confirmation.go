package orders

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/customers"
	"koko/services/api/internal/db"
)

// Confirming new orders on WhatsApp, same as confirmation.ts: the message goes out through the
// outbox (sent by koko-worker through Koko Done), the customer's reply moves the order, no reply
// after the reply time needs the merchant, and an optional auto cancel closes unconfirmed orders.

// whatsappReady: the store's number is linked and confirmation by WhatsApp is on.
func whatsappReady(ctx context.Context, tx pgx.Tx, tid uuid.UUID, fs flowSettings) (bool, error) {
	if !fs.WhatsAppEnabled {
		return false, nil
	}
	// One way at a time: an official number chosen for confirmations, once Meta approved its
	// template, or else the quick link (Koko Done).
	var official bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM meta_channels WHERE tenant_id = $1 AND confirmations AND status = 'connected' AND template_status = 'APPROVED')`, tid).Scan(&official); err != nil {
		return false, err
	}
	if official {
		return true, nil
	}
	var state string
	err := tx.QueryRow(ctx, `SELECT state FROM whatsapp_links WHERE tenant_id = $1`, tid).Scan(&state)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return state == "connected", err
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

// confirmationText fills the fixed request message (messages.go); merchants do not edit it (owner 2026-12-06).
func confirmationText(fs flowSettings, o FullOrder) string {
	return renderMessage(defaultRequestTemplate, fs.StoreName, o)
}

// replyAnswer is the message sent after the customer's reply (confirmed, change, cancelled).
func replyAnswer(fs flowSettings, o FullOrder, reply Reply) string {
	switch reply {
	case ReplyConfirm:
		return renderMessage(defaultConfirmedTemplate, fs.StoreName, o)
	case ReplyChange:
		return renderMessage(defaultChangeTemplate, fs.StoreName, o)
	case ReplyCancel:
		return renderMessage(defaultCancelledTemplate, fs.StoreName, o)
	}
	return ""
}

// enqueue writes a WhatsApp message to the outbox, sent by koko-worker after this transaction commits.
func (s *step) enqueue(kind, text string) error { return s.enqueueWithPoll(kind, text, nil) }

// enqueueWithPoll also sends a poll right after the text (the confirmation request's answers).
func (s *step) enqueueWithPoll(kind, text string, poll *Poll) error {
	var pollJSON any
	if poll != nil {
		raw, err := json.Marshal(poll)
		if err != nil {
			return err
		}
		pollJSON = string(raw)
	}
	_, err := s.tx.Exec(s.ctx, `INSERT INTO whatsapp_outbox (tenant_id, order_id, kind, phone, text, poll)
		VALUES ($1, $2::uuid, $3, $4, $5, $6::jsonb)`, s.tid, s.order.ID, kind, IntlPhone(s.order.CustomerPhone), text, pollJSON)
	return err
}

// setConfirmation changes the confirmation state with a log line, like set() in confirmation.ts.
func (s *step) setConfirmation(state, text string, edit func(c *ConfirmationCheck)) {
	c := ConfirmationCheck{Channel: "manual"}
	if s.order.Confirmation != nil {
		c = *s.order.Confirmation
	}
	c.State = state
	if edit != nil {
		edit(&c)
	}
	s.order.Confirmation = &c
	s.note("message", text)
}

// stepSendConfirmation sends (or sends again) the WhatsApp confirmation message.
func stepSendConfirmation(s *step, _ ActionInput) error {
	if !s.rules.WhatsAppReady || !hasWhatsApp(s.order) {
		s.setConfirmation("send_failed", "تعذّر إرسال رسالة التأكيد: واتساب غير مربوط أو الرقم ليس عليه واتساب", func(c *ConfirmationCheck) { c.Channel = "whatsapp" })
		return nil
	}
	if err := s.enqueueWithPoll("confirmation", confirmationText(s.settings, s.order), &ReplyPoll); err != nil {
		return err
	}
	sentAt := s.now.UTC().Format(time.RFC3339)
	s.setConfirmation("waiting_reply", fmt.Sprintf("رسالة التأكيد في طريقها للإرسال عبر واتساب، ومهلة الرد %d ساعة بعد وصولها", s.settings.ReplyHours),
		func(c *ConfirmationCheck) { c.Channel, c.SentAt = "whatsapp", sentAt })
	return nil
}

// Reply is what the customer answered.
type Reply string

// The replies; the message asks for 1, 2 or 3.
const (
	ReplyConfirm Reply = "confirm"
	ReplyChange  Reply = "change"
	ReplyCancel  Reply = "cancel"
)

// ParseReply reads a customer's text: 1/١ confirm, 2/٢ change, 3/٣ cancel. Any other
// text is not a reply (it stays a normal chat message for the merchant).
func ParseReply(text string) (Reply, bool) {
	t := strings.ToLower(strings.TrimSpace(text))
	switch t {
	case "1", "١":
		return ReplyConfirm, true
	case "2", "٢":
		return ReplyChange, true
	case "3", "٣":
		return ReplyCancel, true
	}
	return "", false
}

// CustomerReply applies a WhatsApp reply to the customer's newest new order that waits for one.
// It returns false when no order waits for this customer's reply.
func (s *Store) CustomerReply(ctx context.Context, tid uuid.UUID, phone string, reply Reply, note string) (bool, error) {
	applied := false
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var id string
		err := tx.QueryRow(ctx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND delivery_status = 'new'
			AND confirmation->>'channel' = 'whatsapp' AND confirmation->>'state' IN ('waiting_reply', 'no_reply')
			AND customer_phone_digits = $2 ORDER BY created_at DESC LIMIT 1`,
			tid, LocalPhone(phone)).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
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
		if st.order.DeliveryStatus != "new" || c == nil || (c.State != "waiting_reply" && c.State != "no_reply") {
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

func applyReply(s *step, reply Reply, note string) error {
	o := s.order
	switch reply {
	case ReplyConfirm:
		if s.settings.CallAbove != nil && o.Total >= *s.settings.CallAbove {
			s.setConfirmation("call_needed", fmt.Sprintf("أكد العميل عبر واتساب، والطلب %s يحتاج اتصالًا هاتفيًا أيضًا", o.Total.Format()), nil)
			return nil
		}
		if needsCall(o.CustomerTier) {
			s.setConfirmation("call_needed", "أكد العميل عبر واتساب، وتقييمه «"+customers.TierLabels[o.CustomerTier]+"» يحتاج اتصالًا هاتفيًا أيضًا", nil)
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
				s.setConfirmation("manual", "أكد العميل عبر واتساب، لكن "+why, nil)
			})
		if err != nil || !answered {
			return err
		}
		return s.enqueue("reply", replyAnswer(s.settings, s.order, ReplyConfirm))
	case ReplyChange:
		text := "طلب العميل تعديلًا عبر واتساب"
		if note != "" {
			text += ": " + note
		}
		s.setConfirmation("change_requested", text, func(c *ConfirmationCheck) { c.CustomerNote = note })
		return s.enqueue("reply", replyAnswer(s.settings, s.order, ReplyChange))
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
				s.setConfirmation("declined", "طلب العميل إلغاء الطلب عبر واتساب، لكن "+why, nil)
			})
		if err != nil || !answered {
			return err
		}
		return s.enqueue("reply", replyAnswer(s.settings, s.order, ReplyCancel))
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
// sent; once handed to Koko Done it counts from then (or from when it was sent). A failed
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
	hours := fs.ReplyHours
	if fs.AutoCancelHours > 0 && fs.AutoCancelHours < hours {
		hours = fs.AutoCancelHours
	}
	ids, err := orderIDs(ctx, tx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND delivery_status = 'new'
		AND (CASE WHEN confirmation->>'sentAt' ~ '^[0-9]{4}-' THEN (confirmation->>'sentAt')::timestamptz END) <= $2`, tid, now.Add(-time.Duration(hours)*time.Hour))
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
		hours := now.Sub(start).Hours()
		cs := st.settings
		waitsMerchant := ConfirmationNeedsMerchant[c.State] || c.State == "waiting_reply"
		switch {
		case cs.AutoCancelHours > 0 && hours >= float64(cs.AutoCancelHours) && waitsMerchant:
			reason := fmt.Sprintf("لم يؤكد العميل خلال %d ساعة (إلغاء تلقائي)", cs.AutoCancelHours)
			if err := tryStep(st, func() error { return stepCancel(st, ActionInput{Reason: reason, By: "auto"}) }, func(string) {}); err != nil {
				return err
			}
		case c.State == "waiting_reply" && hours >= float64(cs.ReplyHours):
			st.setConfirmation("no_reply", fmt.Sprintf("فشل التأكيد: لم يرد العميل خلال %d ساعة", cs.ReplyHours), nil)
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
		AND COALESCE(transfer->>'remindedAt', '') = '' AND COALESCE((transfer->>'remindAfter')::int, 0) > 0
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
		if st.order.DeliveryStatus == "cancelled_before_ship" {
			continue // a cancelled order is never reminded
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
		link, err := payLink(ctx, tx, tid, st.order.ID)
		if err != nil {
			return err
		}
		if err := st.enqueue("transfer_reminder", transferReminderText(st.order, missing.Format(), link)); err != nil {
			return err
		}
		t.RemindedAt = now.UTC().Format(time.RFC3339)
		st.order.Transfer = &t
		if restarted {
			st.note("message", fmt.Sprintf("أُرسل تذكير تلقائي بالتحويل للعميل عبر واتساب (%s)، ومهلة جديدة %d دقيقة", missing.Format(), minutes))
		} else {
			st.note("message", fmt.Sprintf("أُرسل تذكير تلقائي بالتحويل للعميل عبر واتساب (%s)", missing.Format()))
		}
		if _, err := s.finishStep(st); err != nil {
			return err
		}
	}
	return nil
}

func transferReminderText(o FullOrder, missing, link string) string {
	var b strings.Builder
	fmt.Fprintf(&b, "تذكير بطلبك رقم *%s*\n", o.OrderNumber)
	fmt.Fprintf(&b, "لم يصل تحويل *%s* بعد.\n", missing)
	if d := deadlineText(o); d != "" {
		fmt.Fprintf(&b, "*آخر موعد للتحويل:* %s\n", d)
	}
	if link != "" {
		fmt.Fprintf(&b, "\nلإتمام الدفع افتح الرابط:\n%s", shortLink(link))
	} else {
		b.WriteString("\nبعد التحويل أرسل رقم العملية ليتأكد الطلب.")
	}
	return b.String()
}

// MarkSent writes in the order's log that Koko Done really sent the confirmation message (owner's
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

// MarkSendFailed records that Koko Done could not deliver the confirmation message.
func (s *Store) MarkSendFailed(ctx context.Context, tid uuid.UUID, orderID, reason string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		st, err := s.beginStep(ctx, tx, tid, orderID, Actor{Name: "النظام"})
		if err != nil {
			return err
		}
		if st.order.DeliveryStatus != "new" || st.order.Confirmation == nil || st.order.Confirmation.State != "waiting_reply" {
			return nil
		}
		st.setConfirmation("send_failed", "تعذّر إرسال رسالة التأكيد عبر واتساب: "+reason, nil)
		_, err = s.finishStep(st)
		return err
	})
}
