package auth

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"coco/services/api/internal/mail"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/httpx"
)

// MailSender delivers the code emails (mail.Sender).
type MailSender interface {
	Send(ctx context.Context, m mail.Message) error
}

// sendCode sends a sign-up or reset code. Codes go by email while the WhatsApp code template waits
// for Meta (owner 2026-12-08), and on WhatsApp once PLATFORM_WA_CODES=on (EnableSignup gets no mailer).
func (h *Handler) sendCode(ctx context.Context, purpose codePurpose, phone, email, code string) error {
	if h.mailer == nil {
		return h.sender.SendCode(ctx, phone, code)
	}
	if email == "" {
		return errNoEmail // a team member has no email: the owner sets their password from the team page
	}
	m, err := codeEmail(purpose, email, code, int(codeTTL.Minutes()), "")
	if err != nil {
		return err
	}
	return h.mailer.Send(ctx, m)
}

var errNoEmail = errors.New("auth: no email for the code")

// codeWhere names where the code went, for the answers the dashboard shows.
func (h *Handler) codeWhere() string {
	if h.mailer == nil {
		return "على واتساب"
	}
	return "على البريد الإلكتروني"
}

// claimCode checks a typed code against the one waiting under key and claims it for this request, or
// answers the request itself and returns false. The caller then spends it (signups.DeleteCode) or
// gives it back (releaseCode) with codeHash.
func (h *Handler) claimCode(w http.ResponseWriter, r *http.Request, key, typed string) (p PendingSignup, codeHash string, ok bool) {
	refuse := func(status int, code, msg string) { httpx.Error(w, status, code, msg, map[string]string{"code": msg}) }
	codeHash = h.codeHash(key, egypt.NormalizePhone(typed))
	p, matched, claimed, found, attempts, err := h.signups.ClaimCode(r.Context(), key, codeHash, codeMaxAttempts)
	switch {
	case err != nil:
		httpx.Internal(w) // an uncounted wrong code would allow endless guesses
	case !found:
		refuse(http.StatusGone, "code_expired", "انتهت صلاحية الكود. اطلب كودًا جديدًا.")
	case !matched && attempts >= codeMaxAttempts:
		refuse(http.StatusGone, "code_expired", "أخطأت في الكود أكثر من مرة. اطلب كودًا جديدًا.")
	case !matched:
		refuse(http.StatusUnprocessableEntity, "code_wrong", fmt.Sprintf("الكود غير صحيح. المحاولات الباقية: %d.", codeMaxAttempts-attempts))
	case !claimed:
		refuse(http.StatusConflict, "code_in_use", "هذا الكود قيد الاستخدام الآن. انتظر لحظة.")
	default:
		return p, codeHash, true
	}
	return PendingSignup{}, "", false
}

// releaseCode gives a claimed code back after a passing failure, so the same code can be tried again.
func (h *Handler) releaseCode(ctx context.Context, key, codeHash string) {
	_ = h.signups.ReleaseCode(context.WithoutCancel(ctx), key, codeHash)
}
