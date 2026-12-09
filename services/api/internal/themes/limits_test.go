package themes

import (
	"errors"
	"testing"
)

// Hostile templates are refused or stopped, ordinary ones render as before (production review 2026-12-09).
func TestTemplateLimits(t *testing.T) {
	for name, src := range map[string]string{
		"include reads a server file": `{% include "../../../../etc/hostname" %}`,
		"nested loops":                `{% for a in (1..500) %}{% for b in (1..500) %}{% for c in (1..500) %}{% endfor %}{% endfor %}{% endfor %}`,
	} {
		if err := Check(src, Untrusted); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s: Check = %v", name, err)
		}
	}
	for name, src := range map[string]string{
		"page too big":        `{% for a in (1..500) %}{% for i in (1..1000) %}xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx{% endfor %}{% endfor %}`,
		"append doubles":      `{% assign s = "ab" %}{% for i in (1..60) %}{% assign s = s | append: s %}{% endfor %}`,
		"capture doubles":     `{% capture a %}x{% endcapture %}{% for i in (1..60) %}{% capture a %}{{a}}{{a}}{% endcapture %}{% endfor %}`,
		"replace grows":       `{% assign s = "aaaaaaaaaaaaaaaa" %}{% for i in (1..20) %}{% assign s = s | replace: "a", "aaaa" %}{% endfor %}`,
		"replace_first grows": `{% capture b %}{% for i in (1..300) %}bbbbbbbbbb{% endfor %}{% endcapture %}{% assign s = "a" %}{% for i in (1..500) %}{% assign s = s | replace_first: "a", b | append: "a" %}{% endfor %}`,
		"concat doubles":      `{% assign l = "a" | split: "," %}{% for i in (1..30) %}{% assign l = l | concat: l %}{% endfor %}`,
	} {
		if _, err := Render(src, map[string]any{}, nil); err == nil {
			t.Errorf("%s: rendered", name)
		}
	}
	out, err := Render(`{%- for i in (1..10000000) limit:3 -%}{{i}}{%- endfor -%}|{% for i in (1..9) limit: n %}{{i}}{% endfor %}|{% for i in (1..3) limit: -1 %}{{i}}{% endfor %}|{% capture c %}hi{% endcapture %}{{c}}|{{ "a,b" | split: "," | join: "-" }}`,
		map[string]any{"n": 100000}, nil)
	if err != nil || out != "123|123456789|123|hi|a-b" {
		t.Fatalf("ordinary template: %q %v", out, err)
	}
}
