package mylerz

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

func TestAdapterAgainstLocalMylerz(t *testing.T) {
	var sent []map[string]any
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/token" {
			_ = r.ParseForm()
			if r.Form.Get("password") != "p" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			_, _ = w.Write([]byte(`{"access_token":"tok"}`))
			return
		}
		if r.Header.Get("Authorization") != "Bearer tok" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch r.URL.Path {
		case "/api/Orders/GetWarehouses":
			_, _ = w.Write([]byte(`{"Value":[],"IsErrorState":false}`))
		case "/api/Orders/AddOrders":
			_ = json.NewDecoder(r.Body).Decode(&sent)
			_, _ = w.Write([]byte(`{"Value":{"Packages":[{"BarCode":"12345678901234","Status":"New"}]},"IsErrorState":false}`))
		case "/api/packages/GetPackageStatus":
			_, _ = w.Write([]byte(`{"Value":{"BarCode":"12345678901234","StatusName":"Out For Delivery"},"IsErrorState":false}`))
		case "/api/packages/CancelPackage":
			_, _ = w.Write([]byte(`{"Value":[{"Barcode":"12345678901234","IsChanged":false,"ErrorMessage":"already picked"}],"IsErrorState":false}`))
		case "/api/packages/GetAWB":
			_, _ = w.Write([]byte(`{"Value":"` + base64.StdEncoding.EncodeToString([]byte("%PDF-1")) + `","IsErrorState":false}`))
		}
	}))
	defer srv.Close()
	a := &Adapter{HTTP: srv.Client()}
	ctx := context.Background()
	c := carriers.Credentials{"host": srv.URL, "username": "u", "password": "p", "warehouse": "Main"}
	if err := a.Check(ctx, carriers.Credentials{"host": srv.URL, "username": "u", "password": "x"}, "prod"); !errors.Is(err, carriers.ErrReconnect) {
		t.Fatalf("bad password = %v", err)
	}
	if err := a.Check(ctx, carriers.Credentials{"host": "http://plain"}, "prod"); !errors.Is(err, carriers.ErrRejected) {
		t.Fatal("a host without https must be refused")
	}
	if err := a.Check(ctx, c, "prod"); err != nil {
		t.Fatal(err)
	}
	sh, err := a.Create(ctx, c, "prod", carriers.ShipmentRequest{OrderNumber: "OR-1", ReceiverName: "س", ReceiverPhone: "010", COD: carriers.Piasters(99.5), Items: 2})
	if err != nil || sh.TrackingNumber != "12345678901234" {
		t.Fatalf("create = %+v %v", sh, err)
	}
	if sent[0]["COD_Value"] != "99.50" || sent[0]["Payment_Type"] != "COD" || sent[0]["WarehouseName"] != "Main" {
		t.Fatalf("order = %v", sent[0])
	}
	got, err := a.Get(ctx, c, "prod", sh.TrackingNumber)
	if err != nil || got.Status != carriers.OutForDelivery {
		t.Fatalf("get = %+v %v", got, err)
	}
	if err := a.Cancel(ctx, c, "prod", sh.TrackingNumber); !errors.Is(err, carriers.ErrRejected) {
		t.Fatalf("cancel after pickup = %v", err)
	}
	pdf, _, err := a.Label(ctx, c, "prod", []string{sh.TrackingNumber})
	if err != nil || string(pdf) != "%PDF-1" {
		t.Fatalf("label = %q %v", pdf, err)
	}
	for in, want := range map[string]carriers.Status{"Delivered": carriers.Delivered, "Delivery Failed": carriers.FailedAttempt, "Returned to shipper": carriers.Returned, "Undelivered": carriers.FailedAttempt,
		"Not Delivered": carriers.FailedAttempt, "Delivery Exception": carriers.FailedAttempt, "Delivery Scheduled": carriers.Unknown} {
		if got := statusOf(in); got != want {
			t.Fatalf("%s = %s", in, got)
		}
	}
}

// The merchant types the host: one that leads to the platform's own machine is never reached.
func TestPrivateHostRefused(t *testing.T) {
	reached := false
	srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { reached = true }))
	defer srv.Close()
	res, err := New().HTTP.Get(srv.URL)
	if err == nil {
		res.Body.Close()
	}
	if err == nil || reached {
		t.Fatalf("a private address was reached (error %v)", err)
	}
}

// An answer with neither a barcode nor a refusal is unknown: the order may exist there.
func TestCreateWithoutAnAnswerIsNotARefusal(t *testing.T) {
	answer := ""
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/token" {
			_, _ = w.Write([]byte(`{"access_token":"tok"}`))
			return
		}
		_, _ = w.Write([]byte(answer))
	}))
	defer srv.Close()
	a := &Adapter{HTTP: srv.Client()}
	c := carriers.Credentials{"host": srv.URL, "username": "u", "password": "p"}
	for in, lost := range map[string]bool{"<html>": true, `{"Value":null}`: true, `{"Value":{"Packages":[{"ErrorMessage":"wrong area"}]}}`: false} {
		answer = in
		if _, err := a.Create(context.Background(), c, "prod", carriers.ShipmentRequest{OrderNumber: "OR-1"}); err == nil || carriers.Retryable(err) != lost {
			t.Fatalf("%s = %v", in, err)
		}
	}
}
