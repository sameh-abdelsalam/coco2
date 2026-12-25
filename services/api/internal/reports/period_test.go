package reports

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// A date that is not a date is refused, not silently replaced by the default period.
func TestPeriodOfRefusesBadDates(t *testing.T) {
	h := &Handler{store: NewStore(nil)}
	for _, q := range []string{"?from=2026-13-01", "?to=yesterday", "?from=01/12/2026"} {
		rec := httptest.NewRecorder()
		if _, _, ok := h.periodOf(rec, httptest.NewRequest("GET", "/reports/overview"+q, nil)); ok || rec.Code != http.StatusUnprocessableEntity {
			t.Fatalf("%s: ok=%v code=%d", q, ok, rec.Code)
		}
	}
	rec := httptest.NewRecorder()
	start, end, ok := h.periodOf(rec, httptest.NewRequest("GET", "/reports/overview?from=2026-12-01&to=2026-12-14", nil))
	if !ok || end.Sub(start).Hours() != 14*24 {
		t.Fatalf("valid period: %v %v %v", start, end, ok)
	}
}
