package themes

import "testing"

// The links keep the search words and the order, the first page has no number, and a sort nobody
// offers falls back to the newest first.
func TestPagination(t *testing.T) {
	p := Pagination("https://s/search", "حقيبة", "price_asc", 2, 24, 60)
	if p["pages"] != 3 || p["total"] != 60 || p["prev_url"] != "https://s/search?q=%D8%AD%D9%82%D9%8A%D8%A8%D8%A9&amp;sort=price_asc" ||
		p["next_url"] != "https://s/search?page=3&amp;q=%D8%AD%D9%82%D9%8A%D8%A8%D8%A9&amp;sort=price_asc" {
		t.Fatalf("middle page: %v", p)
	}
	p = Pagination("https://s/products", "", "<x>", 1, 24, 0)
	first := p["sort_options"].([]any)[0].(map[string]any)
	if p["pages"] != 1 || p["prev_url"] != "" || p["next_url"] != "" || p["sort"] != "newest" || first["active"] != true || first["url"] != "https://s/products" {
		t.Fatalf("empty list: %v", p)
	}
}
