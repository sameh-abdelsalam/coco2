package orders

import (
	"context"
	"testing"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"

	"github.com/jackc/pgx/v5"
)

// Every new order saves its customer once (by phone) and counts it as an open order.
func TestOrderSavesItsCustomer(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	newWalletOrder(t, s, tid, 10000)
	newWalletOrder(t, s, tid, 12000)
	var n, open int
	var name string
	err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT COUNT(*), MAX(name), MAX(open_orders) FROM customers WHERE tenant_id = $1`, tid).Scan(&n, &name, &open)
	})
	if err != nil || n != 1 || name != "دينا" || open != 2 {
		t.Fatalf("customers: count %d name %q open %d err %v", n, name, open, err)
	}
}

// A phone typed in Arabic digits is saved in English digits, so ratings and matching find it.
func TestOrderPhoneSavedInEnglishDigits(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	req := CreateRequest{
		CustomerName: "دينا", CustomerPhone: "٠١٠ ٩٨٧٦ ٥٤٣٢", CustomerGovernorate: "القاهرة", CustomerAddress: "مدينة نصر",
		Items: []OrderItem{{Name: "حذاء", Quantity: 1, UnitPrice: moneyOf(10000)}}, Carrier: "bosta", PaymentPlan: "cod",
	}
	req.Total = moneyOf(10000)
	if _, err := s.Create(ctx, tid, req, "المالك"); err != nil {
		t.Fatal(err)
	}
	var phone, digits string
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT customer_phone, customer_phone_digits FROM orders WHERE tenant_id = $1`, tid).Scan(&phone, &digits)
	}); err != nil {
		t.Fatal(err)
	}
	if phone != "01098765432" || digits != "01098765432" {
		t.Fatalf("saved %q digits %q", phone, digits)
	}
}
