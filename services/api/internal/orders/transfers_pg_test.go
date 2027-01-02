package orders

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

func newWalletOrder(t *testing.T, s *Store, tid uuid.UUID, total int64) OrderView {
	t.Helper()
	req := CreateRequest{
		CustomerName: "دينا", CustomerPhone: "01098765432", CustomerGovernorate: "القاهرة", CustomerAddress: "مدينة نصر",
		Items: []OrderItem{{Name: "حذاء", Quantity: 1, UnitPrice: 0}}, Carrier: "bosta", PaymentPlan: "wallet",
	}
	req.Items[0].UnitPrice = moneyOf(total)
	req.Total = moneyOf(total)
	req.Transfer = &TransferInput{Channel: "coco_pay"}
	v, err := s.Create(context.Background(), tid, req, "المالك")
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func TestTransferFailsAfterWaitingTime(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	o := newWalletOrder(t, s, tid, 50000)

	s.now = func() time.Time { return time.Now().Add(31 * time.Minute) } // default waiting time is 30 minutes
	if err := s.Sweep(context.Background()); err != nil {
		t.Fatal(err)
	}
	got, _ := s.Get(context.Background(), tid, o.ID)
	if got.StatusView != "action_needed" || got.PaymentStatus != "payment_issue" || got.NeedsActionReason != "انتهت مهلة التحويل ولم يصل المبلغ." {
		t.Fatalf("after waiting time: %s %s %q", got.StatusView, got.PaymentStatus, got.NeedsActionReason)
	}
	if r := got.Transfer.FailReason; !strings.HasPrefix(r, "لم يصل التحويل (") || !strings.Contains(r, ") قبل الموعد ") {
		t.Fatalf("fail reason: %q", got.Transfer.FailReason)
	}
	// Remind gives a new waiting time and the order waits again.
	got = run(t, s, tid, o.ID, "remind_transfer", ActionInput{})
	if got.Transfer.State != "awaiting" || got.PaymentStatus != "awaiting_transfer" {
		t.Fatalf("after remind: %s %s", got.Transfer.State, got.PaymentStatus)
	}
}

// A reminder set after the waiting time (owner, 2026-12-04: the merchant sets it freely) still goes
// out once, with the same link and a new waiting time, so the customer never opens an ended page.
func TestLateAutoReminderStartsNewWaitingTime(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 0, "callAbove": 100000}`)
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO integrations (id, tenant_id, kind, name, installed, enabled, settings) VALUES
			('coco_pay', $1, 'payment', 'انستا باي', true, true, '{"accounts":["01023160657"],"prepay":{"full":{"on":true},"timeoutMinutes":10,"reminderAuto":true,"reminderMinutes":60}}')`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	o := newWalletOrder(t, s, tid, 50000)
	start := time.Now()
	sweepAt := func(after time.Duration) OrderView {
		s.now = func() time.Time { return start.Add(after) }
		if err := s.Sweep(ctx); err != nil {
			t.Fatal(err)
		}
		v, err := s.Get(ctx, tid, o.ID)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}

	if v := sweepAt(11 * time.Minute); v.Transfer.State != "failed" || outboxCount(t, s, tid, "transfer_reminder") != 0 {
		t.Fatalf("after the waiting time: %s, reminders %d", v.Transfer.State, outboxCount(t, s, tid, "transfer_reminder"))
	}
	v := sweepAt(61 * time.Minute)
	deadline, _ := time.Parse(time.RFC3339, v.Transfer.Deadline)
	if v.Transfer.State != "awaiting" || v.Transfer.FailReason != "" || v.PaymentStatus != "awaiting_transfer" || outboxCount(t, s, tid, "transfer_reminder") != 1 {
		t.Fatalf("late reminder: %+v status %s reminders %d", v.Transfer, v.PaymentStatus, outboxCount(t, s, tid, "transfer_reminder"))
	}
	if want := start.Add(71 * time.Minute); deadline.Sub(want).Abs() > time.Minute {
		t.Fatalf("new deadline %s, want about %s", deadline, want)
	}
	// Once only: the next pass after the new deadline fails it and sends nothing more.
	if v := sweepAt(72 * time.Minute); v.Transfer.State != "failed" || outboxCount(t, s, tid, "transfer_reminder") != 1 {
		t.Fatalf("second pass: %s, reminders %d", v.Transfer.State, outboxCount(t, s, tid, "transfer_reminder"))
	}
}

