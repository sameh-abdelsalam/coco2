package db

import (
	"strings"
	"testing"

	"koko/services/api/migrations"
)

func TestLoadMigrations(t *testing.T) {
	migs, err := LoadMigrations(migrations.FS)
	if err != nil {
		t.Fatalf("LoadMigrations failed: %v", err)
	}
	if len(migs) == 0 {
		t.Fatal("expected at least one migration")
	}
	if migs[0].Version != "0001_init" {
		t.Fatalf("expected 0001_init first, got %s", migs[0].Version)
	}
	if !strings.Contains(migs[0].UpSQL, "CREATE TABLE IF NOT EXISTS tenants") {
		t.Fatal("0001_init.up.sql missing tenants table")
	}
	if !strings.Contains(migs[0].DownSQL, "DROP TABLE IF EXISTS tenants") {
		t.Fatal("0001_init.down.sql missing drop tenants")
	}
}
