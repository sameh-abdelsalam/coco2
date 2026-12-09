package customers_test

import (
	"context"
	"fmt"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/customers"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

// The platform rating (owner, 2026-12-09) walked through the cases agreed with the owner: one
// store alone never makes a number risky, refusals at two stores in a month do, three stores
// blocking do, a disputed refusal leaves the rating, the three ways of writing one Egyptian
// number are one number, and a store reads counts only.
func TestPlatformRating(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	store := func() uuid.UUID {
		t.Helper()
		s := uuid.NewString()[:8]
		u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "plat-"+s, "المالك", "", "plat-"+s+"@example.com", "hash")
		if err != nil {
			t.Fatal(err)
		}
		return u.TenantID
	}
	n := 0
	order := func(tid uuid.UUID, phone, status string, daysAgo int) string {
		t.Helper()
		n++
		var id string
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone, delivery_status, created_at)
				VALUES ($1, $2, '', 'عميل', $3, $4, NOW() - make_interval(days => $5)) RETURNING id::text`,
				tid, fmt.Sprintf("#PL-%d-%s", n, uuid.NewString()[:6]), phone, status, daysAgo).Scan(&id)
		}); err != nil {
			t.Fatal(err)
		}
		return id
	}
	rate := func(tid uuid.UUID, phone string) customers.PlatformRating {
		t.Helper()
		var r customers.PlatformRating
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			var err error
			r, err = customers.PlatformRatingOf(ctx, tx, phone)
			return err
		}); err != nil {
			t.Fatal(err)
		}
		return r
	}
	a, b, c, d := store(), store(), store(), store()
	phone := func() string { return fmt.Sprintf("010%08d", uuid.New().ID()%100000000) }

	// 1. One refusal at one store: watch, not risky.
	p := phone()
	order(a, p, "delivery_refused", 3)
	if r := rate(b, p); r.Tier != customers.PlatformWatch || r.Refused != 1 || r.Stores != 1 {
		t.Fatalf("one refusal: %+v", r)
	}
	// 2. Three refusals, all at one store: still not risky on the platform.
	order(a, p, "delivery_refused", 40)
	order(a, p, "delivery_refused", 50)
	if r := rate(b, p); r.Tier == customers.PlatformRisky {
		t.Fatalf("one store made the number risky: %+v", r)
	}
	// 3. A refusal at a second store within 30 days: risky.
	order(b, p, "delivery_refused", 5)
	if r := rate(c, p); r.Tier != customers.PlatformRisky || r.Stores != 2 {
		t.Fatalf("refusals at two stores: %+v", r)
	}

	// 3b. An old order refused today counts as a recent refusal (the outcome's time, not the order's).
	w := phone()
	order(a, w, "delivery_refused", 3)
	old := order(b, w, "shipped", 45)
	if err := db.WithTenantTx(ctx, pool, b, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE orders SET delivery_status = 'delivery_refused' WHERE id = $1::uuid`, old)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if r := rate(c, w); r.Tier != customers.PlatformRisky {
		t.Fatalf("old order refused today: %+v", r)
	}

	// 4. Blocked by hand at three stores: risky; at one store only: not.
	q := phone()
	order(a, q, "delivered", 20)
	for i, tid := range []uuid.UUID{a, b, c} {
		cust, err := customers.NewPGStore(pool).Create(ctx, tid, customers.Customer{Name: "عميل", Phone: q, Governorate: "القاهرة"})
		if err != nil {
			t.Fatal(err)
		}
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `UPDATE customers SET blocked = true WHERE id = $1::uuid`, cust.ID)
			return err
		}); err != nil {
			t.Fatal(err)
		}
		if got := rate(d, q).Tier; (i < 2 && got == customers.PlatformRisky) || (i == 2 && got != customers.PlatformRisky) {
			t.Fatalf("after %d blocks: %s", i+1, got)
		}
	}

	// 5. Received many, refused old: good. Trusted needs two stores.
	g := phone()
	for i := 0; i < 8; i++ {
		order(a, g, "delivered", 100+i)
	}
	order(a, g, "delivery_refused", 200)
	order(a, g, "partial_return", 120)
	if r := rate(b, g); r.Tier != customers.PlatformGood {
		t.Fatalf("one store, 9 of 10: %+v", r)
	}
	order(b, g, "delivered", 95)
	if r := rate(c, g); r.Tier != customers.PlatformTrusted {
		t.Fatalf("two stores, 10 of 11, no refusal in 90 days: %+v", r)
	}

	// 6. Cancelled before shipping is not a refusal; it only shows as a count.
	x := phone()
	for i := 0; i < 5; i++ {
		order(a, x, "cancelled_before_ship", 2)
	}
	if r := rate(b, x); r.Tier != customers.PlatformNew || r.Cancelled30d != 5 {
		t.Fatalf("cancelled only: %+v", r)
	}

	// 7. A refusal disputed as the courier's mistake leaves the platform rating.
	y := phone()
	o1 := order(a, y, "delivery_refused", 4)
	order(b, y, "delivery_refused", 6)
	if r := rate(c, y); r.Tier != customers.PlatformRisky {
		t.Fatalf("before dispute: %+v", r)
	}
	if err := db.WithTenantTx(ctx, pool, a, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE orders SET refusal_disputed = true WHERE id = $1::uuid`, o1)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if r := rate(c, y); r.Tier == customers.PlatformRisky || r.Refused != 1 {
		t.Fatalf("after dispute: %+v", r)
	}

	// 8. 010..., +2010... and 002010... are one number.
	z := phone()
	order(a, "+2"+z, "delivery_refused", 2)
	order(b, "002"+z, "delivery_refused", 3)
	if r := rate(c, z); r.Tier != customers.PlatformRisky || r.Refused != 2 {
		t.Fatalf("the forms of one number: %+v", r)
	}

	// The store's rule for platform-risky numbers: warn (default), critical, block; a store's own
	// tier is untouched by default.
	if err := db.WithTenantTx(ctx, pool, d, func(tx pgx.Tx) error {
		r, err := customers.RateWithPlatform(ctx, tx, d, z)
		if err != nil || r.Tier != customers.TierNew || r.Platform.Tier != customers.PlatformRisky {
			return fmt.Errorf("default rule: %+v %v", r, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO store_settings (tenant_id, order_flow) VALUES ($1, '{"platformRisky":"block"}')
			ON CONFLICT (tenant_id) DO UPDATE SET order_flow = store_settings.order_flow || '{"platformRisky":"block"}'`, d); err != nil {
			return err
		}
		if r, err = customers.RateWithPlatform(ctx, tx, d, z); err != nil || r.Tier != customers.TierBlocked {
			return fmt.Errorf("block rule: %+v %v", r, err)
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}

	// The ledger follows the order: a refused order turned delivered moves out of the refusals.
	if err := db.WithTenantTx(ctx, pool, b, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE orders SET delivery_status = 'delivered' WHERE tenant_id = $1 AND customer_phone = $2`, b, "002"+z)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if r := rate(c, z); r.Refused != 1 || r.Delivered != 1 {
		t.Fatalf("ledger did not follow the order: %+v", r)
	}
}
