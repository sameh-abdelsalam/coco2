package orders

import (
	"encoding/json"
	"os"
	"testing"
	"time"
)

// parityFixture is services/api/testdata/orders.json, exported from the dashboard by
// apps/admin-dashboard/scripts/export-order-fixtures.mjs. Inputs stay raw JSON here; the parity
// test (phase O1) decodes them into the order types.
type parityFixture struct {
	GeneratedAt time.Time         `json:"generatedAt"`
	Settings    json.RawMessage   `json:"settings"`
	ReturnCases []json.RawMessage `json:"returnCases"`
	Orders      []struct {
		Input    json.RawMessage `json:"input"`
		Expected struct {
			StatusView          string          `json:"statusView"`
			DeliveryStatusLabel string          `json:"deliveryStatusLabel"`
			PaymentStatus       string          `json:"paymentStatus"`
			PaymentStatusLabel  string          `json:"paymentStatusLabel"`
			PaidAmount          float64         `json:"paidAmount"`
			MoneySummary        json.RawMessage `json:"moneySummary"`
			NeedsActionReason   *string         `json:"needsActionReason"`
			WaitsForTransfer    bool            `json:"waitsForTransfer"`
			RefundDue           float64         `json:"refundDue"`
			Actions             []struct {
				ID       string  `json:"id"`
				Label    string  `json:"label"`
				Group    string  `json:"group"`
				Blocked  *string `json:"blocked"`
				NeedsPin bool    `json:"needsPin"`
			} `json:"actions"`
		} `json:"expected"`
	} `json:"orders"`
}

func loadParityFixture(t *testing.T) parityFixture {
	t.Helper()
	raw, err := os.ReadFile("../../testdata/orders.json")
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	var f parityFixture
	if err := json.Unmarshal(raw, &f); err != nil {
		t.Fatalf("decode fixture: %v", err)
	}
	return f
}

// The fixture must hold all 38 sample orders, each with its expected results.
func TestParityFixtureIsComplete(t *testing.T) {
	f := loadParityFixture(t)
	if f.GeneratedAt.IsZero() {
		t.Fatal("fixture has no generatedAt")
	}
	if len(f.Orders) != 38 {
		t.Fatalf("fixture has %d orders, want 38", len(f.Orders))
	}
	for i, o := range f.Orders {
		e := o.Expected
		if len(o.Input) == 0 || e.StatusView == "" || e.PaymentStatus == "" || len(e.MoneySummary) == 0 {
			t.Errorf("order %d is missing its input or expected results", i)
		}
		for _, a := range e.Actions {
			if a.ID == "" || a.Label == "" {
				t.Errorf("order %d has an action without id or label", i)
			}
		}
	}
}
