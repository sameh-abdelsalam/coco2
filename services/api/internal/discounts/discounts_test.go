package discounts

import (
	"encoding/json"
	"testing"

	"coco/services/api/internal/platform/money"
)

func TestDiscountStateAndAmount(t *testing.T) {
	today := "2026-11-25"
	min500 := money.FromEGP(500)
	max10 := 10

	d := Discount{Code: "EID50", Type: "fixed", Value: money.FromEGP(50), MinSubtotal: &min500, MaxUses: &max10, Used: 2, Active: true, StartsAt: "2026-11-01", EndsAt: "2026-12-31"}
	if got := StateOf(d, today); got != "active" {
		t.Fatalf("StateOf = %s, want active", got)
	}
	if msg := BlockedReason(d, money.FromEGP(400), today); msg != "الكوبون EID50 للطلبات من 500 ج.م فأكثر." {
		t.Fatalf("unexpected blocked reason %q", msg)
	}
	if got := Amount(d, money.FromEGP(600)); got != money.FromEGP(50) {
		t.Fatalf("Amount = %v, want 50 EGP", got)
	}

	// Math.round(355 * 10 / 100) = 36 in the dashboard.
	pct := Discount{Code: "P10", Type: "percent", Value: money.FromEGP(10), Active: true}
	if got := Amount(pct, money.FromEGP(355)); got != money.FromEGP(36) {
		t.Fatalf("percent Amount = %v, want 36 EGP", got)
	}
	if got := Amount(Discount{Type: "fixed", Value: money.FromEGP(500)}, money.FromEGP(200)); got != money.FromEGP(200) {
		t.Fatalf("fixed discount must not exceed the subtotal, got %v", got)
	}
}

func TestDiscountValidateAndJSON(t *testing.T) {
	maxUses := 1
	errs := Validate(Discount{Code: "eid 50", Type: "percent", Value: money.FromEGP(120), MaxUses: &maxUses}, 3)
	for _, field := range []string{"code", "value", "maxUses"} {
		if errs[field] == "" {
			t.Errorf("expected an error on %s, got %v", field, errs)
		}
	}
	if errs := Validate(Discount{Code: "eid-50", Type: "fixed", Value: money.FromEGP(50)}, 0); len(errs) != 0 {
		t.Fatalf("valid code rejected: %v", errs)
	}

	var d Discount
	if err := json.Unmarshal([]byte(`{"code":"X","type":"percent","value":12.5,"minSubtotal":300,"used":0,"active":true}`), &d); err != nil {
		t.Fatal(err)
	}
	if d.Value != 1250 || *d.MinSubtotal != 30000 {
		t.Fatalf("pounds not read as hundredths: %+v", d)
	}
	out, _ := json.Marshal(d)
	if string(out) != `{"id":"","number":"","code":"X","type":"percent","value":12.5,"minSubtotal":300,"used":0,"active":true,"showInStore":false}` {
		t.Fatalf("unexpected JSON %s", out)
	}
}

func TestNormalizeCodeArabicDigits(t *testing.T) {
	if got := NormalizeCode(" save١٠ "); got != "SAVE10" {
		t.Fatalf("NormalizeCode = %q, want SAVE10", got)
	}
}

func TestDiscountValidateRejectsDeadCodes(t *testing.T) {
	neg, zero := money.Piasters(-100), 0
	errs := Validate(Discount{Code: "EID", Type: "fixed", Value: money.FromEGP(10),
		MinSubtotal: &neg, MaxUses: &zero, StartsAt: "2026-13-01", EndsAt: "2026-01-01"}, 0)
	for _, field := range []string{"minSubtotal", "maxUses", "startsAt"} {
		if errs[field] == "" {
			t.Errorf("expected an error on %s, got %v", field, errs)
		}
	}
	errs = Validate(Discount{Code: "EID", Type: "fixed", Value: money.FromEGP(10),
		StartsAt: "2026-02-01", EndsAt: "2026-01-01"}, 0)
	if errs["endsAt"] == "" {
		t.Errorf("end before start accepted: %v", errs)
	}
}
