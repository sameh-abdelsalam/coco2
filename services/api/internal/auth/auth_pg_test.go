package auth

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/google/uuid"

	"koko/services/api/internal/platform/testdb"
)

// Tests against a real PostgreSQL. Skipped without TEST_DATABASE_URL.

// A store name may hold any character a JSON string can carry; the saved store link is built by
// the JSON encoder, so a control character or a quote in the name never breaks the sign-up.
func TestRegisterSavesStoreJSONBuiltByTheEncoder(t *testing.T) {
	pool := testdb.Open(t)
	s := NewPGStore(pool).WithStoreHost("https://example.test")
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	name := "متجر \u0001 \"النور\"\n\\"
	u, err := s.RegisterTenantAndOwner(ctx, name, "q-"+suffix, "المالك", "", "owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatalf("register with a hard name: %v", err)
	}
	var raw string
	if err := pool.QueryRow(ctx, `SELECT store::text FROM store_settings WHERE tenant_id = $1`, u.TenantID).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	var saved struct {
		Active bool   `json:"active"`
		Name   string `json:"name"`
		Link   string `json:"link"`
	}
	if err := json.Unmarshal([]byte(raw), &saved); err != nil {
		t.Fatalf("the saved store is not JSON: %v (%s)", err, raw)
	}
	if !saved.Active || saved.Name != name || !strings.HasPrefix(saved.Link, "https://example.test/store/q-"+suffix) {
		t.Fatalf("saved store = %+v", saved)
	}
}
