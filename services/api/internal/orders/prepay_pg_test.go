package orders

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

// The merchant records a deposit agreed with a cash on delivery customer (owner, 2026-12-02): when
// it already arrived it is confirmed at once and the rest stays for delivery; when not yet, the order
// waits for the transfer with the method's own waiting time and reminder.
func TestRequestPrepay(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO integrations (id, tenant_id, kind, name, installed, enabled, settings) VALUES
			('vodafone_cash', $1, 'payment', 'فودافون كاش', true, true, '{"accounts":["01023160657"],"prepay":{"mode":"choice","depositRule":"shipping","timeoutMinutes":45,"reminderAuto":true,"reminderMinutes":15}}')`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}

	// Arrived: confirmed at once, the rest collected on delivery.
	o := newCodOrder(t, s, tid, "قلم", 1)
	if !hasAction(o.Actions, "request_prepay") {
		t.Fatalf("a cash on delivery order offers no deposit: %+v", o.Actions)
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "request_prepay", ActionInput{Amount: 50, Channel: "cod"}, owner); err == nil {
		t.Fatal("cash on delivery is not a transfer method")
	}
	v := run(t, s, tid, o.ID, "request_prepay", ActionInput{Amount: 50, Channel: "vodafone_cash", Arrived: true, Reference: "VF-1001", SenderPhone: "01111111111"})
	m := v.MoneySummary
	if v.PaymentPlan != "deposit" || v.DepositAmount != 5000 || m.Transferred != 5000 || m.DueOnDelivery != v.Total-5000 || v.Transfer.State != "matched" {
		t.Fatalf("arrived deposit: plan %s deposit %v money %+v transfer %+v", v.PaymentPlan, v.DepositAmount, m, v.Transfer)
	}
	if hasAction(v.Actions, "request_prepay") {
		t.Fatal("a second deposit is offered")
	}

	// Not yet: the order waits with the method's 45 minutes and a reminder after 15.
	o2 := newCodOrder(t, s, tid, "قلم", 1)
	v2 := run(t, s, tid, o2.ID, "request_prepay", ActionInput{Amount: 50, Channel: "vodafone_cash"})
	tr := v2.Transfer
	if tr == nil || tr.State != "awaiting" || tr.TimeoutMinutes != 45 || tr.RemindAfter != 15 || v2.PaymentStatus != "awaiting_transfer" {
		t.Fatalf("waiting deposit: %+v status %s", tr, v2.PaymentStatus)
	}
}

// A failed read must surface: a checkout or a dashboard create that cannot read a method's rules
// must never silently run on the default rules (a wrong waiting time and deposit).
func TestLoadPrepayPropagatesReadErrors(t *testing.T) {
	pool := testdb.Open(t)
	tid := newTenant(t, pool)
	ctx := context.Background()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if _, err := tx.Exec(ctx, "SELECT set_config('app.current_tenant_id', $1, true)", tid.String()); err != nil {
		t.Fatal(err)
	}
	canceled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := LoadPrepay(canceled, tx, tid, "vodafone_cash"); err == nil {
		t.Fatal("a failed read silently became the default rules")
	}
}
