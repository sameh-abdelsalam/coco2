package domains

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type fakeAccount struct{ key crypto.Signer }

func (f fakeAccount) AccountKey(context.Context) (crypto.Signer, error) { return f.key, nil }

// fakeCA is a certificate company with one order for one name (RFC 8555, signatures not checked).
type fakeCA struct {
	url      string
	accepted bool
	refuse   bool
	done     bool
}

func (f *fakeCA) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Replay-Nonce", "nonce")
	answer := func(code int, v any) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(code)
		_ = json.NewEncoder(w).Encode(v)
	}
	proof := "pending"
	if f.accepted {
		if proof = "valid"; f.refuse {
			proof = "invalid"
		}
	}
	order := map[string]any{"status": "pending", "expires": time.Now().Add(7 * 24 * time.Hour).Format(time.RFC3339),
		"identifiers":    []map[string]string{{"type": "dns", "value": "hala.com"}},
		"authorizations": []string{f.url + "/authz"}, "finalize": f.url + "/finalize"}
	switch {
	case proof == "valid" && !f.done:
		order["status"] = "ready"
	case f.done:
		order["status"], order["certificate"] = "valid", f.url+"/cert"
	}
	challenge := map[string]any{"type": "dns-01", "url": f.url + "/challenge", "token": "token", "status": proof}
	switch r.URL.Path {
	case "/directory":
		answer(200, map[string]string{"newNonce": f.url + "/nonce", "newAccount": f.url + "/account", "newOrder": f.url + "/new-order"})
	case "/nonce":
	case "/account":
		w.Header().Set("Location", f.url+"/account/1")
		answer(201, map[string]string{"status": "valid"})
	case "/new-order":
		w.Header().Set("Location", f.url+"/order")
		answer(201, order)
	case "/order":
		w.Header().Set("Location", f.url+"/order")
		answer(200, order)
	case "/authz":
		answer(200, map[string]any{"status": proof, "identifier": map[string]string{"type": "dns", "value": "hala.com"},
			"challenges": []any{map[string]any{"type": "http-01", "url": f.url + "/http", "token": "t", "status": "pending"}, challenge}})
	case "/challenge":
		f.accepted = true
		answer(200, challenge)
	case "/finalize":
		f.done = true
		order["status"], order["certificate"] = "valid", f.url+"/cert"
		w.Header().Set("Location", f.url+"/order")
		answer(200, order)
	case "/cert":
		w.Header().Set("Content-Type", "application/pem-certificate-chain")
		_, _ = w.Write(testCertPEM("hala.com"))
	default:
		answer(404, map[string]string{"type": "urn:ietf:params:acme:error:malformed"})
	}
}

func newFakeCA(t *testing.T) (*fakeCA, *ACMEIssuer) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	ca := &fakeCA{}
	srv := httptest.NewServer(ca)
	t.Cleanup(srv.Close)
	ca.url = srv.URL
	return ca, &ACMEIssuer{Directory: srv.URL + "/directory", Keys: fakeAccount{key}}
}

// The order gives the TXT record, survives being saved and read back, and ends in a certificate.
func TestTXTCertificate(t *testing.T) {
	ca, issuer := newFakeCA(t)
	ctx := context.Background()
	o, err := issuer.BeginTXT(ctx, []string{"hala.com"})
	if err != nil {
		t.Fatal(err)
	}
	if ca.accepted || o.URL != ca.url+"/order" || len(o.TXT) != 1 || o.TXT[0].Host != "_acme-challenge.hala.com" || len(o.TXT[0].Value) != 43 ||
		time.Until(o.Expires) < 6*24*time.Hour {
		t.Fatalf("order: %+v, checked already: %v", o, ca.accepted)
	}
	saved, _ := json.Marshal(o)
	back := &PendingOrder{}
	if err := json.Unmarshal(saved, back); err != nil {
		t.Fatal(err)
	}
	cert, key, notAfter, err := issuer.FinishTXT(ctx, back)
	if err != nil || !ca.accepted || !strings.Contains(string(key), "EC PRIVATE KEY") || !certCovers(string(cert), "hala.com") || notAfter.IsZero() {
		t.Fatalf("certificate: %v", err)
	}
}

// A refused record and an order the company dropped both ask for a new order.
func TestTXTOrderDead(t *testing.T) {
	ca, issuer := newFakeCA(t)
	ctx := context.Background()
	o, err := issuer.BeginTXT(ctx, []string{"hala.com"})
	if err != nil {
		t.Fatal(err)
	}
	ca.refuse = true
	if _, _, _, err := issuer.FinishTXT(ctx, o); !errors.Is(err, ErrOrderDead) {
		t.Fatalf("refused: %v", err)
	}
	if _, _, _, err := issuer.FinishTXT(ctx, &PendingOrder{URL: ca.url + "/gone", Names: o.Names}); !errors.Is(err, ErrOrderDead) {
		t.Fatalf("dropped order: %v", err)
	}
}
