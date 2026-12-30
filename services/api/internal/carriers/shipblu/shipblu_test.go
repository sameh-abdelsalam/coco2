package shipblu

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"coco/services/api/internal/carriers"
)

func TestAdapterAgainstLocalShipBlu(t *testing.T) {
	var body map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Api-Key k1" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch {
		case r.URL.Path == "/merchants/":
			_, _ = w.Write([]byte(`{"count":1,"results":[{"id":1,"name":"x"}]}`))
		case r.URL.Path == "/governorates/":
			_, _ = w.Write([]byte(`[{"id":2,"name":"New Cairo","name_ar":"القاهرة الجديدة"},{"id":1,"name":"Cairo","name_ar":"القاهرة"}]`))
		case r.URL.Path == "/governorates/1/cities/":
			_, _ = w.Write([]byte(`[{"id":6,"name":"East Nasr City","name_ar":"شرق مدينة نصر"},{"id":7,"name":"Nasr City","name_ar":"مدينة نصر"}]`))
		case r.URL.Path == "/cities/6/zones/":
			_, _ = w.Write([]byte(`[{"id":60,"name":"Zone 9","name_ar":"الحي التاسع"}]`))
		case r.URL.Path == "/cities/7/zones/":
			_, _ = w.Write([]byte(`[{"id":70,"name":"Zone 1","name_ar":"الحي الأول"}]`))
		case r.Method == "POST" && r.URL.Path == "/delivery-orders/":
			_ = json.NewDecoder(r.Body).Decode(&body)
			_, _ = w.Write([]byte(`{"id":14710,"tracking_number":"311594164636","status":"created"}`))
		case r.URL.Path == "/delivery-orders/":
			_, _ = w.Write([]byte(`{"results":[{"tracking_number":"311594164636","status":"out_for_delivery","cash_amount":250.5}]}`))
		case r.URL.Path == "/orders/shipping-label/":
			w.Header().Set("Content-Type", "application/pdf")
			_, _ = w.Write([]byte("%PDF-1"))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()
	a := New()
	a.Base = srv.URL
	ctx := context.Background()
	c := carriers.Credentials{"apiKey": "k1"}
	if err := a.Check(ctx, carriers.Credentials{"apiKey": "x"}, "prod"); !errors.Is(err, carriers.ErrReconnect) {
		t.Fatalf("bad key = %v", err)
	}
	if err := a.Check(ctx, c, "prod"); err != nil {
		t.Fatal(err)
	}
	_, zone, _, err := a.Resolve(ctx, c, "القاهره", "مدينه نصر") // the exact names, though longer ones come first
	if err != nil || zone != "70" {
		t.Fatalf("resolve = %s %v", zone, err)
	}
	if _, _, _, err := a.Resolve(ctx, c, "أسوان", "x"); !errors.Is(err, carriers.ErrRejected) {
		t.Fatalf("unknown governorate = %v", err)
	}
	sh, err := a.Create(ctx, c, "prod", carriers.ShipmentRequest{OrderNumber: "OR-1", ReceiverName: "س", ReceiverPhone: "010", Zone: zone, COD: carriers.Piasters(250.5)})
	if err != nil || sh.TrackingNumber != "311594164636" || sh.Status != carriers.Created {
		t.Fatalf("create = %+v %v", sh, err)
	}
	if body["cash_amount"].(float64) != 250.5 || body["merchant_order_reference"] != "OR-1" {
		t.Fatalf("body = %v", body)
	}
	if _, err := a.Create(ctx, c, "prod", carriers.ShipmentRequest{Zone: "70", COD: carriers.Piasters(10000.01)}); !errors.Is(err, carriers.ErrRejected) {
		t.Fatal("cash above 10,000 must be refused")
	}
	got, err := a.Get(ctx, c, "prod", "311594164636")
	if err != nil || got.Status != carriers.OutForDelivery || got.COD != 25050 {
		t.Fatalf("get = %+v %v", got, err)
	}
	if err := a.Cancel(ctx, c, "prod", "1"); !errors.Is(err, carriers.ErrUnsupported) {
		t.Fatal("ShipBlu cancel is from its dashboard only")
	}
	pdf, f, err := a.Label(ctx, c, "prod", []string{"311594164636"})
	if err != nil || f != "pdf" || string(pdf) != "%PDF-1" {
		t.Fatalf("label = %q %s %v", pdf, f, err)
	}
	if len(States) != 17 || statusOf("delivery attempted") != carriers.FailedAttempt {
		t.Fatal("all 17 documented statuses, any casing")
	}
}
