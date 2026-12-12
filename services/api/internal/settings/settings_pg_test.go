package settings

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
)

// A settings-page save merges tracking secrets with what is stored at save time: the Meta
// pixel and token from the automatic connect survive a save that carries neither.
func TestSaveDashboardKeepsConnectedMeta(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "se-"+suffix, "المالك", "", "se-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	store := NewStore(pool)
	if _, err := store.Save(ctx, u.TenantID, Settings{Tracking: json.RawMessage(
		`{"meta":{"enabled":true,"id":"42","token":"SECRET","source":"meta"}}`)}); err != nil {
		t.Fatal(err)
	}
	got, err := store.SaveDashboard(ctx, u.TenantID, Settings{Tracking: json.RawMessage(
		`{"meta":{"enabled":false},"tiktok":{"enabled":true,"id":"7"}}`)})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(got.Tracking), `"id":"42"`) || !strings.Contains(string(got.Tracking), `"token":"SECRET"`) {
		t.Fatalf("connected Meta lost on save: %s", got.Tracking)
	}
}
