package metachannels

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

// The dollar rate is read once a day; a failed read keeps the last good rate.
func TestRateUSDEGP(t *testing.T) {
	answer, calls := `{"result":"success","rates":{"EGP":50}}`, 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls++
		_, _ = w.Write([]byte(answer))
	}))
	defer srv.Close()
	old := rateURL
	rateURL = srv.URL
	defer func() { rateURL = old }()

	ctx := context.Background()
	if r, _ := rateUSDEGP(ctx); r != 50 {
		t.Fatalf("rate %v", r)
	}
	if rateUSDEGP(ctx); calls != 1 {
		t.Fatalf("read %d times in a day", calls)
	}
	usdEGP.at = time.Now().Add(-25 * time.Hour)
	answer = `{"result":"error"}`
	if r, _ := rateUSDEGP(ctx); r != 50 || calls != 2 {
		t.Fatalf("failed read lost the rate: %v after %d calls", r, calls)
	}
}
