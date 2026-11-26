package returns

import "testing"

func TestCustomerBalanceAndMoneyStatus(t *testing.T) {
	c := ReturnCase{PaidByCustomer: 300, CustomerShare: 50, Surcharge: 20}
	bal := CustomerBalance(c)
	if bal != 230 {
		t.Fatalf("balance = %v, want 230", bal)
	}
	if st := DefaultMoneyStatus(bal); st != "refund_pending" {
		t.Fatalf("status = %s, want refund_pending", st)
	}
	if PayerShare("half", 50, 0) != 25 {
		t.Fatal("half share failed")
	}
}
