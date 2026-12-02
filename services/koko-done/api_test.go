package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestMessagesInputChecks(t *testing.T) {
	m := newManager(config{}, nil, nil, nil)
	srv := httptest.NewServer(newAPI(config{Token: "secret"}, m))
	defer srv.Close()

	post := func(auth, body string) *http.Response {
		t.Helper()
		req, err := http.NewRequest(http.MethodPost, srv.URL+"/v1/stores/T/messages", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		if auth != "" {
			req.Header.Set("Authorization", auth)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { res.Body.Close() })
		return res
	}

	// An empty text is its own error, not "invalid phone number".
	if res := post("Bearer secret", `{"phone":"01012345678"}`); res.StatusCode != http.StatusBadRequest ||
		!strings.Contains(readAll(t, res), "message text is required") {
		t.Errorf("empty text: status=%d", res.StatusCode)
	}
	if res := post("Bearer secret", `{"phone":"123","text":"hi"}`); res.StatusCode != http.StatusBadRequest ||
		!strings.Contains(readAll(t, res), "invalid phone number") {
		t.Errorf("bad phone: status=%d", res.StatusCode)
	}
	// A good message with no linked session for the store is refused, not queued.
	if res := post("Bearer secret", `{"phone":"01012345678","text":"hi"}`); res.StatusCode != http.StatusConflict {
		t.Errorf("no session: status=%d", res.StatusCode)
	}
	// Without the token nothing is answered.
	if res := post("", `{"phone":"01012345678","text":"hi"}`); res.StatusCode != http.StatusUnauthorized {
		t.Errorf("no token: status=%d", res.StatusCode)
	}
}

func TestBadStoreIdIsRefused(t *testing.T) {
	m := newManager(config{}, nil, nil, nil)
	srv := httptest.NewServer(newAPI(config{Token: "secret"}, m))
	defer srv.Close()

	req, err := http.NewRequest(http.MethodGet, srv.URL+"/v1/stores/bad%20id", nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Authorization", "Bearer secret")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusBadRequest {
		t.Errorf("bad store id: status=%d", res.StatusCode)
	}
}

func readAll(t *testing.T, res *http.Response) string {
	t.Helper()
	b := make([]byte, 512)
	n, _ := res.Body.Read(b)
	return string(b[:n])
}
