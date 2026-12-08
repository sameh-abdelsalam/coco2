package returns

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	"koko/services/api/internal/platform/httpx"
)

// Every answer carries the server's balance; a balance sent back in is accepted and never trusted.
func TestCaseBalanceJSON(t *testing.T) {
	out, err := json.Marshal(ReturnCase{PaidByCustomer: 50000, CustomerShare: 5000, Surcharge: 1000, Balance: 1})
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Contains(out, []byte(`"balance":440`)) {
		t.Fatalf("balance missing or wrong: %s", out)
	}
	var in ReturnCase
	req := httptest.NewRequest("POST", "/", strings.NewReader(`{"paidByCustomer":10,"balance":999}`))
	if err := httpx.DecodeJSON(req, &in, 4<<10); err != nil {
		t.Fatalf("a case sent back with its balance is refused: %v", err)
	}
	if in.CustomerBalance() != 1000 { // 10 pounds
		t.Fatalf("balance must come from the amounts, got %v", in.CustomerBalance())
	}
}
