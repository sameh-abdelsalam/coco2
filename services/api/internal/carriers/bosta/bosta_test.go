package bosta

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"coco/services/api/internal/carriers"
)

// A local server plays Bosta with the answers its OpenAPI file shows.
func TestAdapterAgainstLocalBosta(t *testing.T) {
	var gotAuth string
	var created map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		if gotAuth != "key-1" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch {
		case r.Method == "GET" && r.URL.Path == "/users/fullData":
			_, _ = w.Write([]byte(`{"success":true}`))
		case r.Method == "POST" && r.URL.Path == "/deliveries":
			_ = json.NewDecoder(r.Body).Decode(&created)
			if created["receiver"].(map[string]any)["phone"] == "" {
				w.WriteHeader(http.StatusBadRequest)
				_, _ = w.Write([]byte(`{"message":"phone is required"}`))
				return
			}
			_, _ = w.Write([]byte(`{"success":true,"data":{"trackingNumber":"5108002","state":{"code":10,"value":"Pickup requested"}}}`))
		case r.Method == "GET" && r.URL.Path == "/deliveries/business/5108002":
			_, _ = w.Write([]byte(`{"data":{"trackingNumber":"5108002","cod":1250.5,"state":{"code":30,"value":"In transit between Hubs"}}}`))
		case r.Method == "DELETE" && r.URL.Path == "/deliveries/business/5108002/terminate":
			_, _ = w.Write([]byte(`{"success":true}`))
		case r.Method == "POST" && r.URL.Path == "/deliveries/mass-awb":
			_, _ = w.Write([]byte(`{"data":"` + base64.StdEncoding.EncodeToString([]byte("%PDF-1")) + `"}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()
	a := New()
	a.Base = srv.URL
	ctx := context.Background()
	good := carriers.Credentials{"apiKey": "key-1"}

	if err := a.Check(ctx, carriers.Credentials{"apiKey": "bad"}, "prod"); !errors.Is(err, carriers.ErrReconnect) {
		t.Fatalf("bad key = %v", err)
	}
	if err := a.Check(ctx, good, "prod"); err != nil || gotAuth != "key-1" {
		t.Fatalf("check = %v, auth %q (raw key, no Bearer)", err, gotAuth)
	}
	if _, err := a.Create(ctx, good, "prod", carriers.ShipmentRequest{OrderNumber: "OR-1", ReceiverName: "مريم عاطف"}); !errors.Is(err, carriers.ErrRejected) || carriers.Retryable(err) {
		t.Fatalf("refused create = %v", err)
	}
	if _, err := a.Create(ctx, good, "prod", carriers.ShipmentRequest{OrderNumber: "OR-1", ReceiverPhone: "010", COD: carriers.Piasters(30000.01)}); !errors.Is(err, carriers.ErrRejected) {
		t.Fatal("cash above 30,000 must be refused before calling Bosta")
	}
	sh, err := a.Create(ctx, good, "prod", carriers.ShipmentRequest{OrderNumber: "OR-1", ReceiverName: "مريم عاطف", ReceiverPhone: "01000000000", COD: carriers.Piasters(1250.5), City: "Helwan", Address: "x"})
	if err != nil || sh.TrackingNumber != "5108002" || sh.Status != carriers.Created || len(sh.Raw) == 0 {
		t.Fatalf("create = %+v %v", sh, err)
	}
	if created["cod"].(float64) != 1250.5 || created["uniqueBusinessReference"] != "OR-1" {
		t.Fatalf("create body = %v", created)
	}
	got, err := a.Get(ctx, good, "prod", "5108002")
	if err != nil || got.Status != carriers.InTransit || got.COD != 125050 {
		t.Fatalf("get = %+v %v", got, err)
	}
	if err := a.Cancel(ctx, good, "prod", "5108002"); err != nil {
		t.Fatalf("cancel = %v", err)
	}
	pdf, format, err := a.Label(ctx, good, "prod", []string{"5108002"})
	if err != nil || format != "pdf" || string(pdf) != "%PDF-1" {
		t.Fatalf("label = %q %s %v", pdf, format, err)
	}
}

func TestWebhookAndStates(t *testing.T) {
	tr, ev, err := ParseWebhook([]byte(`{"trackingNumber":"5108002","state":47,"exceptionReason":"العميل لا يرد","numberOfAttempts":2}`))
	if err != nil || tr != "5108002" || ev.Status != carriers.OnHold || ev.Attempts != 2 || ev.Reason == "" {
		t.Fatalf("exception webhook = %s %+v %v", tr, ev, err)
	}
	_, ev, _ = ParseWebhook([]byte(`{"trackingNumber":"5108002","state":45,"cod":500}`))
	if ev.Status != carriers.Delivered {
		t.Fatalf("a webhook with cod is the delivered state, got %s", ev.Status)
	}
	if _, ev, _ = ParseWebhook([]byte(`{"trackingNumber":"5108002","state":46,"cod":0}`)); ev.Status != carriers.Unknown {
		t.Fatalf("an unknown state with no cash is not a delivery, got %s", ev.Status)
	}
	if _, _, err := ParseWebhook([]byte(`{}`)); err == nil {
		t.Fatal("a body without a tracking number must be refused")
	}
	if statusOf(99, "Not delivered") == carriers.Delivered || statusOf(99, "Undelivered - returned to business") != carriers.Returned {
		t.Fatal("a not-delivered state must never read as delivered")
	}
	if statusOf(99, "Returned to business").Restocks() != true || statusOf(99, "Something new") != carriers.Unknown {
		t.Fatal("named final states and unknown codes")
	}
}

func TestResolveFromBostaLists(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/cities":
			_, _ = w.Write([]byte(`{"data":[{"_id":"c1","name":"Cairo","nameAr":"القاهرة"},{"_id":"c2","name":"Alexandria","nameAr":"الإسكندرية"}]}`))
		case "/cities/c1/districts":
			_, _ = w.Write([]byte(`{"data":[{"zoneId":"z1","zoneOtherName":"القاهره الجديده","districtId":"d1","districtOtherName":"التجمع الاول - الحي 10","dropOffAvailability":true},{"zoneId":"z2","zoneOtherName":"مدينة نصر","districtId":"d2","districtOtherName":"مدينة نصر","dropOffAvailability":true}]}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()
	a := New()
	a.Base = srv.URL
	ctx := context.Background()
	c := carriers.Credentials{"apiKey": "k"}
	city, zone, district, err := a.Resolve(ctx, c, "القاهره", "مدينه نصر")
	if err != nil || city != "Cairo" || zone != "z2" || district != "d2" {
		t.Fatalf("exact = %s %s %s %v", city, zone, district, err)
	}
	if _, _, d, err := a.Resolve(ctx, c, "القاهرة", "التجمع الأول"); err != nil || d != "d1" {
		t.Fatalf("partial = %s %v", d, err)
	}
	if _, _, _, err := a.Resolve(ctx, c, "أسوان", "x"); !errors.Is(err, carriers.ErrRejected) {
		t.Fatalf("unknown governorate = %v", err)
	}
	if _, _, _, err := a.Resolve(ctx, c, "القاهرة", "منطقة غير موجودة"); !errors.Is(err, carriers.ErrRejected) {
		t.Fatalf("unknown area = %v", err)
	}
}
