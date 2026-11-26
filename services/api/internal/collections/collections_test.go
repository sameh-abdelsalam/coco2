package collections

import "testing"

func TestNetAmountAndRecordRemittance(t *testing.T) {
	c := CollectionItem{ID: "co1", Amount: 50000, Status: "held"}
	RecordRemittance(&c, 45000, 5000, "REF-1", "2026-11-26")
	if c.Status != "remitted" || c.ShortAmount != 0 || NetAmount(c) != 45000 {
		t.Fatalf("unexpected exact remittance: %+v", c)
	}

	c2 := CollectionItem{ID: "co2", Amount: 50000, Status: "held"}
	RecordRemittance(&c2, 40000, 5000, "REF-2", "2026-11-26")
	if c2.Status != "short" || c2.ShortAmount != 5000 {
		t.Fatalf("unexpected short remittance: %+v", c2)
	}
}
