package orders

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
	"github.com/jackc/pgx/v5/pgxpool"
)

// linkWhatsApp marks the store's number linked and sets the confirmation settings (JSON as the dashboard saves it).
func linkWhatsApp(t *testing.T, s *Store, tid uuid.UUID, confirmation string) {
	t.Helper()
	ctx := context.Background()
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO whatsapp_links (tenant_id, state, connected_since) VALUES ($1, 'connected', NOW())
			ON CONFLICT (tenant_id) DO UPDATE SET state = 'connected'`, tid); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE store_settings SET confirmation = $2::jsonb WHERE tenant_id = $1`, tid, confirmation)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}

func outboxCount(t *testing.T, s *Store, tid uuid.UUID, kind string) int {
	t.Helper()
	var n int
	ctx := context.Background()
	_ = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT COUNT(*) FROM whatsapp_outbox WHERE tenant_id = $1 AND kind = $2`, tid, kind).Scan(&n)
	})
	return n
}

func TestWhatsAppConfirmationReplies(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 0, "callAbove": 1000}`)
	ctx := context.Background()

	o := newCodOrder(t, s, tid, "حقيبة", 1)
	if o.Confirmation.State != "waiting_reply" || o.Confirmation.Channel != "whatsapp" || outboxCount(t, s, tid, "confirmation") != 1 {
		t.Fatalf("auto send: %+v outbox %d", o.Confirmation, outboxCount(t, s, tid, "confirmation"))
	}
	if ok, err := s.CustomerReply(ctx, tid, "201012345678", ReplyConfirm, ""); err != nil || !ok {
		t.Fatalf("reply 1: %v %v", ok, err)
	}
	got, _ := s.Get(ctx, tid, o.ID)
	if got.StatusView != "confirmed_auto" || !got.StockHeld {
		t.Fatalf("after reply 1: %s held %v", got.StatusView, got.StockHeld)
	}

	b := newCodOrder(t, s, tid, "حقيبة", 1)
	if _, err := s.CustomerReply(ctx, tid, "201012345678", ReplyCancel, ""); err != nil {
		t.Fatal(err)
	}
	got, _ = s.Get(ctx, tid, b.ID)
	if got.StatusView != "cancelled_auto" {
		t.Fatalf("after reply 3: %s", got.StatusView)
	}

	// Each reply got its answer (confirmed, cancelled), and each request is the confirmation template
	// with the order's values written for the sender.
	if n := outboxCount(t, s, tid, "reply"); n != 2 {
		t.Fatalf("reply answers queued: %d, want 2", n)
	}
	var withData int
	_ = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT COUNT(*) FROM whatsapp_outbox WHERE tenant_id = $1 AND kind = 'confirmation'
			AND data->>'key' = 'order_confirm' AND data->'values'->>'items' = 'حقيبة × 1'`, tid).Scan(&withData)
	})
	if withData != 2 {
		t.Fatalf("requests with template data: %d, want 2", withData)
	}
	// No order waits for this customer any more.
	if ok, _ := s.CustomerReply(ctx, tid, "201012345678", ReplyConfirm, ""); ok {
		t.Fatal("a reply with no waiting order must do nothing")
	}
}

// A reply that arrives while the merchant confirms by hand must not confirm a second time: the
// order is re-checked under its lock, so the stock is never held twice.
func TestLateReplyAfterManualConfirmDoesNothing(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 0, "callAbove": 1000}`)
	ctx := context.Background()
	o := newCodOrder(t, s, tid, "حقيبة", 1) // waiting_reply

	// Hold the order's row: the reply finds the waiting order and blocks on the lock, then the
	// merchant confirms by hand and lets it in.
	replied := make(chan struct{})
	err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM orders WHERE tenant_id = $1 AND id = coco_uuid($2) FOR UPDATE`, tid, o.ID); err != nil {
			return err
		}
		go func() {
			defer close(replied)
			ok, err := s.CustomerReply(ctx, tid, "201012345678", ReplyConfirm, "")
			if err != nil {
				t.Errorf("late reply: %v", err)
			}
			if ok {
				t.Error("a reply after the order stopped waiting must do nothing")
			}
		}()
		time.Sleep(100 * time.Millisecond) // let the reply reach the lock
		_, err := tx.Exec(ctx, `UPDATE orders SET delivery_status = 'confirmed', confirmed_by = 'manual',
			confirmation = jsonb_set(confirmation, '{state}', '"confirmed"') WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, o.ID)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	<-replied
	got, _ := s.Get(ctx, tid, o.ID)
	if got.DeliveryStatus != "confirmed" || stockOf(t, s, tid, "حقيبة") != 10 {
		t.Fatalf("the late reply must not confirm twice: %s stock %d", got.DeliveryStatus, stockOf(t, s, tid, "حقيبة"))
	}
}