// A reminder due exactly when the waiting time ends must not tell of an ended time: the pass reminds
// before it expires, so it restarts the waiting time instead of being failed right after it.
func TestReminderAtDeadlineRestartsInSamePass(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6, "autoCancelHours": 0, "callAbove": 100000}`)
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO integrations (id, tenant_id, kind, name, installed, enabled, settings) VALUES
			('coco_pay', $1, 'payment', 'انستا باي', true, true, '{"accounts":["01023160657"],"prepay":{"full":{"on":true},"timeoutMinutes":10,"reminderAuto":true,"reminderMinutes":10}}')`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	o := newWalletOrder(t, s, tid, 50000)
	s.now = func() time.Time { return time.Now().Add(11 * time.Minute) }
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	v, _ := s.Get(ctx, tid, o.ID)
	if v.Transfer.State != "awaiting" || outboxCount(t, s, tid, "transfer_reminder") != 1 {
		t.Fatalf("reminder at the deadline: %s, reminders %d", v.Transfer.State, outboxCount(t, s, tid, "transfer_reminder"))
	}
}

func arrive(t *testing.T, s *Store, tid uuid.UUID, orderID, id, last4 string, amount int64) OrderView {
	t.Helper()
	ctx := context.Background()
	if err := s.TransferArrived(ctx, tid, orderID, ArrivedTransfer{ID: id, Last4: last4, Amount: moneyOf(amount)}); err != nil {
		t.Fatal(err)
	}
	v, err := s.Get(ctx, tid, orderID)
	if err != nil {
		t.Fatal(err)
	}
	return v
}

// The transfer CoCo Pay matched pays the order once, however many times it is told, and being paid in
// full confirms it (owner 2026-12-08). Before it, digits with no message only wait, and after the
// waiting time the money is still taken.
func TestArrivedTransferPaysItsOrderOnce(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	o := newWalletOrder(t, s, tid, 38000)

	if err := s.TransferUnclear(ctx, tid, o.ID, "4821"); err != nil {
		t.Fatal(err)
	}
	v, _ := s.Get(ctx, tid, o.ID)
	if v.Transfer.State != "checking" || v.Transfer.Reference != "4821" || v.PaymentStatus != "awaiting_confirmation" {
		t.Fatalf("digits without a message: %+v %s", v.Transfer, v.PaymentStatus)
	}
	s.now = func() time.Time { return time.Now().Add(31 * time.Minute) }
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if v, _ = s.Get(ctx, tid, o.ID); v.Transfer.State != "failed" || !strings.HasPrefix(v.Transfer.FailReason, "لم يصل تحويل يطابق الأرقام 4821 (") {
		t.Fatalf("after the waiting time: %+v", v.Transfer)
	}

	id := uuid.NewString()
	for range 2 {
		v = arrive(t, s, tid, o.ID, id, "4821", 38000)
		if v.Transfer.State != "matched" || v.PaymentStatus != "paid" || v.DeliveryStatus != "confirmed" || v.MoneySummary.Transferred != 38000 {
			t.Fatalf("paid: %+v %s %s %+v", v.Transfer, v.PaymentStatus, v.DeliveryStatus, v.MoneySummary)
		}
	}
	// What the customer writes after it was paid changes nothing.
	if err := s.TransferUnclear(ctx, tid, o.ID, "1111"); err != nil {
		t.Fatal(err)
	}
	if v, _ = s.Get(ctx, tid, o.ID); v.Transfer.Reference != "4821" {
		t.Fatalf("a paid order took new digits: %+v", v.Transfer)
	}
	if err := s.TransferArrived(ctx, tid, uuid.NewString(), ArrivedTransfer{ID: id, Last4: "4821", Amount: 38000}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("an order that is gone: %v", err)
	}
}

