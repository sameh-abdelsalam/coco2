package billing

import "testing"

func TestWindowFor(t *testing.T) {
	if windowFor("fawry") != CashWindow || windowFor("aman") != CashWindow || windowFor("card") != InstantWindow || windowFor("wallet") != InstantWindow {
		t.Fatal("wrong window")
	}
}
