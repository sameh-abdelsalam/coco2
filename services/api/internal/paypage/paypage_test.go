package paypage

import (
	"net/http/httptest"
	"strings"
	"testing"
)

// A passing poll error (rate limit, server hiccup) keeps the customer's form and retries;
// only a never-loaded wrong link is terminal.
func TestPageRetriesTransientPollErrors(t *testing.T) {
	for _, want := range []string{"encodeURIComponent(token)", "throw new Error('retry')", "r.status === 404"} {
		if !strings.Contains(string(page), want) {
			t.Fatalf("page is missing %q", want)
		}
	}
}

// The page carries a CSP that lets nothing load or submit but its own inline script and this
// origin, and its submit gives up instead of leaving the button dead.
func TestPageCSPAndSubmitTimeout(t *testing.T) {
	h := NewHandler(nil, nil)
	rec := httptest.NewRecorder()
	h.page(rec, httptest.NewRequest("GET", "/pay/x", nil))
	csp := rec.Header().Get("Content-Security-Policy")
	for _, want := range []string{"default-src 'none'", "connect-src 'self'", "frame-ancestors 'none'", "form-action 'none'"} {
		if !strings.Contains(csp, want) {
			t.Fatalf("CSP %q misses %q", csp, want)
		}
	}
	if !strings.Contains(string(page), "AbortController") || !strings.Contains(string(page), "minimumFractionDigits: 2") {
		t.Fatal("page submit timeout or money format missing")
	}
}
