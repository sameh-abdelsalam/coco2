package storefront

import (
	"bytes"
	"os"
	"regexp"
	"strings"
	"testing"
)

// Every public storefront route in handler.go is documented in services/api/openapi.yaml, so the
// file a developer generates a client from never misses a route (storefront plan S6).
func TestOpenAPICoversStorefrontRoutes(t *testing.T) {
	var code []byte
	for _, f := range []string{"handler.go", "../newsletter/newsletter.go", "../storekeys/handler.go"} {
		part, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		// The other packages also hold dashboard routes: only their StorefrontRoutes and after are public.
		if f != "handler.go" {
			if k := strings.Index(string(part), "StorefrontRoutes("); k >= 0 {
				part = part[k:]
			}
		}
		code = append(code, part...)
	}
	spec, err := os.ReadFile("../../openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	route := regexp.MustCompile(`r(?:\.With\(.*\))?\.(Get|Post|Patch|Put|Delete)\("(/[^"]*)"`)
	doc := string(spec)
	found := route.FindAllStringSubmatch(string(code), -1)
	if len(found) < 17 {
		t.Fatalf("read only %d routes from handler.go; the pattern needs updating", len(found))
	}
	for _, m := range found {
		path := m[2]
		if !strings.HasPrefix(path, "/stores/") {
			path = "/storefront" + path
		}
		method := strings.ToLower(m[1])
		i := strings.Index(doc, "\n  "+path+":\n")
		if i < 0 {
			t.Errorf("openapi.yaml misses %s %s", m[1], path)
			continue
		}
		rest := doc[i+len(path)+4:]
		if j := strings.Index(rest, "\n  /"); j >= 0 {
			rest = rest[:j]
		}
		if !strings.Contains(rest, "\n    "+method+":") {
			t.Errorf("openapi.yaml misses %s %s", m[1], path)
		}
	}
}

// And the other way: a documented public route that no handler serves is a lie a client
// generator would build on (a removed route lived in the spec this way).
func TestOpenAPIStorefrontRoutesExist(t *testing.T) {
	spec, err := os.ReadFile("../../openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	var code []byte
	for _, f := range []string{"handler.go", "../newsletter/newsletter.go", "../storekeys/handler.go"} {
		part, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		code = append(code, part...)
	}
	served := map[string]bool{}
	route := regexp.MustCompile(`r(?:\.With\(.*\))?\.(Get|Post|Patch|Put|Delete)\("(/[^"]*)"`)
	for _, m := range route.FindAllStringSubmatch(string(code), -1) {
		path := m[2]
		if !strings.HasPrefix(path, "/stores/") {
			path = "/storefront" + path
		}
		served[strings.ToLower(m[1])+" "+path] = true
	}
	spec, _, _ = bytes.Cut(spec, []byte("\nwebhooks:")) // what the platform sends, not serves
	pathRe := regexp.MustCompile(`(?m)^  (/(?:storefront|stores)/[^:]*):$`)
	methodRe := regexp.MustCompile(`(?m)^    (get|post|patch|put|delete):$`)
	paths := pathRe.FindAllStringSubmatchIndex(string(spec), -1)
	if len(paths) < 15 {
		t.Fatalf("read only %d documented paths; the pattern needs updating", len(paths))
	}
	for i, loc := range paths {
		path := string(spec)[loc[2]:loc[3]]
		end := len(spec)
		if i+1 < len(paths) {
			end = paths[i+1][0]
		}
		for _, m := range methodRe.FindAllStringSubmatch(string(spec)[loc[1]:end], -1) {
			if !served[m[1]+" "+path] {
				t.Errorf("openapi.yaml documents %s %s but no handler serves it", m[1], path)
			}
		}
	}
}
