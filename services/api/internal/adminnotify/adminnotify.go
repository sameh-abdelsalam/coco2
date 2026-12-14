// Package adminnotify emails the platform admins about platform events (owner 2026-12-07): a new
// store, a paid subscription, a new design request. Sending never blocks or fails the request.
package adminnotify

import (
	"context"
	"html"
	"log/slog"
	"strings"
	"time"

	"coco/services/api/internal/mail"
)

// Sender delivers one email (mail.Sender).
type Sender interface {
	Send(ctx context.Context, m mail.Message) error
}

// Notifier emails every admin; a nil Notifier or one without admins sends nothing.
type Notifier struct {
	sender Sender
	to     []string
	log    *slog.Logger
}

func New(sender Sender, to []string, log *slog.Logger) *Notifier {
	return &Notifier{sender: sender, to: to, log: log}
}

// Notify sends subject and lines to every admin in the background.
func (n *Notifier) Notify(subject string, lines ...string) {
	if n == nil || n.sender == nil || len(n.to) == 0 {
		return
	}
	m := Message(subject, lines)
	go func() {
		for _, to := range n.to {
			// A fresh budget per admin: one slow relay must not eat the others' time.
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			m.To = to
			if err := n.sender.Send(ctx, m); err != nil && n.log != nil {
				n.log.Warn("admin notify", "err", err, "subject", subject)
			}
			cancel()
		}
	}()
}

// Message builds the email: a plain heading and one paragraph per line.
func Message(subject string, lines []string) mail.Message {
	var b strings.Builder
	b.WriteString(`<!doctype html><html lang="ar" dir="rtl"><body style="margin:0;padding:24px;background:#fff;color:#333;font-family:'Thmanyah Sans',Tahoma,sans-serif">`)
	b.WriteString(`<p style="font-size:20px;margin:0 0 16px;font-feature-settings:'ss01'"><span style="color:#0F9D58">كوكو</span> أوردرز</p>`)
	b.WriteString(`<h1 style="font-size:18px;font-weight:500;margin:0 0 12px">` + html.EscapeString(subject) + `</h1>`)
	for _, l := range lines {
		b.WriteString(`<p style="font-size:14px;line-height:1.7;margin:0 0 6px">` + html.EscapeString(l) + `</p>`)
	}
	b.WriteString(`<p style="font-size:12px;color:#737373;margin-top:20px">التفاصيل في لوحة إدارة المنصة.</p></body></html>`)
	return mail.Message{Subject: subject + " | CoCo Orders", HTML: b.String(), Text: subject + "\n\n" + strings.Join(lines, "\n")}
}
