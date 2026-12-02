package orders

import (
	"reflect"
	"strings"
	"testing"

	"github.com/google/uuid"
)

// A receipt that names a sender searches by transaction number, by the number the customer said
// they transferred from, and by the order's own mobile; the phone searches accept the local 01...
// form and the international 20... form, and read stored numbers as plain ASCII digits.
func TestReceiptCandidates(t *testing.T) {
	r := matchReceipt{id: "1", channel: "vodafone_cash", reference: "R1", sender: "01001234567"}
	cs := r.candidates(uuid.Nil)
	if len(cs) != 3 {
		t.Fatalf("want 3 searches, got %d", len(cs))
	}
	want := []string{"01001234567", "201001234567"}
	for _, c := range cs[1:] {
		if got := c.args[1]; !reflect.DeepEqual(got, want) {
			t.Fatalf("phone forms %v, want %v", got, want)
		}
		if !strings.Contains(c.query, "translate(") || !strings.Contains(c.query, "= ANY($2::text[])") {
			t.Fatalf("the phone search must read Arabic digits and accept both forms: %s", c.query)
		}
	}
}

// A receipt without a sender number only searches by transaction number.
func TestReceiptWithoutSenderSearchesByReferenceOnly(t *testing.T) {
	cs := matchReceipt{id: "1", channel: "instapay", reference: "R2"}.candidates(uuid.Nil)
	if len(cs) != 1 || cs[0].kind != matchByReference {
		t.Fatalf("want one reference search, got %d", len(cs))
	}
}
