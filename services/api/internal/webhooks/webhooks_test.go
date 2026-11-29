package webhooks

import (
	"strings"
	"testing"
	"time"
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
	if err := CheckURL("https://shop.example.com/koko/webhook"); err != nil {
		t.Fatalf("refused a public https address: %v", err)
	}
	if Backoff(1) != time.Minute || Backoff(9) != 6*time.Hour {
		t.Fatal("backoff")
	}
}
