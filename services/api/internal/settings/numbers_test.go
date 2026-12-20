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
	if badNumber("store", []byte(`{"trustedRate": "x"}`)) != "" {
		t.Error("a section without number settings was checked")
	}
}
