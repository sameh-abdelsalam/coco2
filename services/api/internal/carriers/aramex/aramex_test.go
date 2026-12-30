package aramex

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"coco/services/api/internal/carriers"
)

func TestAdapterAgainstLocalAramex(t *testing.T) {
	var body map[string]any
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/label.pdf" {
			_, _ = w.Write([]byte("%PDF-1"))
			return
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		ci := body["ClientInfo"].(map[string]any)
		if ci["Password"] != "p" {
			_, _ = w.Write([]byte(`{"HasErrors":true,"Notifications":[{"Code":"ERR01","Message":"Invalid user name or password"}]}`))
			return
		}
		switch r.URL.Path {
		case "/Tracking/Service_1_0.svc/json/TrackShipments":
			_, _ = w.Write([]byte(`{"HasErrors":false,"TrackingResults":[{"Key":"44556677","Value":[{"UpdateCode":"SH005","UpdateDescription":"Delivered"}]}]}`))
		case "/Shipping/Service_1_0.svc/json/CreateShipments":
			_, _ = w.Write([]byte(`{"HasErrors":false,"Shipments":[{"ID":"44556677","HasErrors":false,"ShipmentLabel":{"LabelURL":"` + srv.URL + `/label.pdf"}}]}`))
		case "/Shipping/Service_1_0.svc/json/PrintLabel":
			_, _ = w.Write([]byte(`{"HasErrors":false,"ShipmentLabel":{"LabelURL":"` + srv.URL + `/label.pdf"}}`))
		}
	}))
	defer srv.Close()
	a := New()
	a.Base = map[string]string{"prod": srv.URL, "test": srv.URL}
	a.labels = nil // the local server is plain http on loopback; the public-only client is for production
	ctx := context.Background()
	c := carriers.Credentials{"username": "u", "password": "p", "accountNumber": "1", "accountPin": "2", "accountEntity": "CAI"}
	if err := a.Check(ctx, carriers.Credentials{"password": "x"}, "prod"); !errors.Is(err, carriers.ErrReconnect) {
		t.Fatalf("bad password = %v", err)
	}
	if err := a.Check(ctx, c, "prod"); err != nil {
		t.Fatal(err)
	}
	sh, err := a.Create(ctx, c, "prod", carriers.ShipmentRequest{OrderNumber: "OR-1", ReceiverName: "س", ReceiverPhone: "010", COD: carriers.Piasters(300)})
	if err != nil || sh.TrackingNumber != "44556677" || string(sh.Label) != "%PDF-1" {
		t.Fatalf("create = %+v %v", sh, err)
	}
	d := body["Shipments"].([]any)[0].(map[string]any)["Details"].(map[string]any)
	if d["Services"] != "CODS" || d["CashOnDeliveryAmount"].(map[string]any)["Value"].(float64) != 300 {
		t.Fatalf("cod details = %v", d)
	}
	got, err := a.Get(ctx, c, "prod", "44556677")
	if err != nil || got.Status != carriers.Delivered {
		t.Fatalf("get = %+v %v", got, err)
	}
	if pdf, _, err := a.Label(ctx, c, "prod", []string{"44556677"}); err != nil || string(pdf) != "%PDF-1" {
		t.Fatalf("label = %q %v", pdf, err)
	}
	if err := a.Cancel(ctx, c, "prod", "1"); !errors.Is(err, carriers.ErrUnsupported) {
		t.Fatal("Aramex has no API cancel")
	}
	// A number with no error of its own is a shipment; an answer with nothing in it is unknown.
	answer := `{"HasErrors":true,"Notifications":[{"Code":"W1","Message":"label later"}],"Shipments":[{"ID":"9911","HasErrors":false}]}`
	odd := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(answer)) }))
	defer odd.Close()
	a.Base = map[string]string{"prod": odd.URL}
	if sh, err := a.Create(ctx, c, "prod", carriers.ShipmentRequest{OrderNumber: "OR-2"}); err != nil || sh.TrackingNumber != "9911" {
		t.Fatalf("created with a note = %+v %v", sh, err)
	}
	answer = `{}`
	if _, err := a.Create(ctx, c, "prod", carriers.ShipmentRequest{OrderNumber: "OR-2"}); !carriers.Retryable(err) {
		t.Fatalf("empty answer = %v", err)
	}
	if statusOf("Not Delivered - Consignee not available") != carriers.FailedAttempt || statusOf("Returned to Shipper") != carriers.Returned {
		t.Fatal("status words")
	}
}

// The label link comes from Aramex's answer: a plain-http or private link is never fetched.
func TestLabelLinkMustBeHTTPS(t *testing.T) {
	a := New()
	if _, err := a.download(context.Background(), "http://127.0.0.1:8090/label.pdf"); err == nil {
		t.Fatal("a non-https label link was fetched")
	}
}
