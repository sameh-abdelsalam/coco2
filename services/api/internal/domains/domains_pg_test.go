package domains

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/testdb"
	"koko/services/api/internal/storekeys"
)

type fakeResolver map[string][]string

func (f fakeResolver) LookupHost(_ context.Context, host string) ([]string, error) {
	if ips, ok := f[host]; ok {
		return ips, nil
	}
	return nil, errors.New("no such host")
}

type fakeIssuer struct{ names []string }

func (f *fakeIssuer) Issue(_ context.Context, names []string) ([]byte, []byte, time.Time, error) {
	f.names = names
	return []byte("CERT " + strings.Join(names, ",")), []byte("KEY"), time.Now().Add(90 * 24 * time.Hour), nil
}

// A domain waits for its DNS record, gets a certificate once the record points at the platform,
// its files are written for nginx, and the store then opens on it (lookup by host, allowed origin).
func TestDomainLifecycle(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "dom-"+suffix, "المالك", "dom-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	other, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "آخر "+suffix, "dom2-"+suffix, "المالك", "dom2-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s, err := NewStore(pool, "0123456789abcdef0123456789abcdef")
	if err != nil {
		t.Fatal(err)
	}
	domain := "shop-" + suffix + ".example.com"
	if _, err := s.set(ctx, u.TenantID, domain, false); err != nil {
		t.Fatal(err)
	}
	if _, err := s.set(ctx, other.TenantID, domain, false); !errors.Is(err, ErrTaken) {
		t.Fatalf("another store took the domain: %v", err)
	}

	res := fakeResolver{"kokoorders.online": {"203.0.113.7"}}
	issuer := &fakeIssuer{}
	dir := t.TempDir()
	w := NewWorker(s, res, issuer, "kokoorders.online", dir, slog.New(slog.NewTextHandler(io.Discard, nil)))
	run := func() row {
		t.Helper()
		// Make this domain due now, whatever other tests left in the table.
		if _, err := pool.Exec(ctx, `UPDATE store_domains SET next_check_at = NOW() - INTERVAL '1 second' WHERE tenant_id = $1`, u.TenantID); err != nil {
			t.Fatal(err)
		}
		for i := 0; i < 20; i++ {
			if err := w.RunOnce(ctx); err != nil {
				t.Fatal(err)
			}
			d, err := s.get(ctx, u.TenantID)
			if err != nil {
				t.Fatal(err)
			}
			if d.CheckedAt != nil && d.NextCheckAt.After(time.Now()) && d.Status != StatusIssuing {
				return d
			}
		}
		t.Fatal("domain never checked")
		return row{}
	}

	d := run()
	if d.Status != StatusPending || !strings.Contains(d.Message, "DNS") {
		t.Fatalf("without DNS: %+v", d)
	}

	res[domain] = []string{"198.51.100.1"}
	if d = run(); d.Status != StatusPending || !strings.Contains(d.Message, "198.51.100.1") {
		t.Fatalf("wrong DNS: %+v", d)
	}

	res[domain] = []string{"203.0.113.7"}
	d = run()
	if d.Status != StatusActive || d.CertExpiresAt == nil || len(issuer.names) != 1 || issuer.names[0] != domain {
		t.Fatalf("right DNS: %+v %v", d, issuer.names)
	}
	if b, err := os.ReadFile(filepath.Join(dir, domain+".crt")); err != nil || string(b) != "CERT "+domain {
		t.Fatalf("certificate file: %q %v", b, err)
	}
	if b, err := os.ReadFile(filepath.Join(dir, domain+".key")); err != nil || string(b) != "KEY" {
		t.Fatalf("key file: %q %v", b, err)
	}

	keys := storekeys.NewStore(pool)
	p, err := keys.ByHost(ctx, strings.ToUpper(domain))
	if err != nil || p.Slug != "dom-"+suffix || p.PublicKey == "" {
		t.Fatalf("by host: %+v %v", p, err)
	}
	c, err := keys.Verify(ctx, p.PublicKey)
	if err != nil || !storekeys.Allowed("https://"+domain, c.Origins) {
		t.Fatalf("origin not allowed: %+v %v", c, err)
	}

	if err := s.delete(ctx, u.TenantID); err != nil {
		t.Fatal(err)
	}
	if _, err := keys.ByHost(ctx, domain); !errors.Is(err, storekeys.ErrStoreNotFound) {
		t.Fatalf("deleted domain still opens the store: %v", err)
	}
}
