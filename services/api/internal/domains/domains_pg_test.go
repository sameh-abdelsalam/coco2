package domains

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
	"coco/services/api/internal/storekeys"
)

type fakeResolver map[string][]string

func (f fakeResolver) LookupHost(_ context.Context, host string) ([]string, error) {
	if ips, ok := f[host]; ok {
		return ips, nil
	}
	return nil, errors.New("no such host")
}

// LookupTXT reads the same map under the record's own name.
func (f fakeResolver) LookupTXT(ctx context.Context, host string) ([]string, error) {
	return f.LookupHost(ctx, host)
}

type fakeIssuer struct {
	names  []string
	cert   []byte
	orders int
	refuse bool // the next TXT check is refused
}

func (f *fakeIssuer) BeginTXT(_ context.Context, names []string) (*PendingOrder, error) {
	f.orders++
	o := &PendingOrder{URL: "order", Names: names, Expires: time.Now().Add(7 * 24 * time.Hour)}
	for _, n := range names {
		o.TXT = append(o.TXT, TXT{Host: "_acme-challenge." + n, Value: fmt.Sprintf("proof-%d", f.orders)})
	}
	return o, nil
}

func (f *fakeIssuer) FinishTXT(ctx context.Context, o *PendingOrder) ([]byte, []byte, time.Time, error) {
	if f.refuse {
		f.refuse = false
		return nil, nil, time.Time{}, ErrOrderDead
	}
	return f.Issue(ctx, o.Names)
}

func (f *fakeIssuer) Issue(_ context.Context, names []string) ([]byte, []byte, time.Time, error) {
	f.names = names
	f.cert = testCertPEM(names...)
	return f.cert, []byte("KEY"), time.Now().Add(90 * 24 * time.Hour), nil
}

