package auth

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// The signed-in member changes their own password or account email from the settings tab
// «البيانات الشخصية» (owner, 2026-12-03: only these two; name and store data are shown only).
// Both ask for the current password first.
//   POST /auth/password/change  {currentPassword, newPassword}
//   POST /auth/email/change     {currentPassword, email}

// SetEmail replaces a member's account email; ErrEmailExists when another account uses it.
func (s *PGStore) SetEmail(ctx context.Context, tenantID, userID uuid.UUID, email string) error {
	err := db.WithTenantTx(ctx, s.pool, tenantID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE users SET email = $3 WHERE id = $1 AND tenant_id = $2`, userID, tenantID, email)
		return err
	})
	if isUniqueViolation(err) {
		return ErrEmailExists
	}
	return err
}

type emailSetter interface {
	SetEmail(ctx context.Context, tenantID, userID uuid.UUID, email string) error
}

// selfWithPassword returns the signed-in, active member once their current password is right,
// or answers the request itself and returns false.
func (h *Handler) selfWithPassword(w http.ResponseWriter, r *http.Request, current string) (User, bool) {
	c, _ := ClaimsFromContext(r.Context())
	tid, err1 := uuid.Parse(c.TenantID)
	uid, err2 := uuid.Parse(c.UserID)
	if err1 != nil || err2 != nil {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "بيانات الجلسة غير صالحة.", nil)
		return User{}, false
	}
	u, err := h.store.FindUserByID(r.Context(), tid, uid)
	if err != nil && !errors.Is(err, ErrNotFound) {
		httpx.Internal(w) // a 401 would sign the merchant out for one moment of a database restart
		return User{}, false
	}
	if err != nil || !u.Active {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "الحساب غير موجود.", nil)
		return User{}, false
	}
	if !h.allow(r, "account-change:"+u.ID.String(), 10, time.Hour) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.", nil)
		return User{}, false
	}
	if current == "" || !VerifySecret(u.PasswordHash, current) {
		msg := "كلمة المرور الحالية غير صحيحة."
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", msg, map[string]string{"currentPassword": msg})
		return User{}, false
	}
	return u, true
}

type passwordChangeReq struct {
	CurrentPassword string `json:"currentPassword"`
	NewPassword     string `json:"newPassword"`
}

// ChangePassword saves a new password of 8 characters or more, different from the current one.
func (h *Handler) ChangePassword(w http.ResponseWriter, r *http.Request) {
	setter, can := h.store.(passwordSetter)
	if !can {
		httpx.Error(w, http.StatusServiceUnavailable, "change_off", "تغيير كلمة المرور غير متاح الآن.", nil)
		return
	}
	var req passwordChangeReq
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	u, ok := h.selfWithPassword(w, r, req.CurrentPassword)
	if !ok {
		return
	}
	msg := ""
	switch {
	case (len(req.NewPassword) < 8 || len(req.NewPassword) > 72):
		msg = "كلمة المرور يجب أن تكون من 8 إلى 72 حرفًا."
	case req.NewPassword == req.CurrentPassword:
		msg = "اكتب كلمة مرور مختلفة عن الحالية."
	}
	if msg != "" {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", msg, map[string]string{"newPassword": msg})
		return
	}
	hash, err := HashSecret(req.NewPassword)
	if err != nil || setter.SetPassword(r.Context(), u.TenantID, u.ID, hash) != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم تغيير كلمة المرور."})
}

type emailChangeReq struct {
	CurrentPassword string `json:"currentPassword"`
	Email           string `json:"email"`
}

// ChangeEmail saves a new account email that no other account uses.
func (h *Handler) ChangeEmail(w http.ResponseWriter, r *http.Request) {
	setter, can := h.store.(emailSetter)
	if !can {
		httpx.Error(w, http.StatusServiceUnavailable, "change_off", "تغيير البريد الإلكتروني غير متاح الآن.", nil)
		return
	}
	var req emailChangeReq
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if !validEmail(email) {
		msg := "اكتب بريدًا إلكترونيًا صحيحًا."
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", msg, map[string]string{"email": msg})
		return
	}
	u, ok := h.selfWithPassword(w, r, req.CurrentPassword)
	if !ok {
		return
	}
	if email == u.Email {
		msg := "هذا هو البريد الإلكتروني الحالي."
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", msg, map[string]string{"email": msg})
		return
	}
	if err := setter.SetEmail(r.Context(), u.TenantID, u.ID, email); err != nil {
		if errors.Is(err, ErrEmailExists) {
			msg := "هذا البريد الإلكتروني مستخدم في حساب آخر."
			httpx.Error(w, http.StatusConflict, "email_exists", msg, map[string]string{"email": msg})
			return
		}
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم تغيير البريد الإلكتروني.", "email": email})
}
