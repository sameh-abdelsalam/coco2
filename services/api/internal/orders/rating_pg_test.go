package orders

import (
	"context"
	"fmt"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/platform/testdb"
)

// past is one finished order of a customer, days ago.
type past struct {
	status string
	days   int
}

func repeat(status string, days, n int) []past {
	out := make([]past, n)
	for i := range out {
		out[i] = past{status, days + i}
	}
	return out
}

// seedHistory writes finished orders for a phone straight into the table (the rating reads only
// the orders, never a stored counter).
func seedHistory(t *testing.T, pool *pgxpool.Pool, tid uuid.UUID, phone string, list ...[]past) {
	t.Helper()
	n := 0
	err := db.WithTenantTx(context.Background(), pool, tid, func(tx pgx.Tx) error {
		for _, group := range list {
			for _, p := range group {
				n++
				if _, err := tx.Exec(context.Background(), `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone,
					delivery_status, created_at) VALUES ($1, $2, '2026-01-01', 'عميل', $3, $4, NOW() - make_interval(days => $5))`,
					tid, fmt.Sprintf("OR-H%s-%d", phone[7:], n), phone, p.status, p.days); err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

func setFlow(t *testing.T, pool *pgxpool.Pool, tid uuid.UUID, orderFlow, confirmation string) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `INSERT INTO store_settings (tenant_id, order_flow, confirmation) VALUES ($1, $2::jsonb, $3::jsonb)
		ON CONFLICT (tenant_id) DO UPDATE SET order_flow = EXCLUDED.order_flow, confirmation = EXCLUDED.confirmation`, tid, orderFlow, confirmation); err != nil {
		t.Fatal(err)
	}
}

func ratingOf(t *testing.T, pool *pgxpool.Pool, tid uuid.UUID, phone string) customers.Rating {
	t.Helper()
	var r customers.Rating
	if err := db.WithTenantTx(context.Background(), pool, tid, func(tx pgx.Tx) error {
		var err error
		r, err = customers.RatingOf(context.Background(), tx, tid, phone)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	return r
}

func orderFor(t *testing.T, s *Store, tid uuid.UUID, phone string, total money.Piasters) OrderView {
	t.Helper()
	v, err := s.Create(context.Background(), tid, CreateRequest{
		CustomerName: "عميل", CustomerPhone: phone, CustomerGovernorate: "القاهرة", CustomerAddress: "الدقي",
		Items: []OrderItem{{Name: "حقيبة", Quantity: 1, UnitPrice: total}}, Total: total, Carrier: "co_test", CarrierLabel: "شركة", PaymentPlan: "cod",
	}, "المالك")
	if err != nil {
		t.Fatalf("create: %v %+v", err, err)
	}
	return v
}

// The acceptance table of the delivery-rating prompt (owner, 2026-11-29), one row per case.
func TestCustomerTiers(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	ctx := context.Background()
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 50)

	rate := func(r customers.Rating) string {
		if r.Rate == nil {
			return "none"
		}
		return fmt.Sprint(*r.Rate)
	}
	expect := func(name, phone, tier, wantRate string) customers.Rating {
		t.Helper()
		r := ratingOf(t, pool, tid, phone)
		if r.Tier != tier || rate(r) != wantRate {
			t.Fatalf("%s: tier %s rate %s (%+v), want %s %s", name, r.Tier, rate(r), r, tier, wantRate)
		}
		return r
	}
	const old = 60 // days: older than the 30-day rule

	// Default settings (nothing saved): autoBlockRefusals 3, trustedRate 85, call above 1000 EGP.
	setFlow(t, pool, tid, `{}`, `{"callAbove": 1000}`)

	// New customer, first order: new, no percent, no auto-confirm.
	expect("new", "01000000001", customers.TierNew, "none")
	o := orderFor(t, s, tid, "01000000001", 30000)
	if o.CustomerTier != customers.TierNew || o.Confirmation == nil || o.Confirmation.State == "confirmed" {
		t.Fatalf("new customer order: tier %s, confirmation %+v", o.CustomerTier, o.Confirmation)
	}

	// 1 delivered: 100% but not trusted (fewer than 3 delivered).
	seedHistory(t, pool, tid, "01000000002", repeat("delivered", old, 1))
	expect("1 delivered", "01000000002", customers.TierGood, "100")
	if o := orderFor(t, s, tid, "01000000002", 30000); o.Confirmation.State == "confirmed" {
		t.Fatal("1 delivered must not auto-confirm")
	}

	// 3 delivered: trusted, auto-confirmed under the call amount.
	seedHistory(t, pool, tid, "01000000003", repeat("delivered", old, 3))
	expect("3 delivered", "01000000003", customers.TierTrusted, "100")
	if o := orderFor(t, s, tid, "01000000003", 30000); o.Confirmation.State != "confirmed" || o.Confirmation.Channel != "trusted" {
		t.Fatalf("trusted under the call amount: %+v", o.Confirmation)
	}
	// Trusted with a total at or above the call amount: no auto-confirm.
	if o := orderFor(t, s, tid, "01000000003", money.FromEGP(1500)); o.Confirmation.State == "confirmed" {
		t.Fatal("trusted at the call amount must not auto-confirm")
	}

	// 8 delivered, 2 refused (old): 80%, good.
	seedHistory(t, pool, tid, "01000000004", repeat("delivered", old, 8), repeat("delivery_refused", old+20, 2))
	expect("8/10", "01000000004", customers.TierGood, "80")

	// 3 refusals with the default setting: blocked (the store checkout refuses the number).
	seedHistory(t, pool, tid, "01000000005", repeat("delivered", old, 5), repeat("delivery_refused", old, 3))
	expect("3 refusals", "01000000005", customers.TierBlocked, "63")

	// Refusal older than 12 months: not counted in the rate or in the 30-day rule.
	seedHistory(t, pool, tid, "01000000006", repeat("delivered", old, 3), repeat("delivery_refused", 400, 2))
	r := expect("old refusal", "01000000006", customers.TierTrusted, "100")
	if r.Refused != 0 {
		t.Fatalf("old refusals counted: %+v", r)
	}

	// Returned order: counts as delivered, raises only the return rate.
	seedHistory(t, pool, tid, "01000000007", repeat("delivered", old, 2), repeat("full_return", old, 1))
	r = expect("returned", "01000000007", customers.TierTrusted, "100")
	if r.Delivered != 3 || r.Returned != 1 || r.ReturnRate != 33 {
		t.Fatalf("returned: %+v", r)
	}

	// The automatic block off, so the next rows show the rate tiers themselves.
	setFlow(t, pool, tid, `{"autoBlockRefusals": 0}`, `{"callAbove": 1000}`)

	// 5 delivered, 5 refused (old): 50%, risky (WhatsApp and a call).
	seedHistory(t, pool, tid, "01000000008", repeat("delivered", old, 5), repeat("delivery_refused", old, 5))
	expect("5/10", "01000000008", customers.TierRisky, "50")

	// 2 refusals in the last 30 days at 60%: critical (the recency rule wins).
	seedHistory(t, pool, tid, "01000000009", repeat("delivered", old, 3), repeat("delivery_refused", 3, 2))
	expect("2 recent refusals", "01000000009", customers.TierCritical, "60")

	// One refusal of a first order: risky (a call), never a deposit; the second is critical.
	seedHistory(t, pool, tid, "01000000012", repeat("delivery_refused", 3, 1))
	expect("first order refused", "01000000012", customers.TierRisky, "0")
	seedHistory(t, pool, tid, "01000000013", repeat("delivery_refused", old, 2))
	expect("two refused", "01000000013", customers.TierCritical, "0")

	// 2 delivered, 3 refused (old): 40%, critical; processing waits for a deposit.
	seedHistory(t, pool, tid, "01000000010", repeat("delivered", old, 2), repeat("delivery_refused", old, 3))
	expect("2/5", "01000000010", customers.TierCritical, "40")
	o = orderFor(t, s, tid, "01000000010", 30000)
	if o.CustomerTier != customers.TierCritical {
		t.Fatalf("critical order tier: %s", o.CustomerTier)
	}
	o = run(t, s, tid, o.ID, "confirm", ActionInput{})
	if _, err := s.RunAction(ctx, tid, o.ID, "process", ActionInput{}, Actor{Name: "المالك"}); err == nil {
		t.Fatal("critical customer processed without a deposit")
	}

	// The window: only the newest 10 finished orders count (a customer can recover).
	seedHistory(t, pool, tid, "01000000011", repeat("delivery_refused", 200, 5), repeat("delivered", old, 10))
	expect("window", "01000000011", customers.TierTrusted, "100")
}
