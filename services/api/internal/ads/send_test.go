package ads

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// The store's token goes in the Authorization header, and a network error never shows the address.
func TestSendKeepsTheTokenOutOfURLsAndErrors(t *testing.T) {
	var auth, query string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		auth, query = r.Header.Get("Authorization"), r.URL.RawQuery
		_, _ = w.Write([]byte(`{}`))
	}))
	defer srv.Close()
	s := &Sender{Client: srv.Client(), MetaURL: srv.URL, SnapURL: srv.URL, GoogleURL: "http://127.0.0.1:1/collect"}
	ev := Event{Name: Purchase, EventID: "e1", Time: time.Now(), Currency: "EGP"}
	for _, p := range []string{"meta", "snapchat"} {
		if err := s.Send(context.Background(), p, Pixel{ID: "px", Token: "SECRET"}, ev); err != nil {
			t.Fatalf("%s: %v", p, err)
		}
		if auth != "Bearer SECRET" || strings.Contains(query, "SECRET") {
			t.Fatalf("%s: auth %q query %q", p, auth, query)
		}
	}
	if err := s.Send(context.Background(), "snap", Pixel{ID: "px", Token: "SECRET"}, ev); err == nil {
		t.Fatal("an unknown platform must fail, not pass as sent")
	}
	err := s.Send(context.Background(), "google", Pixel{ID: "G-1", Token: "SECRET"}, ev)
	if err == nil || strings.Contains(err.Error(), "SECRET") {
		t.Fatalf("google error must hide the secret: %v", err)
	}
}

// Meta's passing faults come as a 400 and are tried again; a real refusal is not.
func TestMetaPassingFaultsAreRetried(t *testing.T) {
	for answer, permanent := range map[string]bool{
		`{"error":{"code":190}}`:                    true,
		`{"error":{"code":4}}`:                      false,
		`{"error":{"code":99,"is_transient":true}}`: false,
		`not json`: true,
	} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(answer))
		}))
		err := (&Sender{Client: srv.Client(), MetaURL: srv.URL}).Send(context.Background(), "meta", Pixel{ID: "px"}, Event{Name: Purchase})
		srv.Close()
		var perm *PermanentError
		if err == nil || errors.As(err, &perm) != permanent {
			t.Errorf("%s: %v", answer, err)
		}
	}
}
