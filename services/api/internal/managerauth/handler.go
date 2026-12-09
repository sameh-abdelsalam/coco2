// Package managerauth is the manager approval of sensitive actions with authenticator codes
// (TOTP, RFC 6238). Each manager links an authenticator app (Google Authenticator or any TOTP
// app); an employee's protected action (actions.go) runs only with a valid code from any active
// manager. With no manager linked only the owner may do it (the owner PIN was removed on
// 2026-11-26). Contract: docs/04_API_CONTRACTS.md.
package managerauth

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
)

// Handler serves /api/v1/admin/manager-auth.
type Handler struct{ store *Store }

// NewHandler returns the handler.
func NewHandler(store *Store) *Handler { return &Handler{store: store} }

// Routes mounts the routes under /api/v1/admin.
func (h *Handler) Routes(r chi.Router) {
	r.Route("/manager-auth", func(r chi.Router) {
		r.Get("/status", h.Status)
		r.Post("/verify", h.Verify)
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireRole("owner"))
			r.Post("/setup", h.StartSetup)
			r.Post("/setup/confirm", h.ConfirmSetup)
			r.Delete("/managers/{userId}", h.Reset)
			r.Get("/audit", h.Audit)
		})
	})
}

func me(r *http.Request) (uuid.UUID, Person) {
	c, _ := auth.ClaimsFromContext(r.Context())
	tid, _ := uuid.Parse(c.TenantID)
	uid, _ := uuid.Parse(c.UserID)
	return tid, Person{UserID: uid, Name: c.Name}
}

func writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrAlreadyActive):
		httpx.Error(w, http.StatusConflict, "already_linked", err.Error(), nil)
	case errors.Is(err, ErrNoPendingSetup):
		httpx.Error(w, http.StatusConflict, "no_pending_setup", err.Error(), nil)
	case errors.Is(err, ErrNotLinked):
		httpx.Error(w, http.StatusNotFound, "not_linked", err.Error(), nil)
	default:
		httpx.Internal(w)
	}
}

// Status tells the dashboard whether codes are on (a team member can ask for one) or off (only
// the owner may act); managers also get the list of links.
func (h *Handler) Status(w http.ResponseWriter, r *http.Request) {
	tid, p := me(r)
	list, err := h.store.Managers(r.Context(), tid)
	if err != nil {
		httpx.Internal(w)
		return
	}
	enabled, mine := false, "none"
	for _, m := range list {
		if m.Status == "active" {
			enabled = true
		}
		if m.UserID == p.UserID {
			mine = m.Status
		}
	}
	c, _ := auth.ClaimsFromContext(r.Context())
	out := map[string]any{"enabled": enabled}
	if IsManagerRole(c.Role) {
		out["me"] = mine
		out["managers"] = list
	}
	httpx.JSON(w, http.StatusOK, out)
}

// StartSetup returns a new secret and its otpauth:// URI, once.
func (h *Handler) StartSetup(w http.ResponseWriter, r *http.Request) {
	tid, p := me(r)
	secret, uri, err := h.store.StartSetup(r.Context(), tid, p)
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"otpauthUri": uri, "secret": secret, "issuer": Issuer, "digits": Digits, "period": Period})
}

type codeReq struct {
	Code     string `json:"code"`
	Action   Action `json:"action"`
	EntityID string `json:"entityId"`
}

// ConfirmSetup activates the link with the first code from the app.
func (h *Handler) ConfirmSetup(w http.ResponseWriter, r *http.Request) {
	var req codeReq
	if err := httpx.DecodeJSON(r, &req, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	tid, p := me(r)
	d, err := h.store.ConfirmSetup(r.Context(), tid, p, req.Code)
	if err != nil {
		writeError(w, err)
		return
	}
	if !d.Accepted() {
		WriteRefusal(w, d)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"status": "active", "message": "تم ربط تطبيق المصادقة"})
}

// Reset removes a manager's link; the owner only, written to the audit log.
func (h *Handler) Reset(w http.ResponseWriter, r *http.Request) {
	target, err := uuid.Parse(chi.URLParam(r, "userId"))
	if err != nil {
		writeError(w, ErrNotLinked)
		return
	}
	tid, p := me(r)
	if err := h.store.Reset(r.Context(), tid, p, target); err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم إلغاء ربط تطبيق المصادقة"})
}

// Verify checks a code for an action without running it (the code is used up, like any approval).
func (h *Handler) Verify(w http.ResponseWriter, r *http.Request) {
	var req codeReq
	if err := httpx.DecodeJSON(r, &req, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if !Gated(req.Action) {
		httpx.Error(w, http.StatusBadRequest, "unknown_action", "هذا الإجراء لا يحتاج موافقة المدير.", map[string]string{"action": "هذا الإجراء لا يحتاج موافقة المدير."})
		return
	}
	tid, p := me(r)
	d, err := h.store.Approve(r.Context(), tid, p, Request{Action: req.Action, EntityID: req.EntityID, Code: req.Code})
	if err != nil {
		httpx.Internal(w)
		return
	}
	if d.Fallback {
		httpx.Error(w, http.StatusConflict, "manager_auth_off", "لا يوجد مدير مربوط بتطبيق المصادقة. هذه العملية متاحة لمالك المتجر فقط، واطلب من مالك المتجر ربط تطبيق المصادقة من الإعدادات.", nil)
		return
	}
	if !d.Accepted() {
		WriteRefusal(w, d)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"verified": true, "approvedBy": d.Manager.Name})
}

// Audit returns one page of the audit log (?page=1&pageSize=10, at most 200).
func (h *Handler) Audit(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	size, _ := strconv.Atoi(r.URL.Query().Get("pageSize"))
	tid, _ := me(r)
	out, err := h.store.Audit(r.Context(), tid, page, size)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}
