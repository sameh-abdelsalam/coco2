package billing

import (
	"bytes"
	"html/template"
	"strings"

	"coco/services/api/internal/mail"
)

// payReminderHTML: the pay reminder goes by email, not WhatsApp (owner 2026-12-08: Meta counts it as
// marketing, and marketing goes by email). Same white card and wordmark as the code emails
// (auth/code_email.go), Egyptian wording like the platform WhatsApp messages.
var payReminderHTML = template.Must(template.New("pay").Parse(`<!doctype html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light only"><title>{{.Subject}}</title></head>
<body style="margin:0; padding:0; background:#FFFFFF; font-family:'Thmanyah Sans', Tahoma, Arial, sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF"><tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF" style="max-width:480px; border:1px solid #C5CED9; border-radius:5px;">
    <tr><td align="center" dir="rtl" style="padding:28px 24px 8px;">
      <p style="margin:0; font-size:30px; font-weight:500;"><span style="color:#00A844;">كوكو</span> <span style="color:#17212F;">أوردرز</span></p>
    </td></tr>
    <tr><td dir="rtl" style="padding:12px 24px 0; text-align:right; color:#17212F; font-size:15px; line-height:1.9;">
      <p style="margin:0;">أهلًا يا <b>{{.Name}}</b></p>
      {{range .Lines}}<p style="margin:12px 0 0;">{{.}}</p>{{end}}
    </td></tr>
    <tr><td align="center" style="padding:20px 24px 28px;">
      <a href="{{.Link}}" style="display:inline-block; padding:12px 28px; background:#0F9D58; color:#FFFFFF; text-decoration:none; border-radius:5px; font-size:15px; font-weight:500;">{{.Button}}</a>
    </td></tr>
  </table>
  <p dir="rtl" style="margin:16px 0 0; font-size:12px; color:#68778A;">فريق كوكو أوردرز</p>
</td></tr></table>
</body>
</html>`))

const payReminderSubject = "متجرك جاهز على كوكو أوردرز: ناقص تفعيل الاشتراك"

// payReminderEmail builds the pay reminder; link is the dashboard's subscription page.
func payReminderEmail(to, name, store, link string) (mail.Message, error) {
	var b bytes.Buffer
	return billingEmail(to, payReminderSubject, name, link, "الاشتراك الآن",
		"متجر "+store+" جاهز على كوكو أوردرز، ناقص خطوة واحدة بس وهي تفعيل الاشتراك عشان تشتغل بكل مزايا المنصة",
		"تقدر تدفع من صفحة الاشتراك في لوحة التحكم بالكارت أو المحفظة أو فوري أو أمان أو Apple Pay")
}

// lockEmail warns before a stopped store is closed or deleted (owner 2026-12-11); email only, no
// new Meta template.
func lockEmail(kind, to, name, store, link string) (mail.Message, error) {
	if kind == "closing" {
		return billingEmail(to, "متجرك هيتقفل بكرة على كوكو أوردرز", name, link, "ادفع الاشتراك",
			"اشتراك متجر "+store+" خلص والمتجر واقف من يومين",
			"لو الاشتراك ما اتدفعش النهارده المتجر هيتقفل ومحدش هيقدر يفتحه، وكل بياناتك محفوظة لحد ما تدفع")
	}
	return billingEmail(to, "بيانات متجرك هتتمسح خلال أسبوع", name, link, "ادفع الاشتراك",
		"متجر "+store+" مقفول من غير اشتراك، وبياناته كلها هتتمسح نهائي خلال 7 أيام",
		"لو دفعت الاشتراك قبلها المتجر يرجع يشتغل فورًا بكل بياناته")
}

func billingEmail(to, subject, name, link, button string, lines ...string) (mail.Message, error) {
	var b bytes.Buffer
	if err := payReminderHTML.Execute(&b, map[string]any{"Subject": subject, "Name": name, "Link": link, "Button": button, "Lines": lines}); err != nil {
		return mail.Message{}, err
	}
	text := "أهلًا يا " + name + "\n\n" + strings.Join(lines, "\n\n") + "\n\n" + link + "\n\nفريق كوكو أوردرز\n"
	return mail.Message{To: to, Subject: subject, HTML: b.String(), Text: text}, nil
}
