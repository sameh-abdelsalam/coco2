package orders

import (
	"context"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

func noticeCount(t *testing.T, s *Store, tid uuid.UUID, kind string) int {
	t.Helper()
	var n int
	_ = db.WithTenantTx(context.Background(), s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT COUNT(*) FROM notifications WHERE tenant_id = $1 AND kind = $2`, tid, kind).Scan(&n)
	})
	return n
}

// The customer's WhatsApp confirmation makes one bell notification; a team member's cancel makes none.
func TestOrderNoticesOnlyWithoutMember(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 0, "callAbove": 1000}`)
	ctx := context.Background()

	o := newCodOrder(t, s, tid, "حقيبة", 1)
	if ok, err := s.CustomerReply(ctx, tid, "201012345678", ReplyConfirm, ""); err != nil || !ok {
		t.Fatalf("reply: %v %v", ok, err)
	}
	if n := noticeCount(t, s, tid, "order_confirmed"); n != 1 {
		t.Fatalf("confirmed notices: %d, want 1", n)
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "cancel", ActionInput{Reason: "تجربة"}, Actor{Name: "sam", Member: true}); err != nil {
		t.Fatal(err)
	}
	if n := noticeCount(t, s, tid, "order_cancelled"); n != 0 {
		t.Fatalf("a member's cancel made %d notices", n)
	}
	newCodOrder(t, s, tid, "حقيبة", 1)
	if ok, err := s.CustomerReply(ctx, tid, "201012345678", ReplyCancel, ""); err != nil || !ok {
		t.Fatalf("cancel reply: %v %v", ok, err)
	}
	var body string
	if err := pool.QueryRow(ctx, `SELECT body FROM notifications WHERE tenant_id = $1 AND kind = 'order_cancelled'`, tid).Scan(&body); err != nil || !strings.Contains(body, "طلب العميل الإلغاء عبر واتساب") {
		t.Fatalf("cancel notice %q (%v)", body, err)
	}
}

// Every change that happens without a member rings its own kind once; the same status again rings nothing.
func TestOrderNoticeOfEveryKind(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ring := func(before, after FullOrder) {
		t.Helper()
		if err := db.WithTenantTx(context.Background(), pool, tid, func(tx pgx.Tx) error {
			return orderNotices(context.Background(), tx, tid, Actor{Name: "الشحن"}, false, before, after, "سبب التغيير")
		}); err != nil {
			t.Fatal(err)
		}
	}
	for view, kind := range map[string]string{"cancelled_auto": "order_cancelled", "delivered": "order_delivered",
		"delivery_refused": "order_returned", "lost": "order_failed"} {
		after := FullOrder{ID: "o1", OrderNumber: "OR-1", CustomerName: "منى", StatusView: view}
		ring(FullOrder{StatusView: "shipped"}, after)
		ring(after, after)
		if n := noticeCount(t, s, tid, kind); n != 1 {
			t.Errorf("%s: %d notices of %s, want 1", view, n, kind)
		}
	}
	// The notice says why it happened.
	var body string
	if err := pool.QueryRow(context.Background(), `SELECT body FROM notifications WHERE tenant_id = $1 AND kind = 'order_returned'`, tid).Scan(&body); err != nil || body != "منى: سبب التغيير" {
		t.Errorf("notice text %q (%v)", body, err)
	}
	paid := FullOrder{ID: "o1", OrderNumber: "OR-1", StatusView: "delivered", PaymentStatus: "paid"}
	ring(FullOrder{StatusView: "delivered", PaymentStatus: "unpaid"}, paid)
	ring(paid, paid)
	if n := noticeCount(t, s, tid, "order_paid"); n != 1 {
		t.Errorf("%d paid notices, want 1", n)
	}
}

// A transfer that ran out is told once: not while its automatic reminder is still coming.
func TestReminderComing(t *testing.T) {
	order := func(change func(*TransferCheck)) FullOrder {
		c := TransferCheck{State: "failed", RemindAfter: 30}
		change(&c)
		return FullOrder{StatusView: "action_needed", DeliveryStatus: "new", Transfer: &c}
	}
	ready := RuleContext{WhatsAppReady: true}
	if !reminderComing(order(func(*TransferCheck) {}), ready) {
		t.Error("told before the reminder")
	}
	if reminderComing(order(func(*TransferCheck) {}), RuleContext{}) {
		t.Error("no WhatsApp, no reminder: must be told")
	}
	if reminderComing(order(func(c *TransferCheck) { c.RemindedAt = "2026-12-25T12:55:48Z" }), ready) {
		t.Error("must be told after the reminder")
	}
	if reminderComing(order(func(c *TransferCheck) { c.RemindAfter = 0 }), ready) {
		t.Error("a method without a reminder must be told")
	}
	if reminderComing(FullOrder{StatusView: "action_needed", DeliveryStatus: "new"}, ready) {
		t.Error("another problem must be told")
	}
}
