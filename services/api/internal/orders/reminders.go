package orders

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// remindConfirmations sends the merchant's confirm reminders (wa_messages.confirmReminder): up to
// Count of them, AfterHours apart, counted from when the request reached the customer, while the
// order still waits for the reply. None goes in the quiet hours; a due one goes when they end.
func (s *Store) remindConfirmations(ctx context.Context, tx pgx.Tx, tid uuid.UUID, now time.Time) error {
	fs, err := loadFlowSettings(ctx, tx, tid)
	if err != nil {
		return err
	}
	r := fs.WA.ConfirmReminder
	if r.Count <= 0 || r.AfterHours <= 0 || fs.WA.QuietOrDefault().Quiet(now.In(s.loc).Hour()) {
		return nil
	}
	ids, err := orderIDs(ctx, tx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND delivery_status = 'new'
		AND confirmation->>'state' = 'waiting_reply' AND confirmation->>'channel' = 'whatsapp'
		AND COALESCE((confirmation->>'reminders')::int, 0) < $2
		AND (CASE WHEN confirmation->>'sentAt' ~ '^[0-9]{4}-' THEN (confirmation->>'sentAt')::timestamptz END) <= $3`,
		tid, min(r.Count, 2), now.Add(-shortestWait(r.AfterHours, r.At)))
	if err != nil {
		return err
	}
	for _, id := range ids {
		st, err := s.beginStep(ctx, tx, tid, id, Actor{Name: "النظام"})
		if err != nil {
			return err
		}
		c := st.order.Confirmation
		if st.order.DeliveryStatus != "new" || c == nil || c.State != "waiting_reply" {
			continue // answered or moved between the search and the lock
		}
		if !st.rules.WhatsAppReady || !hasWhatsApp(st.order) {
			continue // no number to send from now: nothing is counted or logged as sent
		}
		sentAt, err := time.Parse(time.RFC3339, c.SentAt)
		if err != nil {
			continue
		}
		start, queued, err := confirmationDelivered(ctx, tx, tid, id, sentAt)
		if err != nil {
			return err
		}
		// The second counts from the first as it really went: after the quiet hours both would be due.
		from := start
		if at, err := time.Parse(time.RFC3339, c.RemindedAt); err == nil {
			from = at
		}
		if queued || now.Before(waitEnds(from, r.AfterHours, r.At, st.loc)) {
			continue
		}
		deadline := st.settings.replyEnds(start, st.loc)
		if at, ok := st.settings.cancelEnds(start, st.loc); ok && at.Before(deadline) {
			deadline = at
		}
		values := map[string]string{"deadline": waTime(deadline, st.loc)}
		key := "confirm_reminder"
		if key, err = st.withCoupon(key, r.DiscountID, values); err != nil {
			return err
		}
		if !r.ShowDeadline {
			key += "_short"
		}
		if err := st.waQueue("confirm_reminder", key, values, "", ""); err != nil {
			return err
		}
		n := c.Reminders + 1
		st.setConfirmation("waiting_reply", fmt.Sprintf("تذكير %d بالتأكيد في طريقه للعميل عبر واتساب", n), func(c *ConfirmationCheck) {
			c.Reminders, c.RemindedAt = n, now.UTC().Format(time.RFC3339)
		})
		if _, err := s.finishStep(st); err != nil {
			return err
		}
	}
	return nil
}