// runUntilChecked makes the store's domain due now and runs the worker until one check settles.
func runUntilChecked(t *testing.T, ctx context.Context, pool *pgxpool.Pool, s *Store, w *Worker, tid uuid.UUID) row {
	t.Helper()
	// Make this domain due now, whatever other tests left in the table.
	if _, err := pool.Exec(ctx, `UPDATE store_domains SET next_check_at = NOW() - INTERVAL '1 second' WHERE tenant_id = $1`, tid); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 20; i++ {
		if err := w.RunOnce(ctx); err != nil {
			t.Fatal(err)
		}
		d, err := s.get(ctx, tid)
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

// register makes a store and its owner with a unique link name.
func register(t *testing.T, ctx context.Context, pool *pgxpool.Pool, tag, suffix string) uuid.UUID {
	t.Helper()
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+tag+suffix, tag+suffix, "المالك", "", tag+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	return u.TenantID
}

// newTestStore opens the store with the test sealing secret.
func newTestStore(t *testing.T, pool *pgxpool.Pool) *Store {
	t.Helper()
	s, err := NewStore(pool, "0123456789abcdef0123456789abcdef")
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// A domain waits for its DNS record, gets a certificate once the record points at the platform,
// its files are written for nginx, and the store then opens on it (lookup by host, allowed origin).
func TestDomainLifecycle(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "dom-"+suffix, "المالك", "", "dom-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	other, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "آخر "+suffix, "dom2-"+suffix, "المالك", "", "dom2-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := newTestStore(t, pool)
	domain := "shop-" + suffix + ".example.com"
	if _, err := s.set(ctx, u.TenantID, domain, false); err != nil {
		t.Fatal(err)
	}
	if _, err := s.set(ctx, other.TenantID, domain, false); !errors.Is(err, ErrTaken) {
		t.Fatalf("another store took the domain: %v", err)
	}

	res := fakeResolver{"cocoorders.com": {"203.0.113.7"}}
	issuer := &fakeIssuer{}
	dir := t.TempDir()
	w := NewWorker(s, res, issuer, "cocoorders.com", dir, slog.New(slog.NewTextHandler(io.Discard, nil)))

	d := runUntilChecked(t, ctx, pool, s, w, u.TenantID)
	if d.Status != StatusPending || !strings.Contains(d.Message, "DNS") {
		t.Fatalf("without DNS: %+v", d)
	}

	res[domain] = []string{"198.51.100.1"}
	if d = runUntilChecked(t, ctx, pool, s, w, u.TenantID); d.Status != StatusPending || !strings.Contains(d.Message, "TXT") {
		t.Fatalf("wrong DNS: %+v", d)
	}

	res[domain] = []string{"203.0.113.7"}
	d = runUntilChecked(t, ctx, pool, s, w, u.TenantID)
	if d.Status != StatusActive || d.CertExpiresAt == nil || len(issuer.names) != 1 || issuer.names[0] != domain {
		t.Fatalf("right DNS: %+v %v", d, issuer.names)
	}
	if b, err := os.ReadFile(filepath.Join(dir, domain+".crt")); err != nil || string(b) != string(issuer.cert) {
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

// A check's result (and its "issuing" mark) is written only onto the settings it was computed
// from: one made before the merchant changed the www option is dropped, not stamped onto the
// new settings.
func TestSaveResultNeedsSameWww(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	tid := register(t, ctx, pool, "g1-", suffix)
	s := newTestStore(t, pool)
	domain := "guard-" + suffix + ".example.com"
	if _, err := s.set(ctx, tid, domain, false); err != nil {
		t.Fatal(err)
	}
	// The merchant turns www on while a check of the old settings is in flight.
	if _, err := s.set(ctx, tid, domain, true); err != nil {
		t.Fatal(err)
	}
	old := row{TenantID: tid, Domain: domain, WithWWW: false}
	far := time.Now().Add(90 * 24 * time.Hour)
	cert := testCertPEM(domain)
	if err := s.saveResult(ctx, old, result{Status: StatusActive, Attempts: 9, Next: far,
		CertPEM: cert, KeyPEM: []byte("KEY"), ExpiresAt: far}); err != nil {
		t.Fatal(err)
	}
	if err := s.markIssuing(ctx, old); err != nil {
		t.Fatal(err)
	}
	d, err := s.get(ctx, tid)
	if err != nil {
		t.Fatal(err)
	}
	if d.Status != StatusPending || d.Attempts != 0 || d.CertPEM != "" || !d.NextCheckAt.Before(time.Now().Add(time.Minute)) {
		t.Fatalf("stale result saved onto changed settings: %+v", d)
	}
	// The same result for the settings now stored is written.
	if err := s.saveResult(ctx, row{TenantID: tid, Domain: domain, WithWWW: true}, result{Status: StatusActive,
		Attempts: 0, Next: far, CertPEM: cert, KeyPEM: []byte("KEY"), ExpiresAt: far}); err != nil {
		t.Fatal(err)
	}
	if d, err = s.get(ctx, tid); err != nil || d.Status != StatusActive || d.CertPEM == "" {
		t.Fatalf("matching result not saved: %+v %v", d, err)
	}
}

// The host lookup finds the store whose active domain is this host: the exact host wins over
// another store's www form, and a store that is not active never answers.
func TestByHost(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	a, b := register(t, ctx, pool, "ha", suffix), register(t, ctx, pool, "hb", suffix)
	s := newTestStore(t, pool)
	domain := "byhost-" + suffix + ".example.com"
	if _, err := s.set(ctx, a, domain, true); err != nil {
		t.Fatal(err)
	}
	if _, err := s.set(ctx, b, "www."+domain, false); err != nil {
		t.Fatal(err)
	}
	activate := func(tid uuid.UUID) {
		t.Helper()
		if _, err := pool.Exec(ctx, `UPDATE store_domains SET status = 'active' WHERE tenant_id = $1`, tid); err != nil {
			t.Fatal(err)
		}
	}
	activate(a)
	activate(b)
	if tid, err := s.ByHost(ctx, domain); err != nil || tid != a {
		t.Fatalf("bare host: %v %v", tid, err)
	}
	if tid, err := s.ByHost(ctx, "www."+domain); err != nil || tid != b {
		t.Fatalf("the exact host must win over the www form: %v %v", tid, err)
	}
	if _, err := pool.Exec(ctx, `UPDATE tenants SET status = 'suspended' WHERE id = $1`, a); err != nil {
		t.Fatal(err)
	}
	if _, err := s.ByHost(ctx, domain); !errors.Is(err, ErrNotFound) {
		t.Fatalf("a store that is not active still answers: %v", err)
	}
	if tid, err := s.ByHost(ctx, "www."+domain); err != nil || tid != b {
		t.Fatalf("the other store must keep answering: %v %v", tid, err)
	}
}

// A domain saved with the www option before the www record exists: the certificate is made
// without www and the merchant is told why www will not open; once the record appears, the
// certificate is made again with www and the store opens on it.
func TestWWWPickedUpWhenRecordAppears(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	tid := register(t, ctx, pool, "w-", suffix)
	s := newTestStore(t, pool)
	domain := "www-" + suffix + ".example.com"
	if _, err := s.set(ctx, tid, domain, true); err != nil {
		t.Fatal(err)
	}
	res := fakeResolver{"cocoorders.com": {"203.0.113.7"}, domain: {"203.0.113.7"}}
	issuer := &fakeIssuer{}
	w := NewWorker(s, res, issuer, "cocoorders.com", t.TempDir(), slog.New(slog.NewTextHandler(io.Discard, nil)))

	d := runUntilChecked(t, ctx, pool, s, w, tid)
	if d.Status != StatusActive || d.Message == "" || len(issuer.names) != 1 || issuer.names[0] != domain {
		t.Fatalf("without the www record: %+v %v", d, issuer.names)
	}
	// The merchant is told once, however many checks find the same problem.
	runUntilChecked(t, ctx, pool, s, w, tid)
	var told int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE tenant_id = $1 AND kind = 'domain'`, tid).Scan(&told); err != nil || told != 1 {
		t.Fatalf("domain notifications = %d %v, want 1", told, err)
	}

	res["www."+domain] = []string{"203.0.113.7"}
	d = runUntilChecked(t, ctx, pool, s, w, tid)
	if d.Status != StatusActive || d.Message != "" || len(issuer.names) != 2 || issuer.names[1] != "www."+domain {
		t.Fatalf("after the record appears: %+v %v", d, issuer.names)
	}
	if got, err := s.ByHost(ctx, "www."+domain); err != nil || got != tid {
		t.Fatalf("www host: %v %v", got, err)
	}
}

// Every shape a host arrives in (case, port, the DNS root dot, spaces) finds the same store, on its
// own domain and on its platform subdomain; reserved and missing names find nothing.
func TestByHostShapes(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	a := register(t, ctx, pool, "hs", suffix)
	s := newTestStore(t, pool)
	s.ServeSubdomains("cocoorders.com")
	domain := "shapes-" + suffix + ".example.com"
	if _, err := s.set(ctx, a, domain, true); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE store_domains SET status = 'active' WHERE tenant_id = $1`, a); err != nil {
		t.Fatal(err)
	}
	sub := "hs" + suffix + ".cocoorders.com"
	for _, h := range []string{domain, strings.ToUpper(domain), domain + ".", domain + ":443", " " + domain + " ", "www." + domain, "WWW." + domain + ".", sub, strings.ToUpper(sub), sub + ".", sub + ":8080"} {
		if tid, err := s.ByHost(ctx, h); err != nil || tid != a {
			t.Errorf("%q: %v %v", h, tid, err)
		}
	}
	for _, h := range []string{"", ".", "cocoorders.com", "www.cocoorders.com", "dashboard.cocoorders.com", "api.cocoorders.com", "nobody-" + suffix + ".cocoorders.com", "x.hs" + suffix + ".cocoorders.com", "hs" + suffix + ".cocoorders.com.evil.example", "evil" + domain, "www.www." + domain} {
		if _, err := s.ByHost(ctx, h); !errors.Is(err, ErrNotFound) {
			t.Errorf("%q must find nothing: %v", h, err)
		}
	}
}

// A store moving in: while its previous website has the domain, the TXT records make the
// certificate; the store opens the moment the record changes, and only then do its other
// addresses move to the domain.
func TestDomainReadyBeforeSwitch(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	tid := register(t, ctx, pool, "move-", suffix)
	s := newTestStore(t, pool)
	s.ServeSubdomains("cocoorders.com")
	domain := "move" + suffix + ".com"
	if _, err := s.set(ctx, tid, domain, true); err != nil {
		t.Fatal(err)
	}
	res := fakeResolver{"cocoorders.com": {"203.0.113.7"}, domain: {"198.51.100.1"}, "www." + domain: {"198.51.100.1"}}
	issuer := &fakeIssuer{}
	w := NewWorker(s, res, issuer, "cocoorders.com", t.TempDir(), slog.New(slog.NewTextHandler(io.Discard, nil)))

	d := runUntilChecked(t, ctx, pool, s, w, tid)
	if d.Status != StatusPending || d.Order == nil || len(d.Order.TXT) != 2 || d.CertPEM != "" {
		t.Fatalf("waiting for the TXT records: %+v", d)
	}
	if _, err := s.ByHost(ctx, domain); !errors.Is(err, ErrNotFound) {
		t.Fatalf("an unproved domain opened: %v", err)
	}
	// One record of the two is not enough, and the order stays the same one.
	res["_acme-challenge."+domain] = []string{"other", "proof-1"}
	if d = runUntilChecked(t, ctx, pool, s, w, tid); d.Status != StatusPending || issuer.orders != 1 {
		t.Fatalf("one record of two: %+v, %d orders", d, issuer.orders)
	}
	// A refused check asks for a new record.
	res["_acme-challenge.www."+domain] = []string{"proof-1"}
	issuer.refuse = true
	if d = runUntilChecked(t, ctx, pool, s, w, tid); d.Status != StatusFailed || d.Order != nil {
		t.Fatalf("refused: %+v", d)
	}
	if d = runUntilChecked(t, ctx, pool, s, w, tid); d.Order == nil || d.Order.TXT[0].Value != "proof-2" {
		t.Fatalf("new record: %+v", d)
	}
	res["_acme-challenge."+domain], res["_acme-challenge.www."+domain] = []string{"proof-2"}, []string{"proof-2"}
	if d = runUntilChecked(t, ctx, pool, s, w, tid); d.Status != StatusReady || d.CertPEM == "" || d.Order != nil {
		t.Fatalf("ready: %+v", d)
	}
	main := func(host, want string) {
		t.Helper()
		if got, dom, err := s.Main(ctx, host); err != nil || got != tid || dom != want {
			t.Fatalf("Main(%s) = %v %q %v, want %q", host, got, dom, err, want)
		}
	}
	main(domain, "") // opens already, so the switch has no gap
	main("www."+domain, "")
	main("move-"+suffix+".cocoorders.com", "") // not moved while the previous website has the domain

	// The record changes: active with the same certificate, and the other addresses move to it.
	issuer.names = nil
	res[domain], res["www."+domain] = []string{"203.0.113.7"}, []string{"203.0.113.7"}
	if d = runUntilChecked(t, ctx, pool, s, w, tid); d.Status != StatusActive || issuer.names != nil {
		t.Fatalf("after the switch: %+v, issued again for %v", d, issuer.names)
	}
	main("move-"+suffix+".cocoorders.com", domain)
	main("www."+domain, domain)
	// The record leaves again: the platform address opens the store itself, never a dead domain.
	res[domain] = []string{"198.51.100.1"}
	if d = runUntilChecked(t, ctx, pool, s, w, tid); d.Status != StatusActive {
		t.Fatalf("away: %+v", d)
	}
	main("move-"+suffix+".cocoorders.com", "")
	// A check that could not read the platform's own address changes nothing.
	delete(res, "cocoorders.com")
	runUntilChecked(t, ctx, pool, s, w, tid)
	main("move-"+suffix+".cocoorders.com", "")
}
