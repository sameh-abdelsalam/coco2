package carriers

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

func TestHookSecretsAndRefusals(t *testing.T) {
	h := NewHandler(nil, NewRegistry(newStub("hooky", true)), nil)
	h.SetHooks("https://dashboard.example.com/", "0123456789abcdef0123456789abcdef")
	a, b := uuid.New(), uuid.New()
	ha, ok := h.hookFor(a, "hooky")
	hb, _ := h.hookFor(b, "hooky")
	if !ok || ha.Secret == hb.Secret || !strings.HasPrefix(ha.URL, "https://dashboard.example.com/api/v1/carrier-hooks/hooky/") {
		t.Fatalf("hooks = %+v %+v", ha, hb)
	}
	r := chi.NewRouter()
	h.PublicRoutes(r)
	send := func(path, auth string) int {
		req := httptest.NewRequest("POST", path, strings.NewReader(`{}`))
		req.Header.Set("Authorization", auth)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec.Code
	}
	// The stub cannot parse pushes, an unknown company is not found, and another store's secret is refused.
	if c := send("/carrier-hooks/hooky/"+a.String(), "Bearer "+ha.Secret); c != http.StatusNotFound {
		t.Fatalf("company without pushes = %d", c)
	}
	if c := send("/carrier-hooks/nope/"+a.String(), "x"); c != http.StatusNotFound {
		t.Fatalf("unknown company = %d", c)
	}
	h2 := NewHandler(nil, NewRegistry(&pushStub{newStub("pushy", true)}), nil)
	h2.SetHooks("https://d.example.com", "0123456789abcdef0123456789abcdef")
	r2 := chi.NewRouter()
	h2.PublicRoutes(r2)
	hp, _ := h2.hookFor(a, "pushy")
	hpOther, _ := h2.hookFor(b, "pushy")
	req := httptest.NewRequest("POST", "/carrier-hooks/pushy/"+a.String(), strings.NewReader(`{}`))
	req.Header.Set("Authorization", "Bearer "+hpOther.Secret)
	rec := httptest.NewRecorder()
	r2.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized || hp.Secret == hpOther.Secret {
		t.Fatalf("another store's secret = %d", rec.Code)
	}
	req = httptest.NewRequest("POST", "/carrier-hooks/pushy/"+a.String(), strings.NewReader(`not json`))
	req.Header.Set("Authorization", "Bearer "+hp.Secret)
	rec = httptest.NewRecorder()
	r2.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("bad body with the right secret = %d", rec.Code)
	}
}

// A push stamped far in the future must not freeze the shipment (every later push would look
// late), and returned/cancelled are final.
func TestCleanEventAndFinalStatus(t *testing.T) {
	now := time.Date(2026, 12, 14, 12, 0, 0, 0, time.UTC)
	ev := cleanEvent(Event{At: now.Add(30 * 24 * time.Hour), Attempts: -3, Reason: strings.Repeat("x", 900)}, now)
	if !ev.At.Equal(now) || ev.Attempts != 0 || len(ev.Reason) != 500 {
		t.Fatalf("cleanEvent = %+v", ev)
	}
	if r := cleanEvent(Event{Reason: strings.Repeat("ع", 900)}, now).Reason; r != strings.Repeat("ع", 500) {
		t.Fatalf("a long Arabic reason was cut inside a letter: %d bytes", len(r))
	}
	if !finalStatus(Returned) || !finalStatus(Cancelled) || finalStatus(Delivered) || finalStatus(InTransit) {
		t.Fatal("finalStatus")
	}
}

type downStub struct{ *stub }

func (downStub) Check(context.Context, Credentials, string) error { return errors.New("503") }

// A company that does not answer has not refused the merchant's values.
func TestConnectSaysWhyItFailed(t *testing.T) {
	h := NewHandler(nil, NewRegistry(newStub("up", false), downStub{newStub("down", false)}), nil)
	r := chi.NewRouter()
	r.Post("/{id}", h.connect)
	for id, want := range map[string]int{"up": http.StatusUnprocessableEntity, "down": http.StatusBadGateway} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest("POST", "/"+id, strings.NewReader(`{"environment":"prod","credentials":{"apiKey":"bad"}}`)))
		if rec.Code != want {
			t.Fatalf("%s = %d, want %d: %s", id, rec.Code, want, rec.Body)
		}
	}
}
