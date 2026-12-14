package themes

import (
	"strings"
	"testing"
)

func TestCleanStripsScripts(t *testing.T) {
	AllowCSSHosts("cdn.example") // the image storage
	in := `<section class="hero" data-coco-add="p1"><a href="jav&#x61;script:alert(1)">x</a>` +
		`<img src="https://cdn.example/a.jpg" onerror="alert(1)" alt="a"><script>alert(1)</script>` +
		`<svg onload="alert(1)" viewBox="0 0 24 24"><path d="M1 1"/></svg><form action="https://evil"><input></form><h2 style="color:red">عرض</h2></section>`
	out := Clean(in)
	for _, bad := range []string{"<script", "onerror", "onload", "javascript", "<form", "alert(1)<"} {
		if strings.Contains(strings.ToLower(out), bad) {
			t.Errorf("%q left in %s", bad, out)
		}
	}
	for _, keep := range []string{`class="hero"`, `data-coco-add="p1"`, `src="https://cdn.example/a.jpg"`, "عرض", "color: red", `<path d="M1 1"`} {
		if !strings.Contains(out, keep) {
			t.Errorf("%q missing from %s", keep, out)
		}
	}
}

// A backslash or tab address reads as protocol-relative in a browser, and an SVG paint
// server may not point outside: both are dropped, a same-page fragment stays.
func TestCleanDropsDisguisedOutsideAddresses(t *testing.T) {
	out := Clean(`<img srcset="/\evil.example/x.gif 1x"><img src="/&#9;/evil.example/y.gif">` +
		`<svg viewBox="0 0 1 1"><path d="M0 0" fill="url(https://evil.example/p)"/><path d="M0 0" fill="url(#grad)"/></svg>`)
	if strings.Contains(out, "evil.example") {
		t.Fatalf("outside address kept: %s", out)
	}
	if !strings.Contains(out, `fill="url(#grad)"`) {
		t.Fatalf("same-page paint server dropped: %s", out)
	}
}

func TestCleanBlankLinksGetNoopener(t *testing.T) {
	out := Clean(`<a href="https://example.com" target="_blank">x</a>`)
	if !strings.Contains(out, `rel="noopener noreferrer"`) {
		t.Fatalf("blank link without noopener: %s", out)
	}
}
