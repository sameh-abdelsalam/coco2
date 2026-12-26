package storekeys

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
)

// The public key is made on first view and recognized; rotating stops the old one; a secret key is
// shown once, recognized, and stops when revoked; another store's id, a tampered key and the key
// of a stopped store never pass; allowed addresses are cleaned and returned with the caller.
func TestStoreKeyLifecycle(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "keys-"+suffix, "المالك", "", "keys-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool)

	conn, err := s.Connection(ctx, u.TenantID)
	if err != nil || !strings.HasPrefix(conn.PublicKey.Display, "pk_live_") || len(conn.SecretKeys) != 0 {
		t.Fatalf("connection: %+v %v", conn, err)
	}
	again, _ := s.Connection(ctx, u.TenantID)
	if again.PublicKey.ID != conn.PublicKey.ID {
		t.Fatal("a second view made another public key")
	}
	pk := conn.PublicKey.Display
	c, err := s.Verify(ctx, pk)
	if err != nil || c.TenantID != u.TenantID || c.Kind != Public {
		t.Fatalf("verify public: %+v %v", c, err)
	}

	rotated, err := s.RotatePublic(ctx, u.TenantID)
	if err != nil || rotated.Display == pk {
		t.Fatalf("rotate: %+v %v", rotated, err)
	}
	if _, err := s.Verify(ctx, pk); !errors.Is(err, ErrInvalidKey) {
		t.Fatalf("old public key still passes: %v", err)
	}

	k, sk, err := s.CreateSecret(ctx, u.TenantID, "خادم المتجر")
	if err != nil || !strings.HasPrefix(sk, "sk_live_") || strings.Contains(k.Display, sk[len(sk)-10:]) {
		t.Fatalf("create secret: %+v %v", k, err)
	}
	if c, err := s.Verify(ctx, sk); err != nil || c.Kind != Secret {
		t.Fatalf("verify secret: %+v %v", c, err)
	}
	if _, err := s.Verify(ctx, sk[:len(sk)-2]+"xx"); !errors.Is(err, ErrInvalidKey) {
		t.Fatalf("tampered key passed: %v", err)
	}
	other := strings.Replace(sk, strings.ReplaceAll(u.TenantID.String(), "-", ""), strings.ReplaceAll(uuid.NewString(), "-", ""), 1)
	if _, err := s.Verify(ctx, other); !errors.Is(err, ErrInvalidKey) {
		t.Fatalf("key with another store passed: %v", err)
	}
	if ok, err := s.RevokeSecret(ctx, u.TenantID, k.ID); !ok || err != nil {
		t.Fatalf("revoke: %v %v", ok, err)
	}
	if _, err := s.Verify(ctx, sk); !errors.Is(err, ErrInvalidKey) {
		t.Fatalf("revoked secret passed: %v", err)
	}

	list, err := s.SetOrigins(ctx, u.TenantID, []string{"https://www.MyStore.com/shop", "mystore.com", "localhost:3000", ""})
	if err != nil || len(list) != 2 || list[0] != "mystore.com" || list[1] != "localhost:3000" {
		t.Fatalf("origins: %v %v", list, err)
	}
	if _, err := s.SetOrigins(ctx, u.TenantID, []string{"not a host"}); !errors.Is(err, ErrBadHost) {
		t.Fatalf("bad host accepted: %v", err)
	}
	c, err = s.Verify(ctx, rotated.Display)
	if err != nil || len(c.Origins) != 2 {
		t.Fatalf("caller origins: %+v %v", c, err)
	}
	// A key stops working when its store is no longer active (A38), like the slug lookup.
	if _, err := pool.Exec(ctx, `UPDATE tenants SET status = 'suspended' WHERE id = $1`, u.TenantID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Verify(ctx, rotated.Display); !errors.Is(err, ErrInvalidKey) {
		t.Fatalf("key of a stopped store passed: %v", err)
	}
	if info, err := s.Info(ctx, u.TenantID); err != nil || info.Slug != "keys-"+suffix {
		t.Fatalf("info: %+v %v", info, err)
	}
}

// The platform store opens a store from its link name: the lookup makes the public key the first
// time and returns the same one after; an unknown name is not found; the platform address is
// accepted for every store next to its own addresses.
func TestStoreBySlug(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	slug := "slug-" + suffix
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, slug, "المالك", "", slug+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool)
	s.AllowPlatform("https://www.CocoOrders.com/store/")

	p, err := s.BySlug(ctx, strings.ToUpper(slug))
	if err != nil || p.Slug != slug || !strings.HasPrefix(p.PublicKey, "pk_live_") {
		t.Fatalf("by slug: %+v %v", p, err)
	}
	again, _ := s.BySlug(ctx, slug)
	if again.PublicKey != p.PublicKey {
		t.Fatal("a second lookup made another public key")
	}
	// A visitor waits for nobody: someone changing the store's keys does not close its door.
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('storekeys:' || (SELECT id::text FROM tenants WHERE slug = $1)))`, slug); err != nil {
		t.Fatal(err)
	}
	quick, cancel := context.WithTimeout(ctx, 2*time.Second)
	_, err = s.BySlug(quick, slug)
	cancel()
	_ = tx.Rollback(ctx)
	if err != nil {
		t.Fatalf("a visitor waited for the store's keys: %v", err)
	}
	if _, err := s.BySlug(ctx, "no-such-"+suffix); !errors.Is(err, ErrStoreNotFound) {
		t.Fatalf("unknown slug: %v", err)
	}
	c, err := s.Verify(ctx, p.PublicKey)
	if err != nil || c.TenantID != u.TenantID || !Allowed("https://cocoorders.com", c.Origins) || Allowed("https://evil.example", c.Origins) {
		t.Fatalf("platform origin: %+v %v", c, err)
	}
}

// The store app asks by-host with whatever the browser has; every shape finds the store, a reserved
// or missing name finds nothing.
func TestStoreByHostShapes(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	slug := "host-" + suffix
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, slug, "المالك", "", slug+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	domain := slug + ".example.com"
	if _, err := pool.Exec(ctx, `INSERT INTO store_domains (tenant_id, domain, status, with_www) VALUES ($1, $2, 'active', true)`, u.TenantID, domain); err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool)
	s.ServeSubdomains("cocoorders.com")
	for _, h := range []string{domain, strings.ToUpper(domain), domain + ".", "www." + domain, slug + ".cocoorders.com", strings.ToUpper(slug) + ".CocoOrders.com.", slug + ".cocoorders.com:443"} {
		if p, err := s.ByHost(ctx, h); err != nil || p.Slug != slug {
			t.Errorf("%q: %+v %v", h, p, err)
		}
	}
	for _, h := range []string{"", "cocoorders.com", "www.cocoorders.com", "api.cocoorders.com", "none-" + suffix + ".cocoorders.com", "www.www." + domain, "x" + domain} {
		if _, err := s.ByHost(ctx, h); !errors.Is(err, ErrStoreNotFound) {
			t.Errorf("%q must find nothing: %v", h, err)
		}
	}
}

// A store whose subscription ended is paused for 3 days (the customer sees it stopped), then gone;
// a payment opens it again (owner 2026-12-11).
func TestStoreStateBySubscription(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	slug := "state-" + suffix
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, slug, "المالك", "", slug+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool)
	for _, c := range []struct {
		until string
		want  error
	}{{"NOW() - INTERVAL '1 day'", ErrStorePaused}, {"NOW() - INTERVAL '4 days'", ErrStoreNotFound}, {"NULL", ErrStoreNotFound}, {"NOW() + INTERVAL '1 day'", nil}} {
		if _, err := pool.Exec(ctx, `UPDATE tenants SET paid_until = `+c.until+` WHERE id = $1`, u.TenantID); err != nil {
			t.Fatal(err)
		}
		if _, err := s.BySlug(ctx, slug); !errors.Is(err, c.want) {
			t.Fatalf("paid_until %s: got %v, want %v", c.until, err, c.want)
		}
	}
}

// First views at the same moment make one public key between them, not one each.
func TestConnectionConcurrentFirstView(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "race-"+suffix, "المالك", "", "race-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool)
	ids := make([]uuid.UUID, 8)
	var wg sync.WaitGroup
	for i := range ids {
		wg.Add(1)
		go func() {
			defer wg.Done()
			c, err := s.Connection(ctx, u.TenantID)
			if err != nil {
				t.Error(err)
				return
			}
			ids[i] = c.PublicKey.ID
		}()
	}
	wg.Wait()
	for _, id := range ids {
		if id == uuid.Nil || id != ids[0] {
			t.Fatalf("concurrent first views made different keys: %v", ids)
		}
	}
}
