package integrations

import "testing"

// The number a customer transfers to is stored in English digits, however it was typed.
func TestLatinDigits(t *testing.T) {
	s := IntegrationSettings{Accounts: []string{"٠١٠١٢٣٤٥٦٧٨", "shop@instapay"}, Couriers: []Courier{{Name: "علي", Phone: "٠١١١٢٣٤٥٦٧٨"}}, ContactPhone: "٠١٢"}
	s.latinDigits()
	if s.Accounts[0] != "01012345678" || s.Accounts[1] != "shop@instapay" || s.Couriers[0].Phone != "01112345678" || s.ContactPhone != "012" {
		t.Fatalf("%+v", s)
	}
}
