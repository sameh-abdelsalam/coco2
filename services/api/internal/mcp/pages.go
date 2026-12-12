package mcp

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"

	"coco/services/api/internal/themes"
)

// Landing page tools (owner 2026-12-08). A save is always a draft with a preview link; the merchant
// publishes from the dashboard or asks the AI to call publish_page.

func init() {
	str := map[string]any{"type": "string"}
	id := obj(map[string]any{"id": str}, "id")
	tools = append(tools,
		tool{"list_all_pages", "Every page of the store the merchant can change: the templates of the full theme and every own or landing page. Call it first when the merchant asks what pages exist or which page to edit, and show them the list in their language.", obj(map[string]any{})},
		tool{"list_pages", "The store's landing pages: id, slug, title, productId, published, hasDraft, url, previewUrl.", obj(map[string]any{})},
		tool{"get_page", "One landing page with its live template (body), CSS (style) and its draft if any.", id},
		tool{"save_page", "Creates a landing page (no id) or updates one (id) and saves its template as a DRAFT with a 24-hour preview link; customers see nothing until it is published. slug: lowercase English letters, digits and dashes (the page lives at <store>/<slug>). body: one Liquid template with every global of the theme contract, plus page (slug, title, description) and, when productId is set, product (that product). Put the order form with <div data-coco-order-form=\"{{ product.id }}\"></div>. style: the page CSS. Nothing is saved if any part fails.", obj(map[string]any{
			"id": str, "slug": str, "title": str, "description": str, "productId": str, "body": str, "style": str,
		}, "slug", "title", "body")},
		tool{"publish_page", "Publishes the page's draft. Call it ONLY after the merchant looked at the preview and asked to publish. The replaced version is kept for rollback.", id},
		tool{"discard_page_draft", "Deletes the page's unpublished draft.", id},
		tool{"delete_page", "Deletes a landing page. Call it ONLY when the merchant asked for it.", id},
	)
}

func (s *Server) pageView(ctx context.Context, tid uuid.UUID, l themes.Landing) map[string]any {
	return map[string]any{"page": l, "url": s.designs.PageLink(ctx, tid, s.storeHost, l.Slug), "previewUrl": s.designs.PagePreviewLink(ctx, tid, s.storeHost, l)}
}

// pageSummary is one row of a list, as the tool promises: no body, style or draft text. Listing
// every page in full flooded the AI's context with up to 200 templates and their drafts.
func (s *Server) pageSummary(ctx context.Context, tid uuid.UUID, l themes.Landing) map[string]any {
	return map[string]any{"id": l.ID, "slug": l.Slug, "title": l.Title, "productId": l.ProductID,
		"published": l.Published, "hasDraft": l.HasDraft,
		"url": s.designs.PageLink(ctx, tid, s.storeHost, l.Slug), "previewUrl": s.designs.PagePreviewLink(ctx, tid, s.storeHost, l)}
}

func pageErr(err error) (string, bool) {
	switch {
	case errors.Is(err, themes.ErrPageNotFound):
		return "الصفحة غير موجودة، أو لا توجد مسودة لهذا الإجراء. استخدم list_pages.", true
	case errors.Is(err, themes.ErrSlugTaken):
		return "الرابط slug مستخدم لصفحة أخرى، اختر غيره.", true
	case errors.Is(err, themes.ErrTooManyPages):
		return "وصل المتجر إلى الحد الأقصى للصفحات (200).", true
	}
	return "تعذّر تنفيذ الطلب، حاول مرة أخرى.", true
}

// callPage runs a page tool; handled is false for any other tool.
func (s *Server) callPage(ctx context.Context, tid uuid.UUID, name string, args json.RawMessage) (text string, isErr, handled bool) {
	var a struct {
		ID string `json:"id"`
		themes.LandingInput
	}
	_ = json.Unmarshal(args, &a)
	done := func(err error, ok string) (string, bool, bool) {
		if err != nil {
			t, e := pageErr(err)
			return t, e, true
		}
		return ok, false, true
	}
	switch name {
	case "list_all_pages":
		list, err := s.designs.Pages(ctx, tid)
		if err != nil {
			return done(err, "")
		}
		landing := make([]map[string]any, 0, len(list))
		for _, l := range list {
			landing = append(landing, s.pageSummary(ctx, tid, l))
		}
		return asJSON(map[string]any{
			"themeTemplates": themes.FullPages,
			"themeEdit":      "get_design, save_design, publish_design, rollback_design",
			"ownPages":       landing,
			"ownPagesEdit":   "get_page, save_page, publish_page, rollback_page, delete_page",
		}), false, true
	case "list_pages":
		list, err := s.designs.Pages(ctx, tid)
		if err != nil {
			return done(err, "")
		}
		out := make([]map[string]any, 0, len(list))
		for _, l := range list {
			out = append(out, s.pageSummary(ctx, tid, l))
		}
		return asJSON(out), false, true
	case "get_page":
		l, err := s.designs.Page(ctx, tid, a.ID)
		if err != nil {
			return done(err, "")
		}
		return asJSON(s.pageView(ctx, tid, l)), false, true
	case "save_page":
		text, isErr := s.savePage(ctx, tid, a.ID, a.LandingInput)
		return text, isErr, true
	case "publish_page":
		err := s.designs.PublishPage(ctx, tid, a.ID)
		if t, ok := problemsText(err); ok {
			return t, true, true
		}
		return done(err, "نُشرت الصفحة. النسخة السابقة محفوظة: rollback_page يرجعها. قل للتاجر ذلك في سطر واحد.")
	case "discard_page_draft":
		return done(s.designs.DiscardPageDraft(ctx, tid, a.ID), "حُذفت المسودة، والصفحة المنشورة كما هي.")
	case "delete_page":
		return done(s.designs.DeletePage(ctx, tid, a.ID), "حُذفت الصفحة.")
	}
	return "", false, false
}

// savePage checks and saves a page as its draft (id "" creates it) and answers with its preview
// link and any problem that would block publishing.
func (s *Server) savePage(ctx context.Context, tid uuid.UUID, id string, in themes.LandingInput) (string, bool) {
	if f := in.Validate(); len(f) > 0 {
		return "لم يُحفظ شيء. أصلح هذه المشكلات ثم أعد الحفظ:\n" + asJSON(f), true
	}
	l, err := s.designs.SavePage(ctx, tid, id, in)
	if err != nil {
		return pageErr(err)
	}
	v := s.pageView(ctx, tid, l)
	v["sayToMerchant"] = askMerchant(s.designs.PagePreviewLink(ctx, tid, s.storeHost, l))
	if err := s.designs.CheckPageDraft(ctx, tid, l); err != nil {
		v["problem"] = "حُفظت المسودة لكن لا يمكن نشرها: " + err.Error() + ". أصلحها واحفظ قبل أن ترسل الرابط للتاجر."
	} else {
		v["next"] = "افحص الصفحة بـ render_page (pageId) قبل إرسال الرابط."
	}
	return asJSON(v), false
}
