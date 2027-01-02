package managerauth

import (
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/pquerna/otp/totp"

	"coco/services/api/internal/orders"
)

var t0 = time.Date(2026, 11, 26, 10, 0, 15, 0, time.UTC)

func codeAt(t *testing.T, secret string, at time.Time) string {
	t.Helper()
	c, err := totp.GenerateCodeCustom(secret, at, codeOpts)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func TestKeyIsRFC6238(t *testing.T) {
	secret, uri, err := newKey("المالك")
	if err != nil {
		t.Fatal(err)
	}
	if len(secret) != 32 { // 20 bytes in base32
		t.Fatalf("secret length %d, want 32 base32 characters (20 bytes)", len(secret))
	}
	for _, want := range []string{"otpauth://totp/", "issuer=CoCo%20Orders", "period=30", "digits=6", "algorithm=SHA1"} {
		if !strings.Contains(uri, want) {
			t.Errorf("uri %q lacks %q", uri, want)
		}
	}
}

func TestMatchStepWindow(t *testing.T) {
	secret, _, _ := newKey("m")
	base := stepOf(t0)
	cases := []struct {
		name string
		at   time.Time
		ok   bool
		step int64
	}{
		{"now", t0, true, base},
		{"one step back", t0.Add(-30 * time.Second), true, base - 1},
		{"one step ahead", t0.Add(30 * time.Second), true, base + 1},
		{"two steps back (old code)", t0.Add(-60 * time.Second), false, 0},
		{"two steps ahead", t0.Add(60 * time.Second), false, 0},
	}
	for _, tc := range cases {
		step, ok := matchStep(secret, codeAt(t, secret, tc.at), t0)
		if ok != tc.ok || step != tc.step {
			t.Errorf("%s: got (%d, %v), want (%d, %v)", tc.name, step, ok, tc.step, tc.ok)
		}
	}
	if _, ok := matchStep(secret, "000000", t0); ok && codeAt(t, secret, t0) != "000000" {
		t.Error("a wrong code was accepted")
	}
	spaced := codeAt(t, secret, t0)
	if _, ok := matchStep(secret, spaced[:3]+" "+spaced[3:], t0); !ok {
		t.Error("a code typed with a space was refused")
	}
	for _, bad := range []string{"", "12345", "1234567", "12345a"} {
		if _, ok := matchStep(secret, bad, t0); ok {
			t.Errorf("malformed code %q was accepted", bad)
		}
	}
}

func TestSecretEncryptedAndBoundToRow(t *testing.T) {
	s, err := newSealer("0123456789abcdef0123456789abcdef")
	if err != nil {
		t.Fatal(err)
	}
	tid, uid := uuid.New(), uuid.New()
	enc, err := s.seal(tid, uid, "SECRETSECRET")
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(enc), "SECRETSECRET") {
		t.Fatal("secret stored in clear")
	}
	if got, err := s.open(tid, uid, enc); err != nil || got != "SECRETSECRET" {
		t.Fatalf("open = %q, %v", got, err)
	}
	if _, err := s.open(uuid.New(), uid, enc); err == nil {
		t.Fatal("a secret opened under another store")
	}
	other, _ := newSealer("another-app-secret-0123456789abcdef")
	if _, err := other.open(tid, uid, enc); err == nil {
		t.Fatal("a secret opened with another application key")
	}
}

// The protected order steps are exactly the steps with NeedsPin in the orders rules.
func TestProtectedStepsMatchOrderRules(t *testing.T) {
	var steps map[string]Action
	for _, p := range Protected {
		if p.Steps != nil {
			steps = p.Steps
		}
	}
	for _, r := range orders.ActionRules {
		if _, ok := steps[r.ID]; ok != r.NeedsPin {
			t.Errorf("order step %q: protected=%v, NeedsPin=%v", r.ID, ok, r.NeedsPin)
		}
	}
	for id := range steps {
		if _, ok := orders.RuleOf(id); !ok {
			t.Errorf("protected step %q is not an order step", id)
		}
	}
}

func TestGateMatchesProtectedRoutes(t *testing.T) {
	g := NewGate(nil, "/api/v1/admin")
	cases := []struct {
		method, path string
		action       Action
		id           string
	}{
		{"DELETE", "/api/v1/admin/orders/o1", ActionOrderDelete, "o1"},
		{"POST", "/api/v1/admin/orders/o1/actions/refund", ActionOrderRefund, "o1"},
		{"POST", "/api/v1/admin/orders/o1/actions/reopen", ActionOrderReopen, "o1"},
		{"POST", "/api/v1/admin/orders/o1/actions/confirm", "", ""},
		{"GET", "/api/v1/admin/orders/o1", "", ""},
		{"DELETE", "/api/v1/admin/products/p9", ActionProductDelete, "p9"},
		{"POST", "/api/v1/admin/categories/bulk-delete", ActionCategoryDelete, ""},
		// The unlink approval's audit line names the manager it removes.
		{"DELETE", "/api/v1/admin/manager-auth/managers/m1", ActionManagerReset, "m1"},
		{"POST", "/api/v1/admin/manager-auth/setup", ActionManagerEnable, ""},
		{"DELETE", "/other/products/p9", "", ""},
	}
	for _, tc := range cases {
		_, action, id, ok := g.match(httptest.NewRequest(tc.method, tc.path, nil))
		if action != tc.action || id != tc.id || ok != (tc.action != "") {
			t.Errorf("%s %s: got (%q, %q, %v), want (%q, %q)", tc.method, tc.path, action, id, ok, tc.action, tc.id)
		}
	}
}

func TestNormalizeCodeArabicDigits(t *testing.T) {
	for in, want := range map[string]string{
		"123456": "123456", "123 456": "123456", "١٢٣٤٥٦": "123456", "١٢٣ ٤٥٦": "123456",
		"12345": "", "١٢٣٤٥": "", "abcdef": "",
	} {
		if got := normalizeCode(in); got != want {
			t.Errorf("%q: got %q, want %q", in, got, want)
		}
	}
}
