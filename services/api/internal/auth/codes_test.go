package auth

import (
	"context"
	"strings"
	"testing"
	"time"

	"coco/services/api/internal/mail"
)

type memMail struct{ sent []mail.Message }

func (m *memMail) Send(_ context.Context, msg mail.Message) error {
	m.sent = append(m.sent, msg)
	return nil
}

// With a mailer the code goes to the email, never to WhatsApp, and the answer says so.
func TestCodesByEmail(t *testing.T) {
	wa, box := &memSender{}, &memMail{}
	h := NewHandler(newMemAuthStore(), nil, "0123456789abcdef0123456789abcdef", time.Hour)
	h.EnableSignup(newMemSignupStore(), wa, box)
	if err := h.sendCode(context.Background(), purposeSignup, "01012345678", "a@b.co", "123456"); err != nil {
		t.Fatal(err)
	}
	if len(wa.sent) != 0 || len(box.sent) != 1 || box.sent[0].To != "a@b.co" || !strings.Contains(box.sent[0].Text, "123456") {
		t.Fatalf("wa %v mail %+v", wa.sent, box.sent)
	}
	if h.sendCode(context.Background(), purposeReset, "01012345678", "", "123456") == nil {
		t.Fatal("no email must fail")
	}
	if !strings.Contains(h.codeWhere(), "البريد") {
		t.Fatal(h.codeWhere())
	}
}
