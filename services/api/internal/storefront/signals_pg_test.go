package storefront

import (
	"context"
	"fmt"
	"testing"

	"github.com/google/uuid"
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
		f.svc.setCartClient(ctx, f.tid, cart.ID, ip, "browser")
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
