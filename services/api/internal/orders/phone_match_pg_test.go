package orders

import (
	"context"
	"testing"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"

	"github.com/jackc/pgx/v5"
)

// A receipt whose sender is the customer's own mobile pays the waiting order with the exact amount,
// without the customer typing the transaction number; another number or amount never does.
func TestTransferMatchesByCustomerPhone(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	o := newWalletOrder(t, s, tid, 21000) // customer 01098765432, 210 EGP

	if in, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "vodafone_cash", Amount: 21000, Reference: "111111111111", SenderPhone: "01011111111"}); err != nil || in.OrderID != nil {
		t.Fatalf("another number matched: %v %v", in.OrderID, err)
	}
	if in, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "vodafone_cash", Amount: 20000, Reference: "222222222222", SenderPhone: "+201098765432"}); err != nil || in.OrderID != nil {
		t.Fatalf("another amount matched: %v %v", in.OrderID, err)
	}
	in, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "vodafone_cash", Amount: 21000, Reference: "333333333333", SenderPhone: "201098765432"})
	if err != nil || in.OrderID == nil || *in.OrderID != o.ID {
		t.Fatalf("customer's own number did not match: %v %v", in.OrderID, err)
	}
	if in.Number != "TR-1003" {
		t.Fatalf("third transfer number: %q, want TR-1003", in.Number)
	}
	got, _ := s.Get(ctx, tid, o.ID)
	if got.Transfer == nil || got.Transfer.State != "matched" || got.Transfer.Reference != "333333333333" || got.PaymentStatus == "awaiting_transfer" {
		t.Fatalf("order after match: %+v %s", got.Transfer, got.PaymentStatus)
	}
}

// The store's wallet may be on any network: a receipt from Etisalat Cash pays an order that waits for
// a wallet transfer by its number; an InstaPay receipt with that number never does.
func TestOtherWalletReceiptPaysWalletOrder(t *testing.T) {
	if !sameMethod("vodafone_cash", "orange_money") || !sameMethod("", "etisalat_cash") || sameMethod("instapay", "etisalat_cash") || sameMethod("vodafone_cash", "instapay") {
		t.Fatal("sameMethod")
	}
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	o := newWalletOrder(t, s, tid, 21000)
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE orders SET transfer = jsonb_set(transfer, '{channel}', '"vodafone_cash"') WHERE tenant_id = $1 AND id = $2::uuid`, tid, o.ID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SubmitTransferReference(ctx, tid, o.ID, "ET-777", ""); err != nil {
		t.Fatal(err)
	}
	if in, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 21000, Reference: "ET-777"}); err != nil || in.OrderID != nil {
		t.Fatalf("an InstaPay receipt paid a wallet order: %v %v", in.OrderID, err)
	}
	in, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "etisalat_cash", Amount: 21000, Reference: "ET-777"})
	if err != nil || in.OrderID == nil || *in.OrderID != o.ID {
		t.Fatalf("the Etisalat receipt did not pay the order: %v %v", in.OrderID, err)
	}
}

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
