package themes

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// A full theme (owner, 2026-12-09) builds every store page from a blank page: the layout wraps each
// page between the header and the footer. A design is a full theme when it has a layout. Order math,
// payment and tracking stay platform blocks the theme places with data-coco-* attributes.

// FullPages are the templates of a full theme, in the order the contract lists them.
var FullPages = []string{"layout", "header", "footer", "home", "product", "category", "products", "search", "cart", "checkout", "track", "not_found"}

// StorePages are the pages a visit asks for (layout, header and footer only wrap them).
var StorePages = FullPages[3:]

var requiredPages = []string{"layout", "home", "product", "category", "cart", "checkout", "track"}

// requiredBlocks: the page must place one of these platform blocks, or customers could not order.
var requiredBlocks = map[string][]string{
	"product":  {"data-coco-add-to-cart", "data-coco-order-form"},
	"cart":     {"data-coco-cart"},
	"checkout": {"data-coco-checkout"},
	"track":    {"data-coco-track"},
}

// IsFull says whether d is a full theme.
func (d Design) IsFull() bool { return d.Sections["layout"] != "" }

func isFullPage(key string) bool {
	for _, p := range FullPages {
		if p == key {
			return true
		}
	}
	return false
}

// FullProblems lists what a full theme misses (pages, platform blocks, the layout's page slot),
// keyed like Validate. Empty when d is not a full theme.
func (d Design) FullProblems() map[string]string {
	f := map[string]string{}
	if !d.IsFull() {
		return f
	}
	for _, p := range requiredPages {
		if strings.TrimSpace(d.Sections[p]) == "" {
			f["sections."+p] = "صفحة مطلوبة في الثيم الكامل."
		}
	}
	if !strings.Contains(d.Sections["layout"], "content_for_page") {
		f["sections.layout"] = "ضع {{ content_for_page }} في الإطار: مكانه يظهر محتوى كل صفحة."
	}
	for page, blocks := range requiredBlocks {
		src := d.Sections[page]
		if src == "" {
			continue
		}
		found := false
		for _, b := range blocks {
			found = found || strings.Contains(src, b)
		}
		if !found {
			f["sections."+page] = "ضع في الصفحة عنصر المنصة " + strings.Join(blocks, " أو ") + "، وإلا لا يستطيع الزبون الطلب."
		}
	}
	return f
}

// RenderPage renders one store page of a full theme inside its layout. The layout gets
// content_for_page, content_for_header and content_for_footer, and page_name. A page the theme
// does not have renders not_found's template, else an empty page body.
func RenderPage(d Design, page string, b map[string]any) (string, error) {
	src := d.Sections[page]
	if src == "" {
		src = d.Sections["not_found"]
	}
	return renderIn(d, page, src, b)
}

// InLayout renders a page of the merchant's own (a landing or own page template) inside the full
// theme's layout, with page_name "page".
func InLayout(d Design, body string, b map[string]any) (string, error) {
	return renderIn(d, "page", body, b)
}

func renderIn(d Design, page, src string, b map[string]any) (string, error) {
	local := make(map[string]any, len(b)+4)
	for k, v := range b {
		local[k] = v
	}
	local["page_name"] = page
	settings, _ := d.ThemeData["sections"].(map[string]any)
	part := func(key, source string) (string, error) {
		if source == "" {
			return "", nil
		}
		sec, _ := settings[key].(map[string]any)
		out, err := Render(source, local, sec)
		if err != nil {
			return "", fmt.Errorf("%s: %w", key, err)
		}
		return out, nil
	}
	body, err := part(page, src)
	if err != nil {
		return "", err
	}
	header, err := part("header", d.Sections["header"])
	if err != nil {
		return "", err
	}
	footer, err := part("footer", d.Sections["footer"])
	if err != nil {
		return "", err
	}
	local["content_for_page"], local["content_for_header"], local["content_for_footer"] = body, header, footer
	html, err := Render(d.Sections["layout"], local, nil)
	if err != nil {
		return "", fmt.Errorf("layout: %w", err)
	}
	if !d.Trusted {
		html = Clean(html)
	}
	return html, nil
}

// Checker test-renders a design with the store's real data and lists every problem, keyed like
// Validate (empty: it may be published). Set by the storefront, which owns the store's data.
type Checker func(ctx context.Context, tid uuid.UUID, d Design) (map[string]string, error)

// Problems is a design that may not be published; Fields says exactly what to fix.
type Problems struct{ Fields map[string]string }

func (p *Problems) Error() string { return "design has problems" }

// SetChecker gives the store's test render to publish (all or nothing, owner 2026-12-09).
func (s *Designs) SetChecker(c Checker) { s.checker = c }

// Check runs the store's test render on d (nil problems without a checker).
func (s *Designs) Check(ctx context.Context, tid uuid.UUID, d Design) (map[string]string, error) {
	f := d.FullProblems()
	if s.checker == nil || len(f) > 0 {
		return f, nil
	}
	return s.checker(ctx, tid, d)
}

// MarkBroken records that the live theme failed to render: the whole store shows its built-in
// design until the live design changes (publish, rollback, restore, reset).
func (s *Designs) MarkBroken(ctx context.Context, tid uuid.UUID) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE store_themes SET broken_at = clock_timestamp() WHERE tenant_id = $1`, tid)
		return err
	})
}

// SetPageChecker gives the store's test render of a page draft to PublishPage.
func (s *Designs) SetPageChecker(c func(ctx context.Context, tid uuid.UUID, l Landing) error) {
	s.pageChecker = c
}

// CheckPageDraft test-renders a page draft (nil without a checker or a draft).
func (s *Designs) CheckPageDraft(ctx context.Context, tid uuid.UUID, l Landing) error {
	if s.pageChecker == nil || !l.HasDraft {
		return nil
	}
	return s.pageChecker(ctx, tid, l.AsDraft())
}

// checkStored runs Check on a stored design (rollback, history restore) before it goes live again.
func (s *Designs) checkStored(ctx context.Context, tid uuid.UUID, sections, data []byte, style string) error {
	d := Design{Style: style}
	_ = json.Unmarshal(sections, &d.Sections)
	_ = json.Unmarshal(data, &d.ThemeData)
	f, err := s.Check(ctx, tid, d)
	if err != nil {
		return err
	}
	if len(f) > 0 {
		return &Problems{Fields: f}
	}
	return nil
}