// One transfer, one order, whichever side saw it first: confirmed by hand on one order it never pays
// another by itself, and read by CoCo Pay it is refused by hand on another.
func TestOneTransferNeverPaysTwoOrders(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	owner := Actor{Name: "المالك", Member: true}
	a, b, c := newWalletOrder(t, s, tid, 50000), newWalletOrder(t, s, tid, 50000), newWalletOrder(t, s, tid, 50000)

	run(t, s, tid, a.ID, "confirm_transfer", ActionInput{Amount: 500, Reference: "٠١٢٣٤٥ ٦٧٨٩"})
	v := arrive(t, s, tid, b.ID, uuid.NewString(), "6789", 50000)
	if v.Transfer.State != "failed" || v.MoneySummary.Transferred != 0 || !strings.Contains(v.Transfer.FailReason, a.OrderNumber) {
		t.Fatalf("a used transfer paid a second order: %+v %+v", v.Transfer, v.MoneySummary)
	}
	// Its own late message adds nothing to the order confirmed by hand.
	if v = arrive(t, s, tid, a.ID, uuid.NewString(), "6789", 50000); v.MoneySummary.Transferred != 50000 {
		t.Fatalf("counted twice: %+v", v.MoneySummary)
	}

	if v = arrive(t, s, tid, b.ID, uuid.NewString(), "1234", 50000); v.PaymentStatus != "paid" {
		t.Fatalf("its own transfer: %+v", v.Transfer)
	}
	if _, err := s.RunAction(ctx, tid, c.ID, "confirm_transfer", ActionInput{Amount: 500, Reference: "99991234"}, owner); err == nil {
		t.Fatal("a transfer CoCo Pay read was confirmed by hand on another order")
	}
	// Two real transfers may end with the same 4 digits: both are taken when CoCo Pay read both.
	if v = arrive(t, s, tid, c.ID, uuid.NewString(), "1234", 50000); v.PaymentStatus != "paid" {
		t.Fatalf("the second transfer with the same digits: %+v", v.Transfer)
	}
}

// Money that arrives for an order that changed meanwhile is never dropped.
func TestArrivedTransferOnAChangedOrder(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	cancelled, cod := newWalletOrder(t, s, tid, 30000), newWalletOrder(t, s, tid, 40000)
	run(t, s, tid, cancelled.ID, "cancel", ActionInput{Reason: "طلب العميل"})
	if v := arrive(t, s, tid, cancelled.ID, uuid.NewString(), "1111", 30000); v.DeliveryStatus != "cancelled_before_ship" || v.MoneySummary.Transferred != 30000 {
		t.Fatalf("cancelled: %s %+v", v.DeliveryStatus, v.MoneySummary)
	}
	run(t, s, tid, cod.ID, "switch_cod", ActionInput{})
	if v := arrive(t, s, tid, cod.ID, uuid.NewString(), "2222", 10000); v.PaymentPlan != "deposit" || v.DepositAmount != 10000 || v.MoneySummary.DueOnDelivery != 30000 {
		t.Fatalf("cash on delivery: %s %v %+v", v.PaymentPlan, v.DepositAmount, v.MoneySummary)
	}
}

func TestLastFour(t *testing.T) {
	for in, want := range map[string]string{"IP-90210": "0210", "12 34 56": "3456", "123": "", "": "", "AB12C": ""} {
		if got := lastFour(in); got != want {
			t.Errorf("lastFour(%q) = %q, want %q", in, got, want)
		}
	}
}