func TestBigOrderNeedsCallAndNoReplyTimer(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "ساعة", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 0, "callAbove": 200}`)
	ctx := context.Background()

	o := newCodOrder(t, s, tid, "ساعة", 1) // total 250 >= call amount 200
	if _, err := s.CustomerReply(ctx, tid, "01012345678", ReplyConfirm, ""); err != nil {
		t.Fatal(err)
	}
	got, _ := s.Get(ctx, tid, o.ID)
	if got.Confirmation.State != "call_needed" || got.DeliveryStatus != "new" || got.StatusView != "action_needed" ||
		got.ActionNeed == nil || got.ActionNeed.HintLink == nil || !strings.Contains(got.NeedsActionReason, "تحتاج مكالمة") {
		t.Fatalf("big order: %s %s %s %+v", got.Confirmation.State, got.DeliveryStatus, got.StatusView, got.ActionNeed)
	}

	p := newCodOrder(t, s, tid, "ساعة", 1)
	markOutboxSent(t, pool, tid) // the reply time starts once the message reached WhatsApp
	s.now = func() time.Time { return time.Now().Add(7 * time.Hour) }
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	got, _ = s.Get(ctx, tid, p.ID)
	if got.StatusView != "action_needed" || !strings.HasPrefix(got.NeedsActionReason, "لم يرد العميل على رسالة التأكيد") {
		t.Fatalf("after reply time: %s %q", got.StatusView, got.NeedsActionReason)
	}
}

func TestAutoCancelUnconfirmed(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "قلم", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 24}`)
	o := newCodOrder(t, s, tid, "قلم", 1)
	// Still in the queue: the reply time has not started, so nothing is cancelled.
	s.now = func() time.Time { return time.Now().Add(25 * time.Hour) }
	if err := s.Sweep(context.Background()); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Get(context.Background(), tid, o.ID); got.StatusView == "cancelled_auto" {
		t.Fatal("cancelled while the message waited in the queue")
	}
	markOutboxSent(t, pool, tid)
	if err := s.Sweep(context.Background()); err != nil {
		t.Fatal(err)
	}
	got, _ := s.Get(context.Background(), tid, o.ID)
	if got.StatusView != "cancelled_auto" {
		t.Fatalf("auto cancel: %s", got.StatusView)
	}
}

