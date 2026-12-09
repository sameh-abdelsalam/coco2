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
