package customers_test

import (
	"context"
	"net/url"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
)

// The tier kept on the customer row (migration 0047) always equals customer_rating(): it follows
// an order's status, the customer being blocked, and the store's rating settings, and the list's
// tabs and counters read it.
func TestStoredTierFollowsTheRating(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "tier-"+suffix, "المالك", "", "tier-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	cs := customers.NewPGStore(pool)
	os := orders.NewStore(pool)
	c, err := cs.Create(ctx, tid, customers.Customer{Name: "سارة", Phone: "01112345678", Governorate: "القاهرة"})
	if err != nil {
		t.Fatal(err)
	}
	stored := func() (tier, rated string) {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT c.tier, COALESCE(r.tier, 'new') FROM customers c `+customers.RatingSQL+` WHERE c.id = $1::uuid`, c.ID).Scan(&tier, &rated)
		}); err != nil {
			t.Fatal(err)
		}
		return tier, rated
	}
	setStatus := func(id, status string) {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `UPDATE orders SET delivery_status = $2 WHERE id = $1::uuid`, id, status)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	order := func() string {
		t.Helper()
		o, err := os.Create(ctx, tid, orders.CreateRequest{CustomerName: "سارة", CustomerPhone: "01112345678", CustomerGovernorate: "القاهرة",
			CustomerAddress: "مدينة نصر", Items: []orders.OrderItem{{Name: "قميص", Quantity: 1, UnitPrice: 28000}}, Total: 28000,
			Carrier: "own", PaymentPlan: "cod"}, "المالك")
		if err != nil {
			t.Fatal(err)
		}
		return o.ID
	}

	if tier, rated := stored(); tier != "new" || rated != "new" {
		t.Fatalf("a new customer: stored %s rated %s", tier, rated)
	}
	// Three refusals: blocked by the store's default (autoBlockRefusals 3).
	for range 3 {
		setStatus(order(), "delivery_refused")
	}
	if tier, rated := stored(); tier != "blocked" || tier != rated {
		t.Fatalf("after three refusals: stored %s rated %s", tier, rated)
	}
	// The store turns the automatic block off: every customer of the store is rated again.
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE store_settings SET order_flow = COALESCE(order_flow, '{}'::jsonb) || '{"autoBlockRefusals": 0}' WHERE tenant_id = $1`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if tier, rated := stored(); tier != "critical" || tier != rated {
		t.Fatalf("after the automatic block was turned off: stored %s rated %s", tier, rated)
	}
	// A setting the rating never reads leaves the customers alone.
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE customers SET tier = 'good' WHERE tenant_id = $1`, tid); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE store_settings SET confirmation = COALESCE(confirmation, '{}'::jsonb) || '{"whatsappEnabled": true}' WHERE tenant_id = $1`, tid); err != nil {
			return err
		}
		var tier string
		if err := tx.QueryRow(ctx, `SELECT tier FROM customers WHERE tenant_id = $1`, tid).Scan(&tier); err != nil {
			return err
		}
		if tier != "good" {
			t.Errorf("an unrelated setting rated the store's customers again: %s", tier)
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	// Blocked by hand, and the tab and counter see it at once.
	c.Blocked, c.BlockedReason = true, "رفض متكرر"
	if _, err := cs.Update(ctx, tid, c.ID, c); err != nil {
		t.Fatal(err)
	}
	if tier, rated := stored(); tier != "blocked" || tier != rated {
		t.Fatalf("blocked by hand: stored %s rated %s", tier, rated)
	}
	q, _ := url.ParseQuery("tab=blocked")
	page, err := cs.List(ctx, tid, customers.ParseListParams(q))
	if err != nil || page.Total != 1 || page.TabCounts["blocked"] != 1 || page.TabCounts["all"] != 1 {
		t.Fatalf("blocked tab: total %d counts %v err %v", page.Total, page.TabCounts, err)
	}
	// Unblocked and the refusals become deliveries: the tier follows the orders again.
	c.Blocked, c.BlockedReason = false, ""
	if _, err := cs.Update(ctx, tid, c.ID, c); err != nil {
		t.Fatal(err)
	}
	var ids []string
	_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id::text FROM orders WHERE tenant_id = $1`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var id string
			_ = rows.Scan(&id)
			ids = append(ids, id)
		}
		return rows.Err()
	})
	for _, id := range ids {
		setStatus(id, "delivered")
	}
	if tier, rated := stored(); tier != "trusted" || tier != rated {
		t.Fatalf("after deliveries: stored %s rated %s", tier, rated)
	}
	// The daily pass changes nothing in this store when the triggers already did (only this store:
	// the shared test database keeps other tests' stores, whose tiers time may have moved).
	var n int
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT coco_refresh_store_tiers($1)`, tid).Scan(&n)
	}); err != nil || n != 0 {
		t.Fatalf("daily pass: %d %v", n, err)
	}
	// Over every store the pass settles: run again at once, it changes nothing.
	if _, err := customers.RefreshTiers(ctx, pool); err != nil {
		t.Fatalf("daily pass over every store: %v", err)
	}
	if n, err := customers.RefreshTiers(ctx, pool); err != nil || n != 0 {
		t.Fatalf("second daily pass: %d %v", n, err)
	}
}
