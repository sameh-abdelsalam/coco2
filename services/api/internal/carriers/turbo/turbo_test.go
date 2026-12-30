package turbo

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"coco/services/api/internal/carriers"
)

func TestAdapterAgainstLocalTurbo(t *testing.T) {
	var body map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body["authentication_key"] != "k" {
			_, _ = w.Write([]byte(`{"success":false,"message":"Invalid authentication key"}`))
			return
		}
		switch r.URL.Path {
		case "/search-order":
			_, _ = w.Write([]byte(`{"success":false,"message":"order not found"}`))
		case "/add-order":
			_, _ = w.Write([]byte(`{"success":true,"result":{"code":"TRB-100","bar_code":"TB123456","invoice_number":"OR-1"}}`))
		case "/get-status":
			_, _ = w.Write([]byte(`{"success":true,"result":{"status":"تم التسليم"}}`))
		case "/delete-order":
			_, _ = w.Write([]byte(`{"success":1}`))
		}
	}))
	defer srv.Close()
	a := New()
	a.Base = srv.URL
	ctx := context.Background()
	c := carriers.Credentials{"authKey": "k", "clientCode": "C1"}
	if err := a.Check(ctx, carriers.Credentials{"authKey": "x"}, "prod"); !errors.Is(err, carriers.ErrReconnect) {
		t.Fatalf("bad key = %v", err)
	}
	if err := a.Check(ctx, c, "prod"); err != nil {
		t.Fatalf("an unknown order is not a key problem: %v", err)
	}
	// A company that cannot be reached must fail the connect health check: an unverified key
	// must never be saved as working.
	unreachable := New()
	unreachable.Base = "http://127.0.0.1:1"
	if err := unreachable.Check(ctx, c, "prod"); err == nil {
		t.Fatal("a network failure must fail the check")
	}
	srv500 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer srv500.Close()
	broken := New()
	broken.Base = srv500.URL
	if err := broken.Check(ctx, c, "prod"); err == nil {
		t.Fatal("a server error must fail the check")
	}
	sh, err := a.Create(ctx, c, "prod", carriers.ShipmentRequest{OrderNumber: "OR-1", ReceiverName: "س", ReceiverPhone: "010", Governorate: "الجيزة", Zone: "الدقي", COD: carriers.Piasters(450)})
	if err != nil || sh.TrackingNumber != "TB123456" || body["amount_to_be_collected"].(float64) != 450 || body["government"] != "الجيزة" {
		t.Fatalf("create = %+v %v %v", sh, err, body)
	}
	got, err := a.Get(ctx, c, "prod", "TB123456")
	if err != nil || got.Status != carriers.Delivered {
		t.Fatalf("get = %+v %v", got, err)
	}
	if err := a.Cancel(ctx, c, "prod", "TB123456"); err != nil {
		t.Fatalf("cancel = %v", err)
	}
	if statusOf("لم يتم التسليم") != carriers.FailedAttempt || statusOf("مرتجع") != carriers.RTO {
		t.Fatal("status words")
	}
}

// A page instead of Turbo's answer, or an accepted order without its barcode, is not a refusal: the
// order may exist there, and a key was never checked.
func TestUnreadableAnswerIsNotARefusal(t *testing.T) {
	answer := "<html>maintenance</html>"
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(answer)) }))
	defer srv.Close()
	a := New()
	a.Base = srv.URL
	ctx := context.Background()
	c := carriers.Credentials{"authKey": "k", "clientCode": "C1"}
	if err := a.Check(ctx, c, "prod"); err == nil {
		t.Fatal("a page was taken as an accepted key")
	}
	for _, answer = range []string{answer, `{}`, `{"success":true,"result":{}}`} {
		if _, err := a.Create(ctx, c, "prod", carriers.ShipmentRequest{OrderNumber: "OR-1"}); !carriers.Retryable(err) {
			t.Fatalf("%s = %v", answer, err)
		}
	}
	for in, want := range map[string]carriers.Status{"Undelivered": carriers.FailedAttempt, "لم يتم التوصيل": carriers.FailedAttempt, "تم التوصيل": carriers.Delivered} {
		if got := statusOf(in); got != want {
			t.Fatalf("%s = %s", in, got)
		}
	}
	if statusOf("سيتم التسليم غدًا") == carriers.Delivered {
		t.Fatal("a delivery to come was read as done")
	}
}
