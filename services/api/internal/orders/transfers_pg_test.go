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
)

func newWalletOrder(t *testing.T, s *Store, tid uuid.UUID, total int64) OrderView {
	t.Helper()
	req := CreateRequest{
		CustomerName: "دينا", CustomerPhone: "01098765432", CustomerGovernorate: "القاهرة", CustomerAddress: "مدينة نصر",
		Items: []OrderItem{{Name: "حذاء", Quantity: 1, UnitPrice: 0}}, Carrier: "bosta", PaymentPlan: "wallet",
	}
	req.Items[0].UnitPrice = moneyOf(total)
	req.Total = moneyOf(total)
	req.Transfer = &TransferInput{Channel: "instapay"}
	v, err := s.Create(context.Background(), tid, req, "المالك")
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func TestTransferMatchesOnlyExactNumberAndAmount(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	o := newWalletOrder(t, s, tid, 38000)

	// Same number, different amount: never matches by itself (sample order 9 in the dashboard).
	if _, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 30000, Reference: "IP-90210"}); err != nil {
		t.Fatal(err)
	}
	o, err := s.SubmitTransferReference(ctx, tid, o.ID, "IP-90210", "")
	if err != nil {
		t.Fatal(err)
	}
	if o.Transfer.State != "checking" || o.PaymentStatus != "awaiting_confirmation" {
		t.Fatalf("wrong amount must stay checking: %s %s", o.Transfer.State, o.PaymentStatus)
	}

	// The exact amount under another number arrives later; the right message is matched by the worker sweep.
	if _, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 38000, Reference: "IP-90211"}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SubmitTransferReference(ctx, tid, o.ID, "IP-90211", ""); err != nil {
		t.Fatal(err)
	}
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	got, _ := s.Get(ctx, tid, o.ID)
	// Paying in full is the confirmation (owner 2026-12-08): no second request, nothing waits for the merchant.
	if got.Transfer.State != "matched" || got.PaymentStatus != "paid" || got.DeliveryStatus != "confirmed" || got.NeedsActionReason != "" {
		t.Fatalf("after match: %s %s %s %q", got.Transfer.State, got.PaymentStatus, got.DeliveryStatus, got.NeedsActionReason)
	}
	list, _ := s.ListIncomingTransfers(ctx, tid)
	used := 0
	for _, m := range list {
		if m.OrderID != nil {
			used++
		}
	}
	if used != 1 {
		t.Fatalf("one message should be used, got %d", used)
	}
}

// A receipt the phone could not trust (another SMS message center) never pays an order by itself;
// the same receipt arriving from a trusted source (the wallet app's notification) clears it and matches.
// The number the customer types in Arabic digits with a space is the one the phone read; a receipt with that
// number and another amount pays nothing, and its notice opens the order.
func TestTypedReferenceMatchesInAnyDigits(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	o := newWalletOrder(t, s, tid, 38000)
	v, err := s.SubmitTransferReference(ctx, tid, o.ID, " ٥٥٥ ٦٦٦١ ", "")
	if err != nil || v.Transfer.Reference != "5556661" {
		t.Fatalf("reference %+v %v", v.Transfer, err)
	}
	in, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 30000, Reference: "5556661"})
	if err != nil || in.OrderID != nil {
		t.Fatalf("a short transfer paid the order: %+v %v", in, err)
	}
	var link, body string
	if err := pool.QueryRow(ctx, `SELECT link, body FROM notifications WHERE tenant_id = $1 AND kind = 'transfer_unmatched'`, tid).Scan(&link, &body); err != nil ||
		link != "/orders/"+o.ID || !strings.Contains(body, o.OrderNumber) {
		t.Fatalf("notice %q %q %v", link, body, err)
	}
	o2 := newWalletOrder(t, s, tid, 45000)
	if _, err := s.SubmitTransferReference(ctx, tid, o2.ID, "٧٧٧ ١", ""); err != nil {
		t.Fatal(err)
	}
	if in, err = s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 45000, Reference: "7771"}); err != nil || in.OrderID == nil {
		t.Fatalf("the typed number did not match: %+v %v", in, err)
	}
}

