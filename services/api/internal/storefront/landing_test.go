package storefront

import (
	"testing"

	"coco/services/api/internal/themes"
)

// The page binding escapes the page's own texts like every store text, so a title with
// markup shows as text in the template, never as HTML.
func TestPageBindingEscapes(t *testing.T) {
	b := pageBinding(themes.Landing{Slug: "offer", Title: `عرض <b>كبير</b>`, Description: `خصم "اليوم"`})
	if b["title"] != "عرض &lt;b&gt;كبير&lt;/b&gt;" || b["description"] != "خصم &#34;اليوم&#34;" || b["slug"] != "offer" {
		t.Fatalf("page binding: %+v", b)
	}
}
