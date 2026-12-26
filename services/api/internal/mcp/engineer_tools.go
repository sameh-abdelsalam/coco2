package mcp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"

	"coco/services/api/internal/themes"
)

// Engineering tools (owner 2026-12-10: the AI works like a senior front-end engineer): start from a
// complete working theme, change exact parts instead of resending whole templates, and see the
// real HTML a page renders to before the merchant does.

// Renderer renders a design or an own page with the store's real data (the storefront owns it).
type Renderer interface {
	RenderDesign(ctx context.Context, tid uuid.UUID, d themes.Design, a themes.Ask) (string, error)
	RenderOwnPage(ctx context.Context, tid uuid.UUID, l themes.Landing, body string) (string, error)
}

// WithRenderer lets render_page show the store's pages.
func (s *Server) WithRenderer(r Renderer) *Server {
	s.renderer = r
	return s
}

// maxRendered is how much of a rendered page render_page returns: enough to check any page,
// small enough for an AI's context.
const maxRendered = 60 << 10

// edit is one exact find and replace.
type edit struct {
	In         string `json:"in"`
	Old        string `json:"old"`
	New        string `json:"new"`
	ReplaceAll bool   `json:"replaceAll"`
}

func init() {
	str := map[string]any{"type": "string"}
	edits := func(targets string) map[string]any {
		return map[string]any{"type": "array", "minItems": 1, "items": obj(map[string]any{
			"in":         map[string]any{"type": "string", "description": targets},
			"old":        map[string]any{"type": "string", "description": "Exact text to find, copied from get_design or get_page (spaces and new lines included). Must occur once unless replaceAll."},
			"new":        map[string]any{"type": "string", "description": "The text to put in its place; empty deletes old."},
			"replaceAll": map[string]any{"type": "boolean"},
		}, "in", "old", "new")}
	}
	tools = append(tools,
		tool{"get_starter_theme", "A complete, working full theme (every page, every platform block, right to left, mobile first, prices read the right way, the order form styled light). Start a new theme from it: read it, then REWRITE its look for this store (layout, colors, type, sections) and save it with save_design. It passes every check as it is.", obj(map[string]any{})},
		tool{"edit_design", "Changes exact parts of the current design (the draft, or the live design when there is none) and saves the result as a DRAFT, like save_design. Each edit finds old in one template (in: a page key such as home, product, header, layout) or in the CSS (in: style) and puts new in its place. All edits apply or none. Use it for small and medium changes instead of resending whole templates.", obj(map[string]any{
			"edits": edits("A full-theme template key (layout, header, footer, home, product, category, products, search, cart, checkout, track, not_found) or style."),
		}, "edits")},
		tool{"edit_page", "Changes exact parts of an own or landing page (its draft, or its live version when there is no draft) and saves it as the page's DRAFT with a preview link. in: body or style. All edits apply or none.", obj(map[string]any{
			"id":    str,
			"edits": edits("body or style."),
		}, "id", "edits")},
		tool{"render_page", "Renders a page with the store's real data and returns the HTML customers would get (after the platform's safety cleaning, so you see exactly what survives), or the exact error. Use it after every save to check your work before you send the preview link. page: home, product, category, products, search, cart, checkout, track, not_found (ref: a product or category id, else the first one; q: the search words; pageNo and sort (newest, price_asc, price_desc) on the pages that list products). pageId: an own or landing page instead. The draft is shown when there is one; live: true shows the live version.", obj(map[string]any{
			"page": str, "ref": str, "q": str, "pageNo": map[string]any{"type": "integer"}, "sort": str, "pageId": str, "live": map[string]any{"type": "boolean"},
		})},
	)
}

// applyEdits runs edits on the texts get gives and set keeps, all or nothing; the message says
// exactly which edit failed and why.
func applyEdits(list []edit, get func(in string) (string, bool), set func(in, v string)) string {
	// Bounded: a replace-all chain can otherwise expand a text far past the request size
	// that carried it, in memory, before any design check sees it.
	if len(list) > 200 {
		return "تعديلات كثيرة في مرة واحدة (200 بحد أقصى). قسّمها."
	}
	work := map[string]string{}
	for i, e := range list {
		cur, ok := work[e.In]
		if !ok {
			if cur, ok = get(e.In); !ok {
				return fmt.Sprintf("التعديل %d: المكان %q غير معروف.", i+1, e.In)
			}
		}
		if e.Old == "" {
			return fmt.Sprintf("التعديل %d: old فارغ. انسخ النص المطلوب تغييره كما هو.", i+1)
		}
		switch n := strings.Count(cur, e.Old); {
		case n == 0:
			return fmt.Sprintf("التعديل %d: النص old غير موجود في %s. اقرأ النص الحالي (get_design أو get_page) وانسخه كما هو بمسافاته.", i+1, e.In)
		case n > 1 && !e.ReplaceAll:
			return fmt.Sprintf("التعديل %d: النص old موجود %d مرات في %s. زد عليه ما حوله ليصبح فريدًا، أو أرسل replaceAll.", i+1, n, e.In)
		}
		if e.ReplaceAll {
			work[e.In] = strings.ReplaceAll(cur, e.Old, e.New)
		} else {
			work[e.In] = strings.Replace(cur, e.Old, e.New, 1)
		}
		if len(work[e.In]) > 1<<20 {
			return fmt.Sprintf("التعديل %d: النص الناتج أكبر من المسموح.", i+1)
		}
	}
	for in, v := range work {
		set(in, v)
	}
	return ""
}

