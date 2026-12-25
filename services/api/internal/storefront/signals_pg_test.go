package storefront

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/orders"
)

// One weak sign never holds an order, two do; buyers who share an address, a browser or a place
// with others order as normal.
func TestWeakSignals(t *testing.T) {
	f := newRecoveryStore(t)
	f.sells(t)
	ctx := context.Background()
	n := 0
	// order places one cash order and says whether it was held.
	order := func(name, address, ip string, fast bool) bool {
		t.Helper()
		n++
		phone := fmt.Sprintf("0111234%04d", n)
		items, gov := []CartItem{{ProductID: f.prod.ID, Quantity: 1}}, "القاهرة"
		cart, err := f.svc.CreateCart(ctx, f.tid, CartPatch{Items: &items, Governorate: &gov})
		if err != nil {
			t.Fatal(err)
		}
		f.svc.setCartClient(ctx, f.tid, cart.ID, ip, "browser", true)
		if !fast {
			f.exec(`UPDATE storefront_carts SET created_at = NOW() - INTERVAL '3 minutes' WHERE tenant_id = $1 AND id = $2`, cart.ID)
		}
		res, err := f.svc.Checkout(ctx, f.tid, uuid.MustParse(cart.ID), CheckoutInput{Name: name, Phone: phone, Address: address})
		if err != nil {
			t.Fatal(err)
		}
		return f.count(`SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND order_number = $2 AND status_view = 'under_review'`, res.OrderNumber) == 1
	}
	if order("سارة علي", "شارع النيل، المعادي", "41.0.0.1", true) {
		t.Error("held for being fast only")
	}
	if order("ههههههه", "شارع النيل، الدقي", "41.0.0.2", false) {
		t.Error("held for the name only")
	}
	if !order("asdfgh", "شارع النيل، الزمالك", "41.0.0.3", true) {
		t.Error("fast with a random name must be held")
	}
	// Many buyers behind one address and browser, each with their own place.
	for i := range phonesOneVisitTest {
		if order("منى سمير", fmt.Sprintf("شارع رقم %d، مدينة نصر", i), "41.0.0.4", false) {
			t.Errorf("buyer %d behind a shared address was held", i)
		}
	}
	// The same, all sending to one written address: a script with a list of numbers.
	held := false
	for range phonesOneVisitTest {
		held = order("منى سمير", "شارع التحرير، عمارة 5", "41.0.0.5", false)
	}
	if !held {
		t.Error("one device, many numbers, one address must be held")
	}
}

const phonesOneVisitTest = 6 // one past orders.phonesOneVisit

// A wave of alike orders from new numbers is held for the merchant, with one bell for all of it.
func TestFloodIsHeld(t *testing.T) {
	f := newRecoveryStore(t)
	f.sells(t)
	f.exec(`UPDATE product_variants SET stock = 1000 WHERE tenant_id = $1`)
	ctx := context.Background()
	last := ""
	for i := range 32 {
		items, gov := []CartItem{{ProductID: f.prod.ID, Quantity: 1}}, "القاهرة"
		cart, err := f.svc.CreateCart(ctx, f.tid, CartPatch{Items: &items, Governorate: &gov})
		if err != nil {
			t.Fatal(err)
		}
		f.svc.setCartClient(ctx, f.tid, cart.ID, fmt.Sprintf("41.1.0.%d", i%11), "browser", true) // a few devices, each under the hourly phones sign
		f.exec(`UPDATE storefront_carts SET created_at = NOW() - INTERVAL '3 minutes' WHERE tenant_id = $1 AND id = $2`, cart.ID)
		res, err := f.svc.Checkout(ctx, f.tid, uuid.MustParse(cart.ID), CheckoutInput{Name: "منى سمير", Phone: fmt.Sprintf("0112234%04d", i), Address: fmt.Sprintf("شارع رقم %d، مدينة نصر", i)})
		if err != nil {
			t.Fatal(err)
		}
		last = res.OrderNumber
		if i == 28 && f.count(`SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND review IS NOT NULL`) != 0 {
			t.Fatal("held before the wave")
		}
	}
	if f.count(`SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND order_number = $2 AND status_view = 'under_review' AND review->>'flood' = 'true' AND review->>'releaseAt' IS NULL`, last) != 1 {
		t.Fatal("the wave's last order must wait for the merchant")
	}
	if n := f.count(`SELECT COUNT(*) FROM notifications WHERE tenant_id = $1 AND ref LIKE 'flood:%'`); n < 1 || n > 2 { // two when the hour turns
		t.Fatalf("flood bells %d", n)
	}
}

// A doubted order from a page with the picture check asks the buyer first; solving it lets the order
// go on, skipping it only holds the order.
func TestBuyerCheck(t *testing.T) {
	f := newRecoveryStore(t)
	f.sells(t)
	ctx := context.Background()
	for i, c := range []struct {
		check   orders.BuyerCheck
		suspect []string
		asked   bool
		held    int
	}{
		{check: orders.CheckAsk, asked: true},
		{check: orders.CheckPassed, held: 0},
		{check: orders.CheckSkipped, held: 1},
		{check: orders.CheckPassed, suspect: []string{"محاولات طلب كثيرة"}, held: 1}, // a strong sign stays
	} {
		items, gov := []CartItem{{ProductID: f.prod.ID, Quantity: 1}}, "القاهرة"
		cart, err := f.svc.CreateCart(ctx, f.tid, CartPatch{Items: &items, Governorate: &gov})
		if err != nil {
			t.Fatal(err)
		}
		f.svc.setCartClient(ctx, f.tid, cart.ID, "41.0.0.9", "browser", true)
		res, err := f.svc.Checkout(ctx, f.tid, uuid.MustParse(cart.ID), CheckoutInput{Name: "asdfgh", Phone: fmt.Sprintf("0111235%04d", i),
			Address: fmt.Sprintf("شارع النيل %d، الزمالك", i), Check: c.check, Suspect: c.suspect})
		if c.asked {
			if !errors.Is(err, orders.ErrCheckNeeded) {
				t.Fatalf("a doubted order must ask first: %v", err)
			}
			if f.count(`SELECT COUNT(*) FROM orders WHERE tenant_id = $1`) != 0 {
				t.Fatal("an order was saved before the check")
			}
			continue
		}
		if err != nil {
			t.Fatal(err)
		}
		if n := f.count(`SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND order_number = $2 AND status_view = 'under_review'`, res.OrderNumber); n != c.held {
			t.Errorf("%s %v: held %d, want %d", c.check, c.suspect, n, c.held)
		}
	}
}
