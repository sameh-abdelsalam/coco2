package paypage

import (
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