// «بعد يوم، الساعة 4 PM»: told and cancelled at the chosen hour, not at the hour the request arrived.
func TestWaitsEndAtTheChosenHour(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	addProduct(t, s, tid, "قلم", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 24, "replyAt": 16, "autoCancelHours": 48, "autoCancelAt": 16}`)
	o := newCodOrder(t, s, tid, "قلم", 1)
	markOutboxSent(t, pool, tid)
	first := waitEnds(time.Now(), 24, new(16), s.loc)
	second := waitEnds(time.Now(), 48, new(16), s.loc)
	for _, c := range []struct {
		at   time.Time
		want string
	}{{first.Add(-time.Minute), "awaiting_confirmation"}, {first.Add(time.Minute), "action_needed"}, {second.Add(-time.Minute), "action_needed"}, {second.Add(time.Minute), "cancelled_auto"}} {
		s.now = func() time.Time { return c.at }
		if err := s.Sweep(ctx); err != nil {
			t.Fatal(err)
		}
		if got, _ := s.Get(ctx, tid, o.ID); got.StatusView != c.want {
			t.Fatalf("at %s: %s, want %s", c.at.In(s.loc), got.StatusView, c.want)
		}
	}
}

// Both reminders are due when the quiet hours end: one goes, and the second its own wait after it.
func TestSecondReminderWaitsAfterTheFirst(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	addProduct(t, s, tid, "قلم", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 48}`)
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE store_settings SET wa_messages = '{"confirmReminder":{"count":2,"afterHours":2,"showDeadline":true},"quiet":{"enabled":false,"from":23,"to":9}}' WHERE tenant_id = $1`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	newCodOrder(t, s, tid, "قلم", 1)
	markOutboxSent(t, pool, tid)
	late := time.Now().Add(10 * time.Hour)
	for _, c := range []struct {
		at   time.Time
		want int
	}{{late, 1}, {late.Add(time.Minute), 1}, {late.Add(119 * time.Minute), 1}, {late.Add(121 * time.Minute), 2}, {late.Add(9 * time.Hour), 2}} {
		s.now = func() time.Time { return c.at }
		if err := s.Sweep(ctx); err != nil {
			t.Fatal(err)
		}
		if n := outboxCount(t, s, tid, "confirm_reminder"); n != c.want {
			t.Fatalf("%s after: %d reminders, want %d", c.at.Sub(late), n, c.want)
		}
	}
}

// A cancelled order that is reopened starts its confirmation over: the message goes out again, it
// shows "قيد التأكيد", the old send time no longer cancels it, and the customer's answer works.
func TestReopenStartsConfirmationAgain(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "قلم", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 24}`)
	ctx := context.Background()
	o := newCodOrder(t, s, tid, "قلم", 1)
	if o.StatusView != "awaiting_confirmation" || o.DeliveryStatusLabel != "قيد التأكيد" {
		t.Fatalf("after send: %s %q", o.StatusView, o.DeliveryStatusLabel)
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "cancel", ActionInput{Reason: "تجربة"}, Actor{Name: "sam"}); err != nil {
		t.Fatal(err)
	}
	later := time.Now().Add(25 * time.Hour)
	s.now = func() time.Time { return later }
	re, err := s.RunAction(ctx, tid, o.ID, "reopen", ActionInput{Reason: "العميل طلبه مرة أخرى"}, Actor{Name: "sam"})
	if err != nil {
		t.Fatal(err)
	}
	if re.StatusView != "awaiting_confirmation" || re.Confirmation.State != "waiting_reply" || outboxCount(t, s, tid, "confirmation") != 2 {
		t.Fatalf("after reopen: %s %+v outbox %d", re.StatusView, re.Confirmation, outboxCount(t, s, tid, "confirmation"))
	}
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Get(ctx, tid, o.ID); got.DeliveryStatus != "new" {
		t.Fatalf("reopened order cancelled again by the old send time: %s", got.StatusView)
	}
	if ok, err := s.CustomerReply(ctx, tid, "201012345678", ReplyConfirm, ""); err != nil || !ok {
		t.Fatalf("vote after reopen: %v %v", ok, err)
	}
	if got, _ := s.Get(ctx, tid, o.ID); got.StatusView != "confirmed_auto" {
		t.Fatalf("after the vote: %s", got.StatusView)
	}
}

func TestNotLinkedWaitsForMerchant(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "قلم", 10)
	o := newCodOrder(t, s, tid, "قلم", 1)
	if o.Confirmation.State != "manual" || outboxCount(t, s, tid, "confirmation") != 0 || hasAction(o.Actions, "send_confirmation") {
		t.Fatalf("without WhatsApp: %+v", o.Confirmation)
	}
}

func TestParseReply(t *testing.T) {
	cases := map[string]Reply{"1": ReplyConfirm, " ١ ": ReplyConfirm, "٣": ReplyCancel}
	for in, want := range cases {
		if got, ok := ParseReply(in); !ok || got != want {
			t.Errorf("%q: got %q %v", in, got, ok)
		}
	}
	if _, ok := ParseReply("2"); ok {
		t.Error("2 (change) is no longer a reply")
	}
	if _, ok := ParseReply("شكرًا"); ok {
		t.Error("ordinary text is not a reply")
	}
}

// markOutboxSent marks the queued WhatsApp messages of a store as sent when they were queued.
func markOutboxSent(t *testing.T, pool *pgxpool.Pool, tid uuid.UUID) {
	t.Helper()
	err := db.WithTenantTx(context.Background(), pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), "UPDATE whatsapp_outbox SET status = 'sent', done_at = created_at WHERE tenant_id = $1 AND status = 'queued'", tid)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}

