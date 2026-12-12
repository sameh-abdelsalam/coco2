package db

import (
	"strings"
	"testing"
	"testing/fstest"

	"coco/services/api/migrations"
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


// A migration number is four digits and taken once: anything else sorts out of order or
// applies in name order, so loading refuses it before a server can apply it.
func TestLoadMigrationsRejectsBadNumbers(t *testing.T) {
	pair := func(name string) fstest.MapFS {
		return fstest.MapFS{
			name + ".up.sql":   {Data: []byte("SELECT 1;")},
			name + ".down.sql": {Data: []byte("SELECT 1;")},
		}
	}
	for name, fsys := range map[string]fstest.MapFS{
		"three digits": pair("103_late"),
		"no number":    pair("init"),
		"duplicate": func() fstest.MapFS {
			f := pair("0103_one")
			for k, v := range pair("0103_two") {
				f[k] = v
			}
			return f
		}(),
	} {
		if _, err := LoadMigrations(fsys); err == nil {
			t.Errorf("%s: LoadMigrations accepted it", name)
		}
	}
	if _, err := LoadMigrations(pair("0103_fine")); err != nil {
		t.Errorf("0103_fine: %v", err)
	}
}
