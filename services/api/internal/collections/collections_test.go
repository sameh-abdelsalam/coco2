package collections

import (
	"net/url"
	"testing"
)

func TestRecordRemittance(t *testing.T) {
	c := CollectionItem{ID: "co1", Amount: 50000, Status: "held"}
	RecordRemittance(&c, 45000, 5000, "REF-1", "2026-11-26")
	if c.Status != "remitted" || c.ShortAmount != 0 || c.Fees != 5000 {
		t.Fatalf("unexpected exact remittance: %+v", c)
	}

	c2 := CollectionItem{ID: "co2", Amount: 50000, Status: "held"}
	RecordRemittance(&c2, 40000, 5000, "REF-2", "2026-11-26")
	if c2.Status != "short" || c2.ShortAmount != 5000 {
		t.Fatalf("unexpected short remittance: %+v", c2)
	}
}

// An absurd page number is capped, so the offset can never overflow negative.
func TestParseListParamsCapsPage(t *testing.T) {
	if p := ParseListParams(url.Values{"page": {"999999999"}}); p.Page > 100000 {
		t.Fatalf("page = %d", p.Page)
	}
}
