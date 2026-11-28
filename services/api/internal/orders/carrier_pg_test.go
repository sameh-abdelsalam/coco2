package orders

import (
	"context"
	"testing"

	"koko/services/api/internal/platform/testdb"
)

// Assigning a carrier is saved with a history line before shipping and refused after it (an empty
// one is refused); a printed waybill is logged.
func TestAssignCarrierAndLabel(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 5)
	o := newCodOrder(t, s, tid, "حقيبة", 1)
	ctx := context.Background()
	actor := Actor{Name: "المالك"}
	if _, err := s.RunAction(ctx, tid, o.ID, "assign_carrier", ActionInput{}, actor); err == nil {
		t.Fatal("empty carrier accepted")
	}
	o = run(t, s, tid, o.ID, "assign_carrier", ActionInput{Carrier: "courier:محمود", CarrierLabel: "محمود"})
	if o.Carrier != "courier:محمود" || o.CarrierLabel != "محمود" || o.DeliveryStatus != "new" {
		t.Fatalf("assign: %s %s %s", o.Carrier, o.CarrierLabel, o.DeliveryStatus)
	}
	o = run(t, s, tid, o.ID, "label_printed", ActionInput{})
	found := 0
	for _, e := range o.History {
		if e.Kind == "carrier" || e.Kind == "label" {
			found++
		}
	}
	if found != 2 {
		t.Fatalf("history lines: %d, want 2", found)
	}
	o = run(t, s, tid, o.ID, "confirm", ActionInput{})
	o = run(t, s, tid, o.ID, "process", ActionInput{})
	o = run(t, s, tid, o.ID, "ship", ActionInput{Carrier: o.Carrier, CarrierLabel: o.CarrierLabel})
	if _, err := s.RunAction(ctx, tid, o.ID, "assign_carrier", ActionInput{Carrier: "bosta", CarrierLabel: "بوسطة"}, actor); err == nil {
		t.Fatal("carrier changed after shipping")
	}
}
