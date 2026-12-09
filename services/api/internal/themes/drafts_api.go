package themes

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
)

// The merchant's side of drafts (owner routes): see the draft and its preview link, publish it,
// discard it, renew the link, and go back to the previous design.

// WithStoreHost sets the host preview links are built on.
func (h *Handler) WithStoreHost(host string) *Handler {
	h.storeHost = host
	return h
}

// DraftRoutes are mounted with the owner's routes.
func (h *Handler) DraftRoutes(r chi.Router) {
	r.Get("/theme/draft", h.draftState)
	r.Post("/theme/draft", h.saveDraft)
	r.Post("/theme/draft/publish", h.publish)
	r.Post("/theme/draft/preview", h.renewPreview)
	r.Delete("/theme/draft", h.discard)
	r.Post("/theme/rollback", h.rollback)
	r.Post("/theme/reset", h.reset)
	r.Get("/theme/history", h.history)
	r.Post("/theme/history/{id}/restore", h.restore)
}

type draftView struct {
	SavedAt      string `json:"savedAt"`
	PreviewURL   string `json:"previewUrl"`
	PreviewUntil string `json:"previewUntil"`
	Sections     int    `json:"sections"`
}

func (h *Handler) draftState(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	out := map[string]any{"draft": nil}
	d, err := h.designs.GetDraft(ctx, tid)
	switch {
	case err == nil:
		out["draft"] = draftView{SavedAt: d.SavedAt.UTC().Format(timeFormat), PreviewURL: h.designs.PreviewLink(ctx, tid, h.storeHost, d.PreviewToken),
			PreviewUntil: d.PreviewUntil.UTC().Format(timeFormat), Sections: len(d.Sections)}
	case !errors.Is(err, ErrNoDraft):
		httpx.Internal(w)
		return
	}
	prev, err := h.designs.HasPrevious(ctx, tid)
	if err != nil {
		httpx.Internal(w)
		return
	}
	out["hasPrevious"] = prev
	if out["hasLive"], err = h.designs.HasLive(ctx, tid); err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// saveDraft checks a design and keeps it as the draft (the live store does not change).
func (h *Handler) saveDraft(w http.ResponseWriter, r *http.Request) {
	d, ok := h.decode(w, r)
	if !ok {
		return
	}
	ctx, tid := r.Context(), auth.TenantID(r)
	dr, err := h.designs.SaveDraft(ctx, tid, d)
	if err != nil {
		httpx.Internal(w)
		return
	}
	problems, err := h.designs.Check(ctx, tid, d)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"previewUrl": h.designs.PreviewLink(ctx, tid, h.storeHost, dr.PreviewToken), "message": "حُفظت المسودة", "problems": problems})
}

func (h *Handler) act(w http.ResponseWriter, err error, done string) {
	var p *Problems
	switch {
	case errors.As(err, &p):
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "لم يُنشر التصميم: فيه مشاكل يجب إصلاحها أولًا، والمتجر باقٍ على تصميمه الحالي.", p.Fields)
	case errors.Is(err, ErrNoDraft):
		httpx.Error(w, http.StatusNotFound, "not_found", "لا توجد نسخة لهذا الإجراء.", nil)
	case err != nil:
		httpx.Internal(w)
	default:
		httpx.JSON(w, http.StatusOK, map[string]any{"message": done})
	}
}

func (h *Handler) publish(w http.ResponseWriter, r *http.Request) {
	h.act(w, h.designs.Publish(r.Context(), auth.TenantID(r)), "نُشر التصميم الجديد على المتجر")
}

func (h *Handler) discard(w http.ResponseWriter, r *http.Request) {
	h.act(w, h.designs.Discard(r.Context(), auth.TenantID(r)), "حُذفت المسودة")
}

func (h *Handler) rollback(w http.ResponseWriter, r *http.Request) {
	h.act(w, h.designs.Rollback(r.Context(), auth.TenantID(r)), "عاد المتجر إلى التصميم السابق")
}

func (h *Handler) reset(w http.ResponseWriter, r *http.Request) {
	h.act(w, h.designs.ResetToBuiltIn(r.Context(), auth.TenantID(r)), "عاد المتجر إلى تصميمه الأصلي")
}

type historyView struct {
	HistoryEntry
	PreviewURL string `json:"previewUrl"`
}

func (h *Handler) history(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	list, err := h.designs.History(ctx, tid)
	if err != nil {
		httpx.Internal(w)
		return
	}
	out := make([]historyView, 0, len(list))
	for _, e := range list {
		out = append(out, historyView{HistoryEntry: e, PreviewURL: h.designs.HistoryPreviewLink(ctx, tid, h.storeHost, e)})
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

func (h *Handler) restore(w http.ResponseWriter, r *http.Request) {
	h.act(w, h.designs.Restore(r.Context(), auth.TenantID(r), chi.URLParam(r, "id")), "عاد المتجر إلى هذه النسخة")
}

func (h *Handler) renewPreview(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	d, err := h.designs.RenewPreview(ctx, tid)
	if err != nil {
		h.act(w, err, "")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"previewUrl": h.designs.PreviewLink(ctx, tid, h.storeHost, d.PreviewToken)})
}

const timeFormat = "2006-01-02T15:04:05Z"
