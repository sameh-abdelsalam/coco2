package auth

import (
	"context"
	"net/http"
	"time"
)

// Sign-in protection (owner, 2026-12-01 and 2026-12-07): only wrong passwords count, per account
// and internet address together, so only the guesser is locked and the owner still signs in from
// any other device; a right password or a password reset from that address clears the count.
const (
	loginWrongLimit  = 10
	loginWrongWindow = 15 * time.Minute
)

// loginCounter is what the guard needs beyond Allow; the Redis limiter has it. Without it (tests
// with a fake limiter) the guard is off and the per-address limit in Login still holds.
type loginCounter interface {
	Count(ctx context.Context, key string) (int, error)
	Clear(ctx context.Context, key string) error
}

func loginWrongKey(r *http.Request, email string) string {
	return "login-wrong:" + email + "|" + r.RemoteAddr
}

// loginLocked reports whether this address used up its wrong tries on this account. A counter
// that cannot be read leaves the account open: the per-address limit still applies.
func (h *Handler) loginLocked(r *http.Request, email string) bool {
	c, ok := h.limiter.(loginCounter)
	if !ok {
		return false
	}
	n, err := c.Count(r.Context(), loginWrongKey(r, email))
	return err == nil && n >= loginWrongLimit
}

// loginWrong counts one wrong password of this address on this account.
func (h *Handler) loginWrong(r *http.Request, email string) {
	h.allow(r, loginWrongKey(r, email), loginWrongLimit, loginWrongWindow)
}

// loginClear ends this address's count on this account (right password or password reset).
func (h *Handler) loginClear(r *http.Request, email string) {
	if c, ok := h.limiter.(loginCounter); ok {
		_ = c.Clear(r.Context(), loginWrongKey(r, email))
	}
}
