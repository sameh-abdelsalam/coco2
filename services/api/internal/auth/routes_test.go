package auth

import (
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// Addresses the owner alone uses: closed to members on purpose, so they have no rule.
var ownerOnly = regexp.MustCompile(`^/(employees|settings|theme|pages|whatsapp|team|store-connection|domain|webhooks|meta|subscription|design-requests|managers|audit|pay-devices/(link|\{id\})|carriers($|/\{id\}/(connect|statement)))`)

// Packages whose addresses are outside /admin (customers, phones' pages, the platform's own panel).
var outside = regexp.MustCompile(`^(auth|storefront|platformadmin|mcp|seo|msglinks|storekeys|domains|events)$`)

// Addresses outside /admin in a package that also has admin ones.
var public = regexp.MustCompile(`^/(go/|pay/|webhooks/|carrier-hooks/|newsletter$)`)

// Inside the /manager-auth route group.
var managerAuth = regexp.MustCompile(`^/(status|verify|setup)`)

var routeCall = regexp.MustCompile(`\.(Get|Post|Put|Patch|Delete)\("(/[^"]+)"`)

// Every dashboard address is either given to a permission or the owner's on purpose. One that is
// neither is closed to the team without anyone deciding it (the refusal mark was, until 2026-12-25).
func TestEveryAdminRouteIsDecided(t *testing.T) {
	seen := 0
	err := filepath.WalkDir("..", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		pkg := strings.Split(filepath.ToSlash(path), "/")[1]
		if outside.MatchString(pkg) {
			return nil
		}
		src, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		for _, m := range routeCall.FindAllStringSubmatch(string(src), -1) {
			route := m[2]
			if public.MatchString(route) || (pkg == "managerauth" && managerAuth.MatchString(route)) {
				continue
			}
			seen++
			if _, listed := RequiredPermissions(strings.ToUpper(m[1]), "/api/v1/admin"+route); !listed && !ownerOnly.MatchString(route) {
				t.Errorf("%s %s (%s): give it a rule in permissions.go, or add it to ownerOnly", m[1], route, pkg)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if seen < 100 {
		t.Fatalf("read only %d addresses", seen)
	}
}
