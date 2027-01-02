package settings

import "testing"

func TestBadNumber(t *testing.T) {
	ok := []string{`{}`, `{"trustedRate": 90}`, `{"trustedRate": null}`, `{"sendResultHours": 1.5}`, `{"other": "x"}`}
	for _, s := range ok {
		if m := badNumber("confirmation", []byte(s)); m != "" {
			t.Errorf("%s refused: %s", s, m)
		}
	}
	bad := []string{`{"trustedRate": "90"}`, `{"trustedRate": 101}`, `{"trustedRate": -1}`, `{"trustedRate": 90.5}`, `{"trustedRate": 1e40}`}
	for _, s := range bad {
		if badNumber("confirmation", []byte(s)) == "" {
			t.Errorf("%s accepted", s)
		}
	}
	if badNumber("orderFlow", []byte(`{"rateWindowOrders": 0}`)) == "" {
		t.Error("a zero window accepted")
	}
	if badChoice("orderFlow", []byte(`{"platformRisky": "blok"}`)) == "" || badChoice("orderFlow", []byte(`{"platformRisky": 3}`)) == "" || badChoice("orderFlow", []byte(`{"platformRisky": "block"}`)) != "" {
		t.Error("platformRisky check")
	}
	for _, s := range []string{`{"bigOrders": "cal"}`, `{"riskyCustomers": 1}`, `{"whatsappEnabled": "yes"}`} {
		if badChoice("confirmation", []byte(s)) == "" {
			t.Errorf("%s accepted", s)
		}
	}
	if m := badChoice("confirmation", []byte(`{"bigOrders": "call", "riskyCustomers": "", "autoSend": false, "numberAge": null}`)); m != "" {
		t.Error("good choices refused:", m)
	}
	if badChoice("tracking", []byte(`{"purchaseAt": "never"}`)) == "" || badNumber("confirmation", []byte(`{"replyHours": 1.5}`)) == "" || badNumber("confirmation", []byte(`{"callAbove": 999.5}`)) != "" {
		t.Error("purchaseAt, replyHours or callAbove check")
	}
	if badNumber("store", []byte(`{"trustedRate": "x"}`)) != "" {
		t.Error("a section without number settings was checked")
	}
}
