package themes

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
)

// Handler serves the theme contract (public) and the store's design (admin).
type Handler struct {
	designs   *Designs
	storeHost string
}

func NewHandler(d *Designs) *Handler { return &Handler{designs: d} }

// SpecRoute: GET /themes/spec, the whole contract for theme authors and AI tools (no login).
func (h *Handler) SpecRoute(r chi.Router) {
	r.Get("/themes/spec", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "public, max-age=3600")
		httpx.JSON(w, http.StatusOK, Contract)
	})
}

// Routes: GET /admin/theme reads the design; PutRoute (owner group) saves it. Templates saved here
// are checked as untrusted: no scripts, every template must parse.
func (h *Handler) Routes(r chi.Router) { r.Get("/theme", h.get) }
func (h *Handler) PutRoute(r chi.Router) {
	r.Put("/theme", h.put)
	r.Post("/theme/check", h.check)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	d, err := h.designs.Get(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": d})
}

func (h *Handler) decode(w http.ResponseWriter, r *http.Request) (Design, bool) {
	var d Design
	if err := httpx.DecodeJSON(r, &d, 2<<20); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الثيم غير صالحة.", nil)
		return d, false
	}
	if d.Sections == nil {
		d.Sections = map[string]string{}
	}
	if d.ThemeData == nil {
		d.ThemeData = map[string]any{}
	}
	d.Trusted = false
	if f := d.Validate(Untrusted); len(f) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع قوالب الثيم.", f)
		return d, false
	}
	return d, true
}

// check validates a design without saving it (for AI tools and previews), including the
// full-theme completeness and test render a publish would run.
func (h *Handler) check(w http.ResponseWriter, r *http.Request) {
	d, ok := h.decode(w, r)
	if !ok {
		return
	}
	if problems, err := h.designs.Check(r.Context(), auth.TenantID(r), d); err != nil {
		httpx.Internal(w)
	} else if len(problems) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع قوالب الثيم.", problems)
	} else {
		httpx.JSON(w, http.StatusOK, map[string]any{"message": "القوالب سليمة"})
	}
}

func (h *Handler) put(w http.ResponseWriter, r *http.Request) {
	d, ok := h.decode(w, r)
	if !ok {
		return
	}
	// Saving straight to live runs the same all-or-nothing check as publishing a draft:
	// an incomplete or unrenderable full theme never reaches customers.
	if problems, err := h.designs.Check(r.Context(), auth.TenantID(r), d); err != nil {
		httpx.Internal(w)
		return
	} else if len(problems) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "لم يُحفظ التصميم: فيه مشاكل يجب إصلاحها أولًا، والمتجر باقٍ على تصميمه الحالي.", problems)
		return
	}
	if err := h.designs.Save(r.Context(), auth.TenantID(r), d); err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": d, "message": "تم حفظ الثيم"})
}
