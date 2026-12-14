package managerauth

import (
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
)

// CodeHeader carries the manager's authenticator code with a protected request.
const CodeHeader = "X-Manager-Code"

// Messages for a refused approval (documented in docs/04_API_CONTRACTS.md).
const (
	MsgCodeRequired = "هذا الإجراء يحتاج موافقة المدير. أدخل الكود الظاهر في تطبيق المصادقة لدى المدير."
	MsgCodeWrong    = "كود الموافقة غير صحيح أو انتهت صلاحيته."
	MsgCodeReused   = "تم استخدام هذا الكود من قبل. انتظر ظهور الكود التالي في التطبيق."
	MsgCodeLocked   = "تم إيقاف موافقة المدير مؤقتًا بعد 5 محاولات خاطئة. حاول مرة أخرى بعد 10 دقائق."
)

// IsManagerRole reports whether a role is a store manager (approves, links an authenticator).
// Today the owner is the only manager role.
func IsManagerRole(role string) bool { return role == "owner" }

// Gate stops every protected request (Protected) from an employee until it carries a valid
// manager code, and records each attempt. Mount it with Use on the /api/v1/admin router, after
// authentication and the idempotency middleware.
type Gate struct {
	store  *Store
	prefix string
	mux    *chi.Mux
	routes map[string]Route
}

// NewGate returns the gate; prefix is the path the admin routes are mounted under ("/api/v1/admin").
func NewGate(store *Store, prefix string) *Gate {
	g := &Gate{store: store, prefix: strings.TrimSuffix(prefix, "/"), mux: chi.NewRouter(), routes: map[string]Route{}}
	noop := http.HandlerFunc(func(http.ResponseWriter, *http.Request) {})
	for _, p := range Protected {
		g.mux.Method(p.Method, p.Pattern, noop)
		g.routes[p.Method+" "+p.Pattern] = p
	}
	return g
}

// match finds the protected action a request asks for, with the record's id.
func (g *Gate) match(r *http.Request) (Route, Action, string, bool) {
	path, ok := strings.CutPrefix(r.URL.Path, g.prefix)
	if !ok {
		return Route{}, "", "", false
	}
	rctx := chi.NewRouteContext()
	pattern := g.mux.Find(rctx, r.Method, path)
	route, ok := g.routes[r.Method+" "+pattern]
	if pattern == "" || !ok {
		return Route{}, "", "", false
	}
	action := route.Action
	if route.Steps != nil {
		if action, ok = route.Steps[rctx.URLParam("action")]; !ok {
			return Route{}, "", "", false
		}
	}
	return route, action, rctx.URLParam("id"), true
}

// Middleware is the gate itself.
func (g *Gate) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		route, action, entityID, ok := g.match(r)
		if !ok {
			next.ServeHTTP(w, r)
			return
		}
		c, _ := auth.ClaimsFromContext(r.Context())
		if IsManagerRole(c.Role) && !route.EvenOwner {
			next.ServeHTTP(w, r.WithContext(auth.WithApproval(r.Context(), auth.Approval{ManagerName: c.Name, Method: "owner"})))
			return
		}
		tid, _ := uuid.Parse(c.TenantID)
		uid, _ := uuid.Parse(c.UserID)
		d, err := g.store.Approve(r.Context(), tid, Person{UserID: uid, Name: c.Name},
			Request{Action: action, EntityID: entityID, Code: r.Header.Get(CodeHeader)})
		if err != nil {
			httpx.Internal(w)
			return
		}
		if d.Fallback {
			// No authenticator linked yet: only the owner may do it (the owner PIN is gone, owner 2026-11-26).
			if c.Role == "owner" {
				next.ServeHTTP(w, r.WithContext(auth.WithApproval(r.Context(), auth.Approval{ManagerName: c.Name, Method: "owner"})))
				return
			}
			auth.WriteApprovalNeeded(w)
			return
		}
		if !d.Accepted() {
			WriteRefusal(w, d)
			return
		}
		a := auth.Approval{ManagerUserID: d.Manager.UserID.String(), ManagerName: d.Manager.Name, Method: "totp"}
		next.ServeHTTP(w, r.WithContext(auth.WithApproval(r.Context(), a)))
	})
}

// WriteRefusal answers a refused approval: 403 when the code is missing or approvals are locked,
// 422 when the code is wrong or already used.
func WriteRefusal(w http.ResponseWriter, d Decision) {
	switch {
	case d.Result == ResultLocked:
		httpx.Error(w, http.StatusForbidden, "manager_code_locked", MsgCodeLocked, map[string]string{"managerCode": MsgCodeLocked})
	case d.Reason == ReasonMissing:
		httpx.Error(w, http.StatusForbidden, "manager_code_required", MsgCodeRequired, map[string]string{"managerCode": MsgCodeRequired})
	case d.Reason == ReasonReused:
		httpx.Error(w, http.StatusUnprocessableEntity, "manager_code_reused", MsgCodeReused, map[string]string{"managerCode": MsgCodeReused})
	default:
		httpx.Error(w, http.StatusUnprocessableEntity, "manager_code_wrong", MsgCodeWrong, map[string]string{"managerCode": MsgCodeWrong})
	}
}