// On the official number the order waits for the customer's reply only once Meta approved the
// confirmation template; before that (pending or never sent) it stays with the merchant.
func TestOfficialNumberNeedsApprovedTemplate(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	ctx := context.Background()
	for _, status := range []string{"", "PENDING", "APPROVED"} {
		tid := newTenant(t, pool)
		addProduct(t, s, tid, "قلم", 10)
		if _, err := pool.Exec(ctx, `INSERT INTO meta_channel_routes (external_id, tenant_id) VALUES ($1, $2)`, "PH-"+tid.String()[:8], tid); err != nil {
			t.Fatal(err)
		}
		err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `INSERT INTO meta_channels (tenant_id, kind, external_id, sealed_token, confirmations, waba_id, status)
				VALUES ($1, 'whatsapp', $2, '\x00', true, 'WABA', 'connected')`, tid, "PH-"+tid.String()[:8]); err != nil {
				return err
			}
			if status != "" {
				if _, err := tx.Exec(ctx, `INSERT INTO wa_templates (tenant_id, waba_id, name, status) VALUES ($1, 'WABA', 'coco_order_confirm', $2)`, tid, status); err != nil {
					return err
				}
			}
			_, err := tx.Exec(ctx, `UPDATE store_settings SET confirmation = $2::jsonb WHERE tenant_id = $1`, tid,
				`{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 0, "callAbove": 1000}`)
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
		o := newCodOrder(t, s, tid, "قلم", 1)
		sent := outboxCount(t, s, tid, "confirmation")
		if status == "APPROVED" {
			if o.Confirmation.State != "waiting_reply" || sent != 1 {
				t.Fatalf("approved: %+v sent %d", o.Confirmation, sent)
			}
			continue
		}
		if o.Confirmation.State != "manual" || sent != 0 || hasAction(o.Actions, "send_confirmation") {
			t.Fatalf("template %q: %+v sent %d", status, o.Confirmation, sent)
		}
	}
}

// An order the customer confirmed on WhatsApp and that waits for the merchant's call is never
// auto-cancelled: the auto cancel is only for an order nobody answered.
func TestAutoCancelNeverCancelsAConfirmedReply(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "ساعة", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 1, "callAbove": 200}`)
	ctx := context.Background()
	o := newCodOrder(t, s, tid, "ساعة", 1) // total 250 >= call amount 200
	if _, err := s.CustomerReply(ctx, tid, "01012345678", ReplyConfirm, ""); err != nil {
		t.Fatal(err)
	}
	markOutboxSent(t, pool, tid)
	s.now = func() time.Time { return time.Now().Add(2 * time.Hour) }
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	got, _ := s.Get(ctx, tid, o.ID)
	if got.DeliveryStatus != "new" || got.Confirmation.State != "call_needed" {
		t.Fatalf("a confirmed reply was auto-cancelled: %s %+v", got.StatusView, got.Confirmation)
	}
}

// A customer who answers "confirm" after the merchant asked for a deposit does not waive it:
// the order stays new, unheld, until the money arrives.
func TestReplyConfirmDoesNotWaiveDeposit(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "قميص", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6}`)
	ctx := context.Background()
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO integrations (id, tenant_id, kind, name, installed, enabled, settings) VALUES
			('coco_pay', $1, 'payment', 'فودافون كاش', true, true, '{"accounts":["01023160657"]}')`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	o := newCodOrder(t, s, tid, "قميص", 1)
	if _, err := s.RunAction(ctx, tid, o.ID, "request_prepay",
		ActionInput{Amount: 50, Channel: "coco_pay"}, Actor{Name: "المالك", Member: true}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.CustomerReply(ctx, tid, "01012345678", ReplyConfirm, "أكدوا بسرعة"); err != nil {
		t.Fatal(err)
	}
	got, _ := s.Get(ctx, tid, o.ID)
	if got.DeliveryStatus != "new" || got.StockHeld {
		t.Fatalf("confirmed without the deposit: %s held %v", got.DeliveryStatus, got.StockHeld)
	}
	if got.Confirmation.CustomerNote != "أكدوا بسرعة" {
		t.Fatalf("the customer's note was lost: %+v", got.Confirmation)
	}
}
