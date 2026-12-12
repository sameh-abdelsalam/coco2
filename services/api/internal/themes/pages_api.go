package themes

import (
	"context"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
)

// The merchant's landing pages (owner routes): list, read, save as draft, publish, discard the
// draft, roll back, show or hide, delete, renew the preview link.

// PageRoutes are mounted with the owner's routes.
func (h *Handler) PageRoutes(r chi.Router) {
	r.Get("/pages", h.listPages)
	r.Post("/pages", h.savePage)
	r.Get("/pages/{id}", h.getPage)
	r.Put("/pages/{id}", h.savePage)
	r.Delete("/pages/{id}", h.deletePage)
	r.Post("/pages/{id}/publish", h.pageAction(h.designs.PublishPage, "نُشرت الصفحة"))
	r.Post("/pages/{id}/discard", h.pageAction(h.designs.DiscardPageDraft, "حُذفت المسودة"))
	r.Post("/pages/{id}/rollback", h.pageAction(h.designs.RollbackPage, "عادت الصفحة إلى نسختها السابقة"))
	r.Post("/pages/{id}/hide", h.pageAction(func(ctx context.Context, tid uuid.UUID, id string) error {
		return h.designs.SetPagePublished(ctx, tid, id, false)
	}, "أُخفيت الصفحة"))
	r.Post("/pages/{id}/show", h.pageAction(func(ctx context.Context, tid uuid.UUID, id string) error {
		return h.designs.SetPagePublished(ctx, tid, id, true)
	}, "ظهرت الصفحة"))
	r.Post("/pages/{id}/preview", h.renewPagePreview)
}

// PageView is a page with its links, as the dashboard and AI tools see it.
type PageView struct {
	Landing
	URL        string `json:"url"`
	PreviewURL string `json:"previewUrl,omitempty"`
}

// View adds the page's public and preview links.
func (h *Handler) View(r *http.Request, l Landing) PageView {
	ctx, tid := r.Context(), auth.TenantID(r)
	return PageView{Landing: l, URL: h.designs.PageLink(ctx, tid, h.storeHost, l.Slug), PreviewURL: h.designs.PagePreviewLink(ctx, tid, h.storeHost, l)}
}

// PageError writes a page store error.
func PageError(w http.ResponseWriter, err error) {
	var p *Problems
	switch {
	case errors.As(err, &p):
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "لم تُنشر الصفحة: فيها مشكلة يجب إصلاحها أولًا، والصفحة باقية كما هي.", p.Fields)
	case errors.Is(err, ErrPageNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", "الصفحة غير موجودة أو لا يوجد ما ينطبق عليه الإجراء.", nil)
	case errors.Is(err, ErrSlugTaken):
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "الرابط مستخدم لصفحة أخرى.", map[string]string{"slug": "الرابط مستخدم لصفحة أخرى."})
	case errors.Is(err, ErrTooManyPages):
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "وصل المتجر إلى الحد الأقصى للصفحات (200).", nil)
	default:
		httpx.Internal(w)
	}
}

func (h *Handler) listPages(w http.ResponseWriter, r *http.Request) {
	list, err := h.designs.Pages(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	out := make([]PageView, 0, len(list))
	link := h.designs.StoreLink(r.Context(), auth.TenantID(r), h.storeHost) // once, not per page
	for _, l := range list {
		v := PageView{Landing: l}
		if link != "" {
			v.URL = link + l.Slug
			if l.HasDraft && l.token != "" {
				v.PreviewURL = link + l.Slug + "?page_preview=" + l.token
			}
		}
		out = append(out, v)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

func (h *Handler) getPage(w http.ResponseWriter, r *http.Request) {
	l, err := h.designs.Page(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"))
	if err != nil {
		PageError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": h.View(r, l)})
}

func (h *Handler) savePage(w http.ResponseWriter, r *http.Request) {
	var in LandingInput
	if err := httpx.DecodeJSON(r, &in, 2<<20); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الصفحة غير صالحة.", nil)
		return
	}
	if f := in.Validate(); len(f) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع بيانات الصفحة.", f)
		return
	}
	l, err := h.designs.SavePage(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), in)
	if err != nil {
		PageError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": h.View(r, l), "message": "حُفظت المسودة. افتح رابط المعاينة ثم انشرها."})
}

func (h *Handler) deletePage(w http.ResponseWriter, r *http.Request) {
	if err := h.designs.DeletePage(r.Context(), auth.TenantID(r), chi.URLParam(r, "id")); err != nil {
		PageError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "حُذفت الصفحة"})
}

func (h *Handler) pageAction(do func(context.Context, uuid.UUID, string) error, done string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := do(r.Context(), auth.TenantID(r), chi.URLParam(r, "id")); err != nil {
			PageError(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"message": done})
	}
}

func (h *Handler) renewPagePreview(w http.ResponseWriter, r *http.Request) {
	l, err := h.designs.RenewPagePreview(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"))
	if err != nil {
		PageError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"previewUrl": h.View(r, l).PreviewURL})
}