func TestSuspectTransferNeverMatches(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	o := newWalletOrder(t, s, tid, 38000)
	if _, err := s.SubmitTransferReference(ctx, tid, o.ID, "IP-70001", ""); err != nil {
		t.Fatal(err)
	}
	in, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 38000, Reference: "IP-70001", Suspect: true})
	if err != nil {
		t.Fatal(err)
	}
	if in.OrderID != nil {
		t.Fatal("a suspect receipt confirmed an order")
	}
	// An amount that paid no order is told once, even when the phone sends it again.
	if _, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 38000, Reference: "IP-70001", Suspect: true}); err != nil {
		t.Fatal(err)
	}
	if n := noticeCount(t, s, tid, "transfer_unmatched"); n != 1 {
		t.Fatalf("unmatched transfer notices: %d, want 1", n)
	}
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Get(ctx, tid, o.ID); got.Transfer.State != "checking" {
		t.Fatalf("suspect receipt must leave the order checking, got %s", got.Transfer.State)
	}
	in, err = s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 38000, Reference: "IP-70001"})
	if err != nil {
		t.Fatal(err)
	}
	if in.OrderID == nil {
		t.Fatal("the trusted copy of the receipt should match")
	}
	if n := noticeCount(t, s, tid, "transfer_unmatched"); n != 0 {
		t.Fatalf("a matched transfer kept %d unmatched notices", n)
	}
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

// A transaction number the customer wrote that no received transfer matches fails at the deadline
// too, and the money still matches if it arrives later (third live review, H-4).
func TestCheckingTransferFailsAfterWaitingTime(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	o := newWalletOrder(t, s, tid, 50000)
	if _, err := s.SubmitTransferReference(ctx, tid, o.ID, "IP-777", ""); err != nil {
		t.Fatal(err)
	}

	s.now = func() time.Time { return time.Now().Add(31 * time.Minute) }
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	got, _ := s.Get(ctx, tid, o.ID)
	if got.Transfer.State != "failed" || !strings.HasPrefix(got.Transfer.FailReason, "لم يصل تحويل يطابق رقم العملية IP-777 (") {
		t.Fatalf("after waiting time: %s %q", got.Transfer.State, got.Transfer.FailReason)
	}

	if _, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 50000, Reference: "IP-777"}); err != nil {
		t.Fatal(err)
	}
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	got, _ = s.Get(ctx, tid, o.ID)
	if got.Transfer.State != "matched" {
		t.Fatalf("late money must still match: %s", got.Transfer.State)
	}
}

// The reference match agrees on the wallet too (audit A25): a receipt read from another wallet with
// the same number and amount never confirms the order by itself.
func TestReferenceMatchNeedsTheSameWallet(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	o := newWalletOrder(t, s, tid, 50000) // instapay
	if _, err := s.SubmitTransferReference(ctx, tid, o.ID, "IP-500", ""); err != nil {
		t.Fatal(err)
	}

	if _, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "vodafone_cash", Amount: 50000, Reference: "IP-500"}); err != nil {
		t.Fatal(err)
	}
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Get(ctx, tid, o.ID); got.Transfer.State == "matched" {
		t.Fatal("another wallet's receipt must not match by itself")
	}

	if _, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 50000, Reference: "IP-500"}); err != nil {
		t.Fatal(err)
	}
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Get(ctx, tid, o.ID); got.Transfer.State != "matched" {
		t.Fatalf("the order's own wallet matches: %s", got.Transfer.State)
	}
}

