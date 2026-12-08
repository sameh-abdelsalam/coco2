package platformwa

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestSendCode(t *testing.T) {
	var got map[string]any
	var auth, path string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		auth, path = r.Header.Get("Authorization"), r.URL.Path
		_ = json.NewDecoder(r.Body).Decode(&got)
		_, _ = w.Write([]byte(`{"messages":[{"id":"x"}]}`))
	}))
	defer srv.Close()
	graphBase = srv.URL

	s := New("123", "tok")
	if err := s.SendCode(context.Background(), "01554640730", "456789"); err != nil {
		t.Fatal(err)
	}
	if auth != "Bearer tok" || path != "/123/messages" {
		t.Fatalf("auth %q path %q", auth, path)
	}
	if got["to"] != "201554640730" {
		t.Fatalf("to = %v", got["to"])
	}
	tpl := got["template"].(map[string]any)
	if tpl["name"] != "cocoorders_signup_code" || len(tpl["components"].([]any)) != 2 {
		t.Fatalf("template = %v", tpl)
	}
}

func TestOffAndError(t *testing.T) {
	if New("", "tok") != nil {
		t.Fatal("missing phone id must turn the sender off")
	}
	var off *Sender
	if err := off.Ended(context.Background(), "01000000000", "n", "s", "d"); err != ErrOff {
		t.Fatalf("err = %v", err)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadRequest)
	}))
	defer srv.Close()
	graphBase = srv.URL
	if err := New("1", "t").Ended(context.Background(), "01000000000", "n", "s", "d"); err == nil {
		t.Fatal("a refused send must fail")
	}
}

func TestDay(t *testing.T) {
	// 2027-12-08 23:30 UTC is Thursday 2027-12-09 01:30 in Cairo.
	if got := Day(time.Date(2027, 12, 8, 23, 30, 0, 0, time.UTC)); got != "يوم الخميس 2027/12/09" {
		t.Fatalf("Day = %q", got)
	}
}