// callEngineer runs an engineering tool; handled is false for any other tool.
func (s *Server) callEngineer(ctx context.Context, tid uuid.UUID, name string, args json.RawMessage) (text string, isErr, handled bool) {
	switch name {
	case "get_starter_theme":
		return asJSON(map[string]any{
			"sections": themes.Starter.Sections,
			"style":    themes.Starter.Style,
			"howTo":    "هذا ثيم كامل يعمل. لا تنشره كما هو: اقرأه، ثم اكتب لهذا المتجر تصميمه الخاص (الألوان والخط والأقسام والترتيب ونصوص عن نشاطه)، واحفظ بـ save_design (sections وstyle)، ثم افحص بـ render_page.",
		}), false, true
	case "edit_design":
		var a struct {
			Edits []edit `json:"edits"`
		}
		if err := json.Unmarshal(args, &a); err != nil || len(a.Edits) == 0 {
			return "أرسل edits: قائمة من {in, old, new}.", true, true
		}
		next, err := s.currentDesign(ctx, tid)
		if err != nil {
			return "تعذّر قراءة التصميم الحالي، حاول مرة أخرى.", true, true
		}
		get := func(in string) (string, bool) {
			if in == "style" {
				return next.Style, true
			}
			for _, p := range themes.FullPages {
				if p == in {
					return next.Sections[in], true
				}
			}
			return "", false
		}
		set := func(in, v string) {
			if in == "style" {
				next.Style = v
			} else if strings.TrimSpace(v) == "" {
				delete(next.Sections, in)
			} else {
				next.Sections[in] = v
			}
		}
		if msg := applyEdits(a.Edits, get, set); msg != "" {
			return "لم يُحفظ شيء. " + msg, true, true
		}
		text, isErr := s.saveDraft(ctx, tid, next)
		return text, isErr, true
	case "edit_page":
		var a struct {
			ID    string `json:"id"`
			Edits []edit `json:"edits"`
		}
		if err := json.Unmarshal(args, &a); err != nil || len(a.Edits) == 0 {
			return "أرسل id وedits: قائمة من {in, old, new}.", true, true
		}
		l, err := s.designs.Page(ctx, tid, a.ID)
		if err != nil {
			t, e := pageErr(err)
			return t, e, true
		}
		in := themes.LandingInput{Slug: l.Slug, Title: l.Title, Description: l.Description, ProductID: l.ProductID, Body: l.Body, Style: l.Style}
		if l.HasDraft {
			in.Body, in.Style = l.DraftBody, l.DraftStyle
		}
		get := func(k string) (string, bool) {
			switch k {
			case "body":
				return in.Body, true
			case "style":
				return in.Style, true
			}
			return "", false
		}
		set := func(k, v string) {
			if k == "body" {
				in.Body = v
			} else {
				in.Style = v
			}
		}
		if msg := applyEdits(a.Edits, get, set); msg != "" {
			return "لم يُحفظ شيء. " + msg, true, true
		}
		text, isErr := s.savePage(ctx, tid, a.ID, in)
		return text, isErr, true
	case "render_page":
		text, isErr := s.renderPage(ctx, tid, args)
		return text, isErr, true
	}
	return "", false, false
}

func (s *Server) renderPage(ctx context.Context, tid uuid.UUID, args json.RawMessage) (string, bool) {
	var a struct {
		Page, Ref, Q, PageID, Sort string
		PageNo                     int
		Live                       bool
	}
	_ = json.Unmarshal(args, &a)
	if s.renderer == nil {
		return "المعاينة غير متاحة على الخادم الآن. افتح رابط المعاينة بدلًا منها.", true
	}
	from := "live"
	var html string
	var err error
	if a.PageID != "" {
		l, perr := s.designs.Page(ctx, tid, a.PageID)
		if perr != nil {
			return pageErr(perr)
		}
		body := l.Body
		if l.HasDraft && !a.Live {
			body, from = l.DraftBody, "draft"
		}
		html, err = s.renderer.RenderOwnPage(ctx, tid, l, body)
	} else {
		known := false
		for _, p := range themes.StorePages {
			known = known || p == a.Page
		}
		if !known {
			return "page واحدة من: " + strings.Join(themes.StorePages, ", ") + "، أو أرسل pageId لصفحة خاصة.", true
		}
		var d themes.Design
		if dr, derr := s.designs.GetDraft(ctx, tid); derr == nil && !a.Live {
			d, from = dr.Design, "draft"
		} else if derr != nil && !errors.Is(derr, themes.ErrNoDraft) {
			return "تعذّر قراءة التصميم، حاول مرة أخرى.", true
		} else if d, err = s.designs.Get(ctx, tid); err != nil {
			return "تعذّر قراءة التصميم، حاول مرة أخرى.", true
		}
		if !d.IsFull() {
			return "هذا التصميم ليس ثيمًا كاملًا (لا يوجد layout)، فالمتجر يعرض تصميم المنصة. ابدأ بـ get_starter_theme ثم save_design.", true
		}
		html, err = s.renderer.RenderDesign(ctx, tid, d, themes.Ask{Page: a.Page, Ref: a.Ref, Q: a.Q, PageNo: a.PageNo, Sort: a.Sort})
	}
	if err != nil {
		return "فشل عرض الصفحة (" + from + "): " + err.Error() + ". أصلح القالب واحفظ ثم اعرضها مرة أخرى.", true
	}
	out := map[string]any{"from": from, "bytes": len(html)}
	if len(html) > maxRendered {
		html = strings.ToValidUTF8(html[:maxRendered], "")
		out["truncated"] = "الصفحة أطول من المعروض هنا؛ اعرض أجزاءها بقوالب أصغر إن احتجت."
	}
	out["html"] = html
	return asJSON(out), false
}
