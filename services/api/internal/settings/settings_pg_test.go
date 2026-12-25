package settings

import (
	"context"
	"encoding/json"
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
	// Digits typed in Arabic are saved in English: customers read the store's phone and announcement.
	digits, err := store.Save(ctx, u.TenantID, Settings{Store: json.RawMessage(`{"phone":"٠١٠١٢٣٤٥٦٧٨","announcement":"خصم ١٠%"}`)})
	var st struct{ Phone, Announcement string }
	if err != nil || json.Unmarshal(digits.Store, &st) != nil || st.Phone != "01012345678" || st.Announcement != "خصم 10%" {
		t.Fatalf("store digits: %s %v", digits.Store, err)
	}
	if _, err := store.Save(ctx, u.TenantID, Settings{Tracking: json.RawMessage(
		`{"meta":{"enabled":true,"id":"42","token":"SECRET","source":"meta"}}`)}); err != nil {
		t.Fatal(err)
	}
	got, err := store.SaveDashboard(ctx, u.TenantID, Settings{Tracking: json.RawMessage(
		`{"meta":{"enabled":false},"tiktok":{"enabled":true,"id":"7"}}`)})
	if err != nil {
		t.Fatal(err)
	}
	var tr struct {
		Meta struct{ ID, Token string } `json:"meta"`
	}
	if err := json.Unmarshal(got.Tracking, &tr); err != nil || tr.Meta.ID != "42" || tr.Meta.Token != "SECRET" {
		t.Fatalf("connected Meta lost on save: %s", got.Tracking)
	}
}

// The guided setup is saved alone: no other section moves, and saving them never clears it.
func TestSaveSetup(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "su-"+suffix, "المالك", "", "su-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	store := NewStore(pool)
	if _, err := store.Save(ctx, u.TenantID, Settings{Store: json.RawMessage(`{"phone":"01012345678"}`)}); err != nil {
		t.Fatal(err)
	}
	got, err := store.SaveDashboard(ctx, u.TenantID, Settings{Setup: json.RawMessage(`{"reviewed":["store"],"hidden":true}`)})
	if err != nil {
		t.Fatal(err)
	}
	var st struct{ Phone string }
	if json.Unmarshal(got.Store, &st) != nil || st.Phone != "01012345678" {
		t.Fatalf("store section moved: %s", got.Store)
	}
	got, err = store.SaveDashboard(ctx, u.TenantID, Settings{OrderFlow: json.RawMessage(`{"returnWindowDays":7}`)})
	var su setup
	if err != nil || json.Unmarshal(got.Setup, &su) != nil || !su.Hidden || len(su.Reviewed) != 1 {
		t.Fatalf("setup lost: %s %v", got.Setup, err)
	}
}
