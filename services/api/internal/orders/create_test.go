package orders

import "testing"

// Validate is the one gate every saved order passes (the dashboard's create page, a store
// checkout, an exchange, a resend, the dashboard's edit page), so an amount that cannot be money
// must be refused here: a quantity or price that does not fit in money.Piasters would silently
// wrap every amount of the order.
func TestValidateRefusesAmountsThatDoNotFit(t *testing.T) {
	base := CreateRequest{
		CustomerName: "منى أحمد", CustomerPhone: "01012345678", CustomerGovernorate: "القاهرة",
		CustomerAddress: "شارع التحرير، الدقي", Carrier: "bosta", PaymentPlan: "cod",
		Items: []OrderItem{{Name: "حقيبة", Quantity: 2, UnitPrice: 20000}},
	}
	if e := base.Validate(); len(e) != 0 {
		t.Fatalf("a sane request is refused: %v", e)
	}

	// One line whose amount overflows: 9e18 piasters x 4 pieces does not fit.
	huge := base
	huge.Items = []OrderItem{{Name: "حقيبة", Quantity: 4, UnitPrice: 9_000_000_000_000_000_000}}
	if e := huge.Validate(); e["products"] == "" {
		t.Errorf("a line amount that does not fit must be a products error, got %v", e)
	}

	// Lines that each fit but whose sum does not: 4e18 x 3 = 12e18 piasters.
	sum := base
	sum.Items = []OrderItem{
		{Name: "أ", Quantity: 1, UnitPrice: 4_000_000_000_000_000_000},
		{Name: "ب", Quantity: 1, UnitPrice: 4_000_000_000_000_000_000},
		{Name: "ج", Quantity: 1, UnitPrice: 4_000_000_000_000_000_000},
	}
	if e := sum.Validate(); e["products"] == "" {
		t.Errorf("a subtotal that does not fit must be a products error, got %v", e)
	}

	// The basics the same check re-reads stay refused too.
	bad := base
	bad.Items = []OrderItem{{Name: "حقيبة", Quantity: 0, UnitPrice: 20000}}
	if e := bad.Validate(); e["products"] == "" {
		t.Errorf("a zero quantity must stay a products error, got %v", e)
	}
}
