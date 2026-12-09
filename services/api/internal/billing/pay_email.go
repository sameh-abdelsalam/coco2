package billing

import (
	"bytes"
	"html/template"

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
      <p style="margin:12px 0 0;">متجر <b>{{.Store}}</b> جاهز على كوكو أوردرز<br>ناقص خطوة واحدة بس وهي <b>تفعيل الاشتراك</b><br>عشان تشتغل بكل مزايا المنصة</p>
      <p style="margin:12px 0 0;">تقدر تدفع من صفحة الاشتراك في لوحة التحكم<br>بالكارت أو المحفظة أو فوري أو أمان أو Apple Pay</p>
    </td></tr>
    <tr><td align="center" style="padding:20px 24px 28px;">
      <a href="{{.Link}}" style="display:inline-block; padding:12px 28px; background:#0F9D58; color:#FFFFFF; text-decoration:none; border-radius:5px; font-size:15px; font-weight:500;">الاشتراك الآن</a>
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
	if err := payReminderHTML.Execute(&b, map[string]string{"Subject": payReminderSubject, "Name": name, "Store": store, "Link": link}); err != nil {
		return mail.Message{}, err
	}
	text := "أهلًا يا " + name + "\n\nمتجر " + store + " جاهز على كوكو أوردرز\nناقص خطوة واحدة بس وهي تفعيل الاشتراك\nعشان تشتغل بكل مزايا المنصة\n\nتقدر تدفع من صفحة الاشتراك في لوحة التحكم\nبالكارت أو المحفظة أو فوري أو أمان أو Apple Pay\n\n" + link + "\n\nفريق كوكو أوردرز\n"
	return mail.Message{To: to, Subject: payReminderSubject, HTML: b.String(), Text: text}, nil
}
