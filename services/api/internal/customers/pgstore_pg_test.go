package customers_test

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/platform/testdb"
)

// The order counters belong to the orders (the engine and the returns keep them), so a client
// cannot write a delivery record through the create form; every counter starts at zero.
func TestCreateIgnoresClientCounters(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "cnt-"+suffix, "المالك", "", "cnt-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	c, err := customers.NewPGStore(pool).Create(ctx, u.TenantID, customers.Customer{
		Name: "سارة", Phone: "01112345678", Governorate: "القاهرة",
		DeliveredOrders: 9, RefusedOrders: 8, ReturnedOrders: 7, OpenOrders: 6,
	})
	if err != nil {
		t.Fatal(err)
	}
	if c.DeliveredOrders != 0 || c.RefusedOrders != 0 || c.ReturnedOrders != 0 || c.OpenOrders != 0 {
		t.Fatalf("counters came from the request: %+v", c)
	}
	got, err := customers.NewPGStore(pool).Get(ctx, u.TenantID, c.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.DeliveredOrders != 0 || got.RefusedOrders != 0 || got.ReturnedOrders != 0 || got.OpenOrders != 0 {
		t.Fatalf("counters were saved: %+v", got)
	}
}

// Total purchases are delivered orders only: a cancelled 10,000 EGP order is not spending.
func TestTotalSpentCountsDeliveredOnly(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "sp-"+suffix, "المالك", "", "sp-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	store := customers.NewPGStore(pool)
	if _, err := store.Create(ctx, u.TenantID, customers.Customer{
		Name: "سارة", Phone: "01112345678", AltPhone: "01212345678", Governorate: "القاهرة",
	}); err != nil {
		t.Fatal(err)
	}
	for i, o := range []struct {
		phone, status string
		total         int64
	}{
		{"01112345678", "delivered", 50000},
		{"01112345678", "cancelled_before_ship", 1000000},
		{"01212345678", "delivered", 30000}, // under the extra number
	} {
		if _, err := pool.Exec(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone, total_piasters, delivery_status)
			VALUES ($1, $2, '2026/12/01', 'سارة', $3, $4, $5)`,
			u.TenantID, "OR-T"+suffix+string(rune('0'+i)), o.phone, o.total, o.status); err != nil {
			t.Fatal(err)
		}
	}
	page, err := store.List(ctx, u.TenantID, customers.ParseListParams(nil))
	if err != nil || len(page.Customers) != 1 {
		t.Fatalf("list: %v %+v", err, page)
	}
	if page.Customers[0].TotalSpent != 80000 {
		t.Fatalf("total purchases = %d, want 80000", page.Customers[0].TotalSpent)
	}
}
