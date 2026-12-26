package orders

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// Orders of one store whose numbers were taken first never wait for each other: the second is saved
// while the first is still open. A refused order gives its numbers back.
func TestOrdersOfOneStoreAtOnce(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	order := func(phone string) CreateRequest {
		n, err := s.TakeNumbers(ctx, tid, phone)
		if err != nil || n.Order == "" || n.Customer == "" {
			t.Fatalf("numbers of a new customer: %+v %v", n, err)
		}
		return CreateRequest{Channel: "store", CustomerName: "دينا", CustomerPhone: phone, CustomerGovernorate: "القاهرة", CustomerAddress: "مدينة نصر",
			Items: []OrderItem{{Name: "حذاء", Quantity: 1, UnitPrice: moneyOf(20000)}}, Total: moneyOf(20000), Carrier: "bosta", PaymentPlan: "cod", Numbers: n}
	}
	place := func(ctx context.Context, req CreateRequest, open func()) error {
		return db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			v, err := s.CreateInTx(ctx, tx, tid, req, "المتجر")
			if err == nil && v.OrderNumber != req.Numbers.Order {
				t.Errorf("the order took %s, not its own %s", v.OrderNumber, req.Numbers.Order)
			}
			if err == nil {
				open()
			}
			return err
		})
	}
	first, second := order("01011110001"), order("01011110002")
	if err := place(ctx, first, func() {
		quick, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		if err := place(quick, second, func() {}); err != nil {
			t.Fatalf("the second order waited for the first: %v", err)
		}
	}); err != nil {
		t.Fatal(err)
	}
	var number string
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT number FROM customers WHERE tenant_id = $1 AND `+samePhone, tid, "01011110002").Scan(&number)
	}); err != nil || number != second.Numbers.Customer {
		t.Fatalf("customer number %q, want %s (%v)", number, second.Numbers.Customer, err)
	}

	// Orders written to one address follow each other, so a script's orders sent together are counted.
	alike, twin := order("01011110005"), order("01011110006")
	alike.CustomerAddress, twin.CustomerAddress = "شارع النصر عمارة 12 شقة 4", "شارع النصر عمارة 12 شقة 4"
	if err := place(ctx, alike, func() {
		quick, cancel := context.WithTimeout(ctx, time.Second)
		defer cancel()
		if err := place(quick, twin, func() {}); err == nil {
			t.Error("two orders of one address were saved without seeing each other")
		}
	}); err != nil {
		t.Fatal(err)
	}

	refused := order("01011110003")
	stop := errors.New("refused")
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if _, err := s.CreateInTx(ctx, tx, tid, refused, "المتجر"); err != nil {
			return err
		}
		return stop
	}); !errors.Is(err, stop) {
		t.Fatal(err)
	}
	s.ReturnNumbers(ctx, tid, refused.Numbers)
	if next := order("01011110004").Numbers; next != refused.Numbers {
		t.Fatalf("after a refused order the count went on: %+v, want %+v", next, refused.Numbers)
	}
}
