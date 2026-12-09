package carts

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// A reversed range or one past 366 days is refused before any read (the store is nil here: a read
// would panic). 366 days, the dashboard's «الكل», stays allowed by the same rule.
func TestStatsRangeRefused(t *testing.T) {
	h := NewHandler(nil)
	for _, q := range []string{
		"from=2026-12-09&to=2026-12-08",
		"from=2025-01-01&to=2026-12-09",
		"from=2025-12-07&to=2026-12-09",
		"from=0001-01-01&to=9999-12-31",
	} {
		rec := httptest.NewRecorder()
		h.Stats(rec, httptest.NewRequest(http.MethodGet, "/admin/carts/stats?"+q, nil))
		if rec.Code != http.StatusBadRequest {
			t.Errorf("%s: %d", q, rec.Code)
		}
	}
}
