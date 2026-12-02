package auth

import "context"

// Approval records that a sensitive action was approved before its handler ran: by a manager's
// authenticator code (internal/managerauth) or, for a store with no linked manager, by the owner
// acting directly (no PIN since 2026-11-26). Handlers that check the approval themselves (order
// steps, order delete) see it and do not ask again.
type Approval struct {
	ManagerUserID string // empty when the owner acted directly
	ManagerName   string // shown in the order's activity log
	Method        string // "totp" (a manager's code) or "owner" (the owner's own action)
}

const approvalCtxKey ctxKey = "auth_approval"

// WithApproval returns ctx carrying an approval for the current request.
func WithApproval(ctx context.Context, a Approval) context.Context {
	return context.WithValue(ctx, approvalCtxKey, a)
}

// ApprovalFrom returns the request's approval, if the action was approved.
func ApprovalFrom(ctx context.Context) (Approval, bool) {
	a, ok := ctx.Value(approvalCtxKey).(Approval)
	return a, ok
}
