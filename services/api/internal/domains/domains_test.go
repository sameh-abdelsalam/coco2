package domains

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"math/big"
	"testing"
	"time"
)

// testCertPEM makes a self-signed certificate covering names, like the ones the issuer stores.
func testCertPEM(names ...string) []byte {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		panic(err)
	}
	tmpl := &x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: names[0]},
		DNSNames:     names,
		NotBefore:    time.Now().Add(-time.Hour),
		NotAfter:     time.Now().Add(90 * 24 * time.Hour),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		panic(err)
	}
	return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
}

// A certificate counts as covering a name only when its leaf really lists it; one that cannot be
// read is never a reason to re-issue.
func TestCertCovers(t *testing.T) {
	both := string(testCertPEM("a.example.com", "www.a.example.com"))
	if !certCovers(both, "www.a.example.com") {
		t.Error("a certificate listing www must count as covered")
	}
	bare := string(testCertPEM("a.example.com"))
	if certCovers(bare, "www.a.example.com") {
		t.Error("a certificate without www must not count as covered")
	}
	if !certCovers("not a pem", "www.a.example.com") || !certCovers("", "www.a.example.com") {
		t.Error("an unreadable certificate counts as covered")
	}
}

func TestNormalize(t *testing.T) {
	ok := map[string]string{
		"Shop.Example.com":              "shop.example.com",
		"https://shop.example.com/path": "shop.example.com",
		"http://example.com.eg:443":     "example.com.eg",
		"www.example.com.":              "www.example.com",
	}
	for in, want := range ok {
		if got, err := Normalize(in, "cocoorders.com"); err != nil || got != want {
			t.Errorf("Normalize(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
	for _, in := range []string{"", "localhost", "1.2.3.4", "shop", "bad_name.com", "-a.com", "example.123"} {
		if _, err := Normalize(in, "cocoorders.com"); err != ErrInvalid {
			t.Errorf("Normalize(%q) = %v, want ErrInvalid", in, err)
		}
	}
	for _, in := range []string{"cocoorders.com", "store.cocoorders.com"} {
		if _, err := Normalize(in, "cocoorders.com"); err != ErrPlatform {
			t.Errorf("Normalize(%q) = %v, want ErrPlatform", in, err)
		}
	}
}

func TestRecords(t *testing.T) {
	sub := Records("shop.example.com", "cocoorders.com", []string{"203.0.113.7"})
	if len(sub) != 1 || sub[0].Type != "CNAME" || sub[0].Name != "shop" || sub[0].Value != "cocoorders.com" {
		t.Fatalf("sub domain: %+v", sub)
	}
	for _, apex := range []string{"example.com", "example.com.eg"} {
		r := Records(apex, "cocoorders.com", []string{"203.0.113.7", "2001:db8::1"})
		if len(r) != 1 || r[0].Type != "A" || r[0].Name != "@" || r[0].Value != "203.0.113.7" {
			t.Fatalf("%s: %+v", apex, r)
		}
	}
}

func TestNextCheck(t *testing.T) {
	if nextCheck(0) != time.Minute || nextCheck(1) != 2*time.Minute || nextCheck(20) != 30*time.Minute {
		t.Fatalf("backoff: %v %v %v", nextCheck(0), nextCheck(1), nextCheck(20))
	}
}

// An old store address moves to the same page on the store's own domain.
func TestRedirectTarget(t *testing.T) {
	cases := []struct{ uri, domain, want string }{
		{"/store/hala/", "hala.com", "https://hala.com/"},
		{"/store/hala", "hala.com", "https://hala.com/"},
		{"/store/hala/products/12?ref=fb", "hala.com", "https://hala.com/products/12?ref=fb"},
		{"/store/hala/products/12", "", ""},
		{"/other/hala", "hala.com", ""},
	}
	for _, c := range cases {
		if got := RedirectTarget(c.uri, c.domain); got != c.want {
			t.Errorf("RedirectTarget(%q, %q) = %q, want %q", c.uri, c.domain, got, c.want)
		}
	}
	if slugOf("/store/hala/products?x=1") != "hala" || slugOf("/store/hala?x=1") != "hala" {
		t.Error("slugOf")
	}
}
