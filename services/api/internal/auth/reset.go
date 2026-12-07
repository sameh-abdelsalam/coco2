package auth

import (
	"context"
	"crypto/hmac"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/httpx"
)

// Password reset (owner's review F-18): POST /auth/password/start emails a 6-digit code to an
// account's address; POST /auth/password/reset takes the code and the new password. The pending
// reset waits in the same Redis store as sign-ups, under its own key, and the answer to start is
// the same whether the email has an account or not, so nobody learns which addresses exist.

func resetKey(email string) string { return "reset|" + email }

// SetPassword replaces a user's password hash and records the moment, so every sign-in token issued
// before it stops working (SignedInBefore).
func (s *PGStore) SetPassword(ctx context.Context, tenantID, userID uuid.UUID, hash string) error {
	return db.WithTenantTx(ctx, s.pool, tenantID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE users SET password_hash = $2, password_changed_at = NOW() WHERE id = $1`, userID, hash)
		return err
	})
}

type passwordSetter interface {
	SetPassword(ctx context.Context, tenantID, userID uuid.UUID, hash string) error
}

type resetStartReq struct {
	Email string `json:"email"`
}

// PasswordStart emails a reset code when the address has an active account.
func (h *Handler) PasswordStart(w http.ResponseWriter, r *http.Request) {
	if h.signups == nil {
		httpx.Error(w, http.StatusServiceUnavailable, "reset_off", "استعادة كلمة المرور غير متاحة الآن.", nil)
		return
	}
	var req resetStartReq
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if at := strings.LastIndex(email, "@"); at < 1 || !strings.Contains(email[at:], ".") {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "اكتب بريدًا إلكترونيًا صحيحًا.", map[string]string{"email": "اكتب بريدًا إلكترونيًا صحيحًا."})
		return
	}
	if !h.allow(r, "reset-ip:"+r.RemoteAddr, 10, time.Hour) || !h.allow(r, "reset-email:"+email, 3, codeTTL) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "طلبات كثيرة لإرسال الكود. انتظر قليلًا ثم حاول مرة أخرى.", nil)
		return
	}
	ok := map[string]any{"message": "إذا كان للبريد حساب، يصله كود الاستعادة خلال دقيقة.", "expiresIn": int(codeTTL.Seconds())}
	ctx := r.Context()
	u, err := h.store.FindUserByEmail(ctx, email)
	if err != nil || !u.Active {
		httpx.JSON(w, http.StatusOK, ok)
		return
	}
	code, err := newCode()
	if err != nil {
		httpx.Internal(w)
		return
	}
	p := PendingSignup{Email: email, CodeHash: h.codeHash(resetKey(email), code)}
	if err := h.signups.Put(ctx, resetKey(email), p, codeTTL); err != nil {
		httpx.Internal(w)
		return
	}
	msg, err := codeEmail(purposeReset, email, code, int(codeTTL.Minutes()), h.assetsURL)
	if err == nil {
		err = h.sender.Send(ctx, msg)
	}
	if err != nil {
		slog.Warn("password reset email failed", "error", err)
		_ = h.signups.Delete(ctx, resetKey(email))
		httpx.Error(w, http.StatusBadGateway, "mail_failed", "تعذّر إرسال الكود. حاول مرة أخرى.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, ok)
}

type resetReq struct {
	Email    string `json:"email"`
	Code     string `json:"code"`
	Password string `json:"password"`
}

// PasswordReset checks the code and saves the new password.
func (h *Handler) PasswordReset(w http.ResponseWriter, r *http.Request) {
	setter, can := h.store.(passwordSetter)
	if h.signups == nil || !can {
		httpx.Error(w, http.StatusServiceUnavailable, "reset_off", "استعادة كلمة المرور غير متاحة الآن.", nil)
		return
	}
	var req resetReq
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if len(req.Password) < 8 || len(req.Password) > 72 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "كلمة المرور يجب أن تكون من 8 إلى 72 حرفًا.", map[string]string{"password": "كلمة المرور يجب أن تكون من 8 إلى 72 حرفًا."})
		return
	}
	if !h.allow(r, "reset-verify-ip:"+r.RemoteAddr, 30, time.Hour) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.", nil)
		return
	}
	ctx := r.Context()
	key := resetKey(email)
	p, ok, err := h.signups.Get(ctx, key)
	if err != nil {
		httpx.Internal(w)
		return
	}
	expired := "انتهت صلاحية الكود. اطلب كودًا جديدًا."
	if !ok {
		httpx.Error(w, http.StatusGone, "code_expired", expired, map[string]string{"code": expired})
		return
	}
	if !hmac.Equal([]byte(p.CodeHash), []byte(h.codeHash(key, strings.TrimSpace(req.Code)))) {
		p.Attempts++
		if p.Attempts >= codeMaxAttempts {
			_ = h.signups.Delete(ctx, key)
			httpx.Error(w, http.StatusGone, "code_expired", expired, map[string]string{"code": expired})
			return
		}
		if err := h.signups.Put(ctx, key, p, 0); err != nil {
			httpx.Internal(w) // an uncounted wrong code would allow endless guesses
			return
		}
		msg := fmt.Sprintf("الكود غير صحيح. باقي %d محاولات.", codeMaxAttempts-p.Attempts)
		httpx.Error(w, http.StatusUnprocessableEntity, "code_wrong", msg, map[string]string{"code": msg})
		return
	}
	u, err := h.store.FindUserByEmail(ctx, email)
	if err != nil {
		if !errors.Is(err, ErrNotFound) {
			httpx.Internal(w) // a broken lookup is not an expired code
			return
		}
		// The account was removed since the code was emailed; the answer stays the same so
		// nobody learns which addresses have an account.
		httpx.Error(w, http.StatusGone, "code_expired", expired, map[string]string{"code": expired})
		return
	}
	hash, err := HashSecret(req.Password)
	if err != nil || setter.SetPassword(ctx, u.TenantID, u.ID, hash) != nil {
		httpx.Internal(w)
		return
	}
	_ = h.signups.Delete(ctx, key)
	h.loginClear(r, email)
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم تغيير كلمة المرور. سجّل الدخول بها الآن."})
}
