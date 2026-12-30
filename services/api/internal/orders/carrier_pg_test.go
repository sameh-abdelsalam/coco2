package orders

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/platform/testdb"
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
	if _, err := s.RunAction(ctx, tid, o.ID, "set_tracking", ActionInput{TrackingNumber: "T-1"}, actor); err == nil {
		t.Fatal("tracking number written before shipping")
	}
	o = run(t, s, tid, o.ID, "ship", ActionInput{Carrier: o.Carrier, CarrierLabel: o.CarrierLabel})
	if _, err := s.RunAction(ctx, tid, o.ID, "set_tracking", ActionInput{TrackingNumber: " "}, actor); err == nil {
		t.Fatal("empty tracking number accepted")
	}
	if o = run(t, s, tid, o.ID, "set_tracking", ActionInput{TrackingNumber: " T-1 "}); o.TrackingNumber != "T-1" || o.DeliveryStatus != "shipped" {
		t.Fatalf("tracking: %q %s", o.TrackingNumber, o.DeliveryStatus)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO carrier_shipments (tenant_id, order_id, carrier, tracking_number, status) VALUES ($1, coco_uuid($2), 'bosta', 'B-1', 'created')`, tid, o.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "set_tracking", ActionInput{TrackingNumber: "B-2"}, actor); err == nil {
		t.Fatal("the company's own number was replaced")
	}
	if o = run(t, s, tid, o.ID, "set_tracking", ActionInput{TrackingNumber: "B-1"}); o.TrackingNumber != "B-1" {
		t.Fatalf("company number: %q", o.TrackingNumber)
	}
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

// A linked company's delivery moves the order only for this very shipment and the exact cash due.
func TestDeliveredByCarrier(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 5)
	ctx := context.Background()
	o := newCodOrder(t, s, tid, "حقيبة", 1)
	report := func(tracking string, collected *money.Piasters) OrderView {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return s.DeliveredByCarrier(ctx, tx, tid, o.ID, tracking, collected)
		}); err != nil {
			t.Fatal(err)
		}
		v, err := s.Get(ctx, tid, o.ID)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	due, short := money.Piasters(25000), money.Piasters(20000)
	if v := report("T1", &due); v.DeliveryStatus != "new" {
		t.Fatalf("an order not shipped yet moved to %s", v.DeliveryStatus)
	}
	o = run(t, s, tid, o.ID, "confirm", ActionInput{})
	o = run(t, s, tid, o.ID, "process", ActionInput{})
	o = run(t, s, tid, o.ID, "ship", ActionInput{Carrier: "bosta", CarrierLabel: "بوسطة", TrackingNumber: "T1"})
	for name, v := range map[string]OrderView{"another shipment": report("T2", &due), "less cash": report("T1", &short), "no amount": report("T1", nil)} {
		if v.DeliveryStatus != "shipped" {
			t.Fatalf("%s moved the order to %s", name, v.DeliveryStatus)
		}
	}
	for range 2 { // a repeated report changes nothing
		if v := report("T1", &due); v.DeliveryStatus != "delivered" || v.MoneySummary.Collected != due || v.MoneySummary.DueOnDelivery != 0 {
			t.Fatalf("delivered: %s %+v", v.DeliveryStatus, v.MoneySummary)
		}
	}
}
