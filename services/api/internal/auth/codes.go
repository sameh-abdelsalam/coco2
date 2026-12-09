package auth

import (
	"context"
	"errors"

	"coco/services/api/internal/mail"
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
