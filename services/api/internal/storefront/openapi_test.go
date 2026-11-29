package storefront

import (
	"os"
	"regexp"
	"strings"
	"testing"
)

// Every public storefront route in handler.go is documented in services/api/openapi.yaml, so the
// file a developer generates a client from never misses a route (storefront plan S6).
func TestOpenAPICoversStorefrontRoutes(t *testing.T) {
	code, err := os.ReadFile("handler.go")
	if err != nil {
		t.Fatal(err)
	}
	spec, err := os.ReadFile("../../openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	route := regexp.MustCompile(`r(?:\.With\(.*?\)\))?\.(Get|Post|Patch|Put|Delete)\("(/[^"]*)"`)
	doc := string(spec)
	found := route.FindAllStringSubmatch(string(code), -1)
	if len(found) < 12 {
		t.Fatalf("read only %d routes from handler.go; the pattern needs updating", len(found))
	}
	for _, m := range found {
		path := "/storefront" + m[2]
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