// Money that arrives with no matching number still matches when it came from the customer's own
// mobile (owner, 2026-11-26), and from the number the customer said they would transfer from.
func TestPhoneMatchesWithoutReference(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	o1 := newWalletOrder(t, s, tid, 50000) // customer 01098765432, awaiting, no number written
	o2 := newWalletOrder(t, s, tid, 60000)
	if _, err := s.SubmitTransferReference(ctx, tid, o2.ID, "IP-601", "01111111111"); err != nil {
		t.Fatal(err)
	}

	// The customer's own mobile: the receipt names no reference the orders know.
	if _, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 50000, Reference: "SMS-7", SenderPhone: "201098765432"}); err != nil {
		t.Fatal(err)
	}
	// The number the customer said they would transfer from.
	if _, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 60000, Reference: "SMS-8", SenderPhone: "201111111111"}); err != nil {
		t.Fatal(err)
	}
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}

	got, _ := s.Get(ctx, tid, o1.ID)
	if got.Transfer.State != "matched" || !hasHistoryText(got, "بمطابقة رقم العميل") {
		t.Fatalf("customer's own phone must match: %s", got.Transfer.State)
	}
	got, _ = s.Get(ctx, tid, o2.ID)
	if got.Transfer.State != "matched" || !hasHistoryText(got, "بمطابقة الرقم الذي حوّل منه العميل") {
		t.Fatalf("the number the customer named must match: %s", got.Transfer.State)
	}
}

func hasHistoryText(o OrderView, part string) bool {
	for _, ev := range o.History {
		if strings.Contains(ev.Text, part) {
			return true
		}
	}
	return false
}

// A number that already confirmed an order (typed on the create page here, or by a manual confirm
// before the message arrived) never confirms a second order when the same receipt is read later
// (migration 0051): the receipt stays unused and the waiting order is left to its deadline.
func TestMatchSkipsReferenceAlreadyUsed(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()

	req := CreateRequest{
		CustomerName: "هالة", CustomerPhone: "01512345678", CustomerGovernorate: "الإسكندرية", CustomerAddress: "سموحة",
		Items: []OrderItem{{Name: "ساعة", Quantity: 1, UnitPrice: 50000}}, Total: 50000, Carrier: "bosta", PaymentPlan: "wallet",
	}
	req.Transfer = &TransferInput{Channel: "instapay", Arrived: true, Reference: "IP-100"}
	if _, err := s.Create(ctx, tid, req, "المالك"); err != nil {
		t.Fatal(err)
	}

	b := newWalletOrder(t, s, tid, 50000)
	if _, err := s.SubmitTransferReference(ctx, tid, b.ID, "IP-100", ""); err != nil {
		t.Fatal(err)
	}
	got, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 50000, Reference: "IP-100"})
	if err != nil {
		t.Fatal(err)
	}
	if got.OrderID != nil {
		t.Fatalf("the receipt must stay unused, got order %s", *got.OrderID)
	}
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if o, _ := s.Get(ctx, tid, b.ID); o.Transfer.State != "checking" {
		t.Fatalf("a used reference must not confirm a second order: %s", o.Transfer.State)
	}
	list, _ := s.ListIncomingTransfers(ctx, tid)
	for _, m := range list {
		if m.Reference == "IP-100" && m.OrderID != nil {
			t.Fatal("the receipt must stay unused")
		}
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
			('instapay', $1, 'payment', 'انستا باي', true, true, '{"accounts":["01023160657"],"prepay":{"mode":"full","timeoutMinutes":10,"reminderAuto":true,"reminderMinutes":60}}')`, tid)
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
			('instapay', $1, 'payment', 'انستا باي', true, true, '{"accounts":["01023160657"],"prepay":{"mode":"full","timeoutMinutes":10,"reminderAuto":true,"reminderMinutes":10}}')`, tid)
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

// An old unused receipt from the customer's number with the same amount is money for something
// else: it must never pay a new order by itself.
func TestOldReceiptNeverPaysANewOrder(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	o := newWalletOrder(t, s, tid, 21000) // customer 01098765432
	in, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 21000,
		Reference: "OLD-1", SenderPhone: "01098765432", ReceivedAt: time.Now().Add(-30 * 24 * time.Hour)})
	if err != nil {
		t.Fatal(err)
	}
	if in.OrderID != nil {
		t.Fatal("a month-old receipt paid the new order")
	}
	if got, _ := s.Get(ctx, tid, o.ID); got.Transfer.State == "matched" {
		t.Fatal("the order was confirmed by old money")
	}
	// The same amount arriving now still matches.
	in, err = s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 21000,
		Reference: "NEW-1", SenderPhone: "01098765432"})
	if err != nil || in.OrderID == nil || *in.OrderID != o.ID {
		t.Fatalf("a fresh receipt must match: %v %v", in.OrderID, err)
	}
}
