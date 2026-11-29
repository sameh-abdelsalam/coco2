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

// A store courier ships an order: the cash to collect is held by the courier (holder type
// courier), with no company fees and no account charge, and delivery marks it held.
func TestShipToCourier(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 5)
	o := newCodOrder(t, s, tid, "حقيبة", 1)
	o = run(t, s, tid, o.ID, "confirm", ActionInput{})
	o = run(t, s, tid, o.ID, "process", ActionInput{})
	o = run(t, s, tid, o.ID, "ship", ActionInput{Carrier: "courier:محمود", CarrierLabel: "محمود"})
	if o.Carrier != "courier:محمود" || o.DeliveryStatus != "shipped" {
		t.Fatalf("ship: %s %s", o.Carrier, o.DeliveryStatus)
	}
	var holder, kind, status string
	var amount, fees int64
	q := `SELECT holder, holder_type, status, amount_piasters, fees_piasters FROM collections WHERE tenant_id = $1 AND order_id = $2::uuid`
	if err := pool.QueryRow(context.Background(), q, tid, o.ID).Scan(&holder, &kind, &status, &amount, &fees); err != nil {
		t.Fatal(err)
	}
	if holder != "محمود" || kind != "courier" || status != "out_for_delivery" || amount != 25000 || fees != 0 {
		t.Fatalf("collection: %s %s %s %d %d", holder, kind, status, amount, fees)
	}
	run(t, s, tid, o.ID, "deliver", ActionInput{})
	if err := pool.QueryRow(context.Background(), q, tid, o.ID).Scan(&holder, &kind, &status, &amount, &fees); err != nil {
		t.Fatal(err)
	}
	if status != "held" {
		t.Fatalf("after delivery: %s", status)
	}
}
