package orders

import (
	"encoding/json"
	"testing"

	"coco/services/api/internal/platform/money"
)

// The Go rules must give, for each of the 38 sample orders, exactly what the dashboard engine
// gives (testdata/orders.json): shown status, payment status, money summary, needs-action reason,
// refund due and the allowed actions in order with their block reason and PIN flag.
func TestParityWithDashboard(t *testing.T) {
	f := loadParityFixture(t)
	var cases []ReturnCaseMoney
	for _, raw := range f.ReturnCases {
		var c ReturnCaseMoney
		if err := json.Unmarshal(raw, &c); err != nil {
			t.Fatalf("decode return case: %v", err)
		}
		cases = append(cases, c)
	}
	// WhatsApp is not linked in the dashboard's sample data (WHATSAPP_CONNECTED = false).
	ctx := RuleContext{WhatsAppReady: false, ReturnCases: cases}

	for _, fo := range f.Orders {
		var in FullOrder
		if err := json.Unmarshal(fo.Input, &in); err != nil {
			t.Fatalf("decode order: %v", err)
		}
		o, _ := withAction(in, ctx)
		e := fo.Expected
		t.Run(o.OrderNumber, func(t *testing.T) {
			check := func(field string, got, want any) {
				t.Helper()
				if got != want {
					t.Errorf("%s: got %v, want %v", field, got, want)
				}
			}
			check("statusView", o.StatusView, e.StatusView)
			check("deliveryStatusLabel", o.DeliveryStatusLabel, e.DeliveryStatusLabel)
			check("paymentStatus", o.PaymentStatus, e.PaymentStatus)
			check("paymentStatusLabel", o.PaymentStatusLabel, e.PaymentStatusLabel)
			check("paidAmount", o.PaidAmount, money.FromEGP(e.PaidAmount))
			check("waitsForTransfer", WaitsForTransfer(o), e.WaitsForTransfer)
			check("refundDue", RefundDue(o, ctx), money.FromEGP(e.RefundDue))

			wantReason := ""
			if e.NeedsActionReason != nil {
				wantReason = *e.NeedsActionReason
			}
			check("needsActionReason", NeedsActionReason(o, ctx), wantReason)

			var wantSummary MoneySummaryResult
			if err := json.Unmarshal(e.MoneySummary, &wantSummary); err != nil {
				t.Fatalf("decode money summary: %v", err)
			}
			check("moneySummary", MoneySummary(o), wantSummary)

			got := AvailableActions(o, ctx)
			if len(got) != len(e.Actions) {
				t.Fatalf("actions: got %d %v, want %d", len(got), ids(got), len(e.Actions))
			}
			for i, want := range e.Actions {
				g := got[i]
				check("action id", g.ID, want.ID)
				check("action label", g.Label, want.Label)
				check("action group", g.Group, want.Group)
				check("action needsPin", g.NeedsPin, want.NeedsPin)
				check("action blocked", deref(g.Blocked), deref(want.Blocked))
			}
		})
	}
}

func ids(a []AvailableAction) []string {
	out := make([]string, len(a))
	for i, x := range a {
		out[i] = x.ID
	}
	return out
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}
