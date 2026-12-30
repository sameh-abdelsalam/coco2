package auth

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/httpx"
)

// Password reset (owner's review F-18): POST /auth/password/start sends a 6-digit code by WhatsApp to
// an account's mobile (owner 2026-12-08); POST /auth/password/reset takes the code and the new
// password. The pending reset waits in the same Redis store as sign-ups, under its own key, and the
// answer to start is the same whether the mobile has an account or not, so nobody learns which exist.

func resetKey(phone string) string { return "reset|" + phone }

// SetPassword replaces a user's password hash and records the moment, so every sign-in token issued
// before it stops working (SignedInBefore).
func (s *PGStore) SetPassword(ctx context.Context, tenantID, userID uuid.UUID, hash string) error {
	return db.WithTenantTx(ctx, s.pool, tenantID, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE users SET password_hash = $3, password_changed_at = NOW() WHERE tenant_id = $1 AND id = $2`, tenantID, userID, hash)
		if err == nil && tag.RowsAffected() == 0 {
			return ErrNotFound
		}
		return err
	})
}

type passwordSetter interface {
	SetPassword(ctx context.Context, tenantID, userID uuid.UUID, hash string) error
}

type resetStartReq struct {
	Phone string `json:"phone"`
}

// PasswordStart sends a reset code when the mobile has an active account.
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
	phone := egypt.SignInPhone(req.Phone)
	if !egypt.IsMobile(phone) {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", PhoneError, map[string]string{"phone": PhoneError})
		return
	}
	if !h.allow(r, "reset-ip:"+r.RemoteAddr, 10, time.Hour) || !h.allow(r, "reset-phone:"+phone, 3, codeTTL) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "طلبات كثيرة لإرسال الكود. انتظر قليلًا ثم حاول مرة أخرى.", nil)
		return
	}
	ok := map[string]any{"message": "إذا كان للرقم حساب، يصله كود الاستعادة " + h.codeWhere() + " خلال دقيقة.", "expiresIn": int(codeTTL.Seconds())}
	ctx := r.Context()
	u, err := h.store.FindUserByPhone(ctx, phone)
	if err != nil && !errors.Is(err, ErrNotFound) {
		httpx.Internal(w) // never "a code is on its way" when nothing was looked up
		return
	}
	if err != nil || !u.Active {
		httpx.JSON(w, http.StatusOK, ok)
		return
	}
	code, err := newCode()
	if err != nil {
		httpx.Internal(w)
		return
	}
	p := PendingSignup{Phone: phone, CodeHash: h.codeHash(resetKey(phone), code)}
	if err := h.signups.Put(ctx, resetKey(phone), p, codeTTL); err != nil {
		httpx.Internal(w)
		return
	}
	// Sent after the answer: waiting for it, or saying it failed, would tell which numbers have an account.
	go func() {
		send, done := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
		defer done()
		if err := h.sendCode(send, purposeReset, phone, u.Email, code); err != nil {
			slog.Warn("password reset code not sent", "error", err)
		}
	}()
	httpx.JSON(w, http.StatusOK, ok)
}

type resetReq struct {
	Phone    string `json:"phone"`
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
	phone := egypt.SignInPhone(req.Phone)
	if len(req.Password) < 8 || len(req.Password) > 72 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "كلمة المرور يجب أن تكون من 8 إلى 72 حرفًا.", map[string]string{"password": "كلمة المرور يجب أن تكون من 8 إلى 72 حرفًا."})
		return
	}
	if !h.allow(r, "reset-verify-ip:"+r.RemoteAddr, 30, time.Hour) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.", nil)
		return
	}
	ctx := r.Context()
	key := resetKey(phone)
	expired := "انتهت صلاحية الكود. اطلب كودًا جديدًا."
	codeHash := h.codeHash(key, egypt.NormalizePhone(req.Code))
	_, matched, claimed, found, attempts, err := h.signups.ClaimCode(ctx, key, codeHash, codeMaxAttempts)
	if err != nil {
		httpx.Internal(w) // an uncounted wrong code would allow endless guesses
		return
	}
	if !found {
		httpx.Error(w, http.StatusGone, "code_expired", expired, map[string]string{"code": expired})
		return
	}
	if !matched {
		if attempts >= codeMaxAttempts {
			httpx.Error(w, http.StatusGone, "code_expired", expired, map[string]string{"code": expired})
			return
		}
		msg := fmt.Sprintf("الكود غير صحيح. المحاولات الباقية: %d.", codeMaxAttempts-attempts)
		httpx.Error(w, http.StatusUnprocessableEntity, "code_wrong", msg, map[string]string{"code": msg})
		return
	}
	if !claimed {
		httpx.Error(w, http.StatusConflict, "code_in_use", "هذا الكود قيد الاستخدام الآن. انتظر لحظة.", map[string]string{"code": "هذا الكود قيد الاستخدام الآن. انتظر لحظة."})
		return
	}
	release := func() { _ = h.signups.ReleaseCode(context.WithoutCancel(ctx), key, codeHash) }
	u, err := h.store.FindUserByPhone(ctx, phone)
	if err != nil {
		if !errors.Is(err, ErrNotFound) {
			release()
			httpx.Internal(w) // a broken lookup is not an expired code
			return
		}
		_ = h.signups.DeleteCode(ctx, key, codeHash)
		// The account was removed since the code was sent; the answer stays the same so
		// nobody learns which numbers have an account.
		httpx.Error(w, http.StatusGone, "code_expired", expired, map[string]string{"code": expired})
		return
	}
	hash, err := HashSecret(req.Password)
	if err != nil || setter.SetPassword(ctx, u.TenantID, u.ID, hash) != nil {
		release()
		httpx.Internal(w)
		return
	}
	_ = h.signups.DeleteCode(ctx, key, codeHash)
	h.loginClear(r, phone)
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم تغيير كلمة المرور. سجّل الدخول بها الآن."})
}
