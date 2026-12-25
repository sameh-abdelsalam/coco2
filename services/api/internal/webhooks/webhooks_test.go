package webhooks

import (
	"errors"
	"net"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

func TestSignAndCheckURL(t *testing.T) {
	at := time.Unix(1700000000, 0)
	got := Sign("whsec_x", at, []byte(`{"a":1}`))
	if !strings.HasPrefix(got, "t=1700000000,v1=") || len(got) != len("t=1700000000,v1=")+64 {
		t.Fatalf("signature: %s", got)
	}
	if Sign("whsec_x", at, []byte(`{"a":2}`)) == got {
		t.Fatal("signature ignores the body")
	}
	for _, bad := range []string{"http://shop.com/hook", "https://localhost/x", "https://127.0.0.1/x", "https://10.0.0.5/x", "https://169.254.169.254/latest", "https://user:pw@shop.com/x", "ftp://shop.com"} {
		if CheckURL(bad) == nil {
			t.Errorf("accepted %s", bad)
		}
	}
	if err := CheckURL("https://shop.example.com/coco/webhook"); err != nil {
		t.Fatalf("refused a public https address: %v", err)
	}
	if Backoff(1) != time.Minute || Backoff(9) != 6*time.Hour {
		t.Fatal("backoff")
	}
}

// An error message longer than the column's cut must be shortened on a rune boundary: a cut
// through the middle of a rune would make Postgres refuse the recording UPDATE, so the delivery
// would never record and the worker would re-send it for ever.
func TestTruncateUTF8(t *testing.T) {
	if got := truncateUTF8("قصير", 300); got != "قصير" {
		t.Fatalf("a short string changed: %q", got)
	}
	// Byte 300 would land inside the last rune ("م" is two bytes): the cut backs up to it.
	long := "x" + strings.Repeat("م", 150)
	got := truncateUTF8(long, 300)
	if len(got) != 299 || !utf8.ValidString(got) {
		t.Fatalf("cut to %d bytes, valid UTF-8: %t", len(got), utf8.ValidString(got))
	}
	// A boundary that already lands between runes is kept as is.
	long = strings.Repeat("م", 151)
	if got := truncateUTF8(long, 300); len(got) != 300 || !utf8.ValidString(got) {
		t.Fatalf("cut to %d bytes, valid UTF-8: %t", len(got), utf8.ValidString(got))
	}
}

func TestFirstPublic(t *testing.T) {
	var asked []string
	ips := []net.IPAddr{{IP: net.ParseIP("10.0.0.1")}, {IP: net.ParseIP("1.1.1.1")}, {IP: net.ParseIP("127.0.0.1")}, {IP: net.ParseIP("8.8.8.8")}}
	dial := func(ip string) (net.Conn, error) {
		if asked = append(asked, ip); ip == "1.1.1.1" {
			return nil, errors.New("down")
		}
		return nil, nil
	}
	if _, err := firstPublic(ips, dial); err != nil || strings.Join(asked, " ") != "1.1.1.1 8.8.8.8" {
		t.Errorf("asked %v, %v", asked, err)
	}
	if _, err := firstPublic(ips[:1], dial); err == nil {
		t.Error("a private address was used")
	}
}
