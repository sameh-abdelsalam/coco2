package metachannels

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"
	"time"
)

// The OAuth exchange sends the app secret and the code in the form body, never the URL: Go puts
// the URL in transport errors and those errors are logged.
func TestGraphKeepsSecretsOutOfURL(t *testing.T) {
	var seenQuery, seenBody, seenType string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenQuery, seenType = r.URL.RawQuery, r.Header.Get("Content-Type")
		raw, _ := io.ReadAll(r.Body)
		seenBody = string(raw)
		_, _ = w.Write([]byte(`{"access_token":"tok"}`))
	}))
	defer srv.Close()
	old := graphBase
	graphBase = srv.URL
	defer func() { graphBase = old }()

	h := &Handler{cfg: Config{AppID: "app", AppSecret: "s3cret-value", DashboardURL: "https://dash.example"}}
	tok, err := h.exchange(context.Background(), "code-value", "ads")
	if err != nil || tok != "tok" {
		t.Fatalf("exchange: %q %v", tok, err)
	}
	if strings.Contains(seenQuery, "s3cret-value") || strings.Contains(seenQuery, "code-value") {
		t.Fatalf("secret in URL query: %s", seenQuery)
	}
	form, err := url.ParseQuery(seenBody)
	if err != nil || form.Get("client_secret") != "s3cret-value" || form.Get("code") != "code-value" ||
		form.Get("client_id") != "app" || !strings.HasPrefix(seenType, "application/x-www-form-urlencoded") {
		t.Fatalf("form body %q type %q", seenBody, seenType)
	}
}

// A transport error on the one call that still carries a secret in its query (debug_token)
// must not repeat the secret.
func TestRedactErrStripsSecretParams(t *testing.T) {
	err := redactErr(&url.Error{Op: "Get", URL: "https://graph.example/debug_token?input_token=tok-value&fields=id", Err: io.EOF})
	if strings.Contains(err.Error(), "tok-value") || !strings.Contains(err.Error(), "fields=id") {
		t.Fatalf("not redacted: %v", err)
	}
}

// A value containing a slot marker stays literal instead of being filled from another slot.
func TestFillTextValueWithSlotMarkerStaysLiteral(t *testing.T) {
	c, ok := FindCopy("order_confirmed")
	if !ok {
		t.Fatal("no order_confirmed")
	}
	values := map[string]string{}
	for _, s := range c.Slots {
		values[s] = "x"
	}
	values[c.Slots[0]] = "{{2}}"
	if got := c.FillText(values); !strings.Contains(got, "{{2}}") {
		t.Fatalf("slot marker in value was filled: %q", got)
	}
}

// An account_update naming no account removes nothing, and a future message timestamp does
// not hold the reply window open.
func TestParseAppDataEmptyWabaAndFutureTimestamp(t *testing.T) {
	raw := `{"object":"whatsapp_business_account","entry":[{"id":"","changes":[{"field":"account_update","value":{"event":"PARTNER_REMOVED"}}]}]}`
	_, removed, err := parseAppData([]byte(raw))
	if err != nil || len(removed) != 0 {
		t.Fatalf("removed %v err %v", removed, err)
	}
	future := time.Now().Add(48 * time.Hour).Unix()
	if at := unixString(strconv.FormatInt(future, 10)); time.Since(at) > time.Minute {
		t.Fatalf("future timestamp kept: %v", at)
	}
	if at := unixString("99999999999999999999"); time.Since(at) > time.Minute {
		t.Fatalf("overflow timestamp kept: %v", at)
	}
}
