package orders

import (
	"net/url"
	"testing"
	"time"
)

// A page number past the end is an empty page, never an overflowed offset.
func TestParseListParamsCapsPage(t *testing.T) {
	if p := ParseListParams(url.Values{"page": {"999999999"}}, time.Now(), time.UTC); p.Page > 100000 {
		t.Fatalf("page %d", p.Page)
	}
}
