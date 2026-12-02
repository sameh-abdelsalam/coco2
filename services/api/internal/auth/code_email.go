package auth

import (
	"bytes"
	"fmt"
	"html/template"

	"koko/services/api/internal/mail"
)

// codeSubject is the subject of the sign-up code email.
const codeSubject = "كود التأكيد في CoCo Orders"

// codeEmailHTML: a white card that dark mode never changes, the wordmark, the code in a dashed
// box, how long it lasts, and a note to ignore the email when it was not asked for. The layout
// follows the owner's chosen design (taken from Yalla Orders with the owner's approval,
// 2026-11-26), in koko's green. The font is the platform's (Thmanyah Serif Text, owner 2026-12-02)
// and the words are the dashboard's: simple formal Arabic, never first person. Mail apps that
// ignore web fonts (Gmail, Outlook) fall back to the system serif.
var codeEmailHTML = template.Must(template.New("code").Parse(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>{{.Subject}}</title>
<style>
:root { color-scheme: light only; supported-color-schemes: light only; }
@media (prefers-color-scheme: dark) {
  body, .bg { background: #FFFFFF !important; }
  .card { background: #FFFFFF !important; }
  .ink { color: #17212F !important; }
  .muted { color: #526174 !important; }
  .brand { color: #00A844 !important; }
}
[data-ogsc] .ink { color: #17212F !important; }
[data-ogsb] .bg, [data-ogsb] .card { background: #FFFFFF !important; }
@font-face { font-family: 'Thmanyah Serif Text'; font-weight: 400; src: url('{{.Assets}}/fonts/thmanyah-serif-text-Regular.woff2') format('woff2'); }
@font-face { font-family: 'Thmanyah Serif Text'; font-weight: 500; src: url('{{.Assets}}/fonts/thmanyah-serif-text-Medium.woff2') format('woff2'); }
@font-face { font-family: 'Thmanyah Serif Text'; font-weight: 900; src: url('{{.Assets}}/fonts/thmanyah-serif-text-Black.woff2') format('woff2'); }
body, table, td, p, h1, div, span { font-family: 'Thmanyah Serif Text', Georgia, 'Times New Roman', serif; font-weight: 400; }
</style>
</head>
<body class="bg" style="margin:0; padding:0; background:#FFFFFF; background-image:linear-gradient(#FFFFFF,#FFFFFF);">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg" bgcolor="#FFFFFF" style="background:#FFFFFF; background-image:linear-gradient(#FFFFFF,#FFFFFF);">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" bgcolor="#FFFFFF" style="max-width:480px; background:#FFFFFF; background-image:linear-gradient(#FFFFFF,#FFFFFF); border:1px solid #C5CED9; border-radius:5px;">
        <tr>
          <td align="center" dir="rtl" style="padding:28px 24px 8px; text-align:center;">
            <p style="margin:0; font-size:30px; font-weight:500;"><span dir="ltr"><span class="brand" style="color:#00A844;">CoCo</span> <span class="ink" style="color:#17212F;">Orders</span></span></p>
          </td>
        </tr>
        <tr>
          <td align="center" dir="rtl" style="padding:8px 24px 0; text-align:center;">
            <h1 class="ink" style="margin:0; font-size:22px; font-weight:900; color:#17212F;">كود التأكيد</h1>
            <p class="muted" style="margin:8px 0 0; font-size:15px; color:#526174;">اكتب الكود التالي في الصفحة المفتوحة.</p>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:20px 24px;">
            <div dir="ltr" class="brand" style="display:inline-block; padding:12px 24px; border:1px dashed #00A844; border-radius:5px; font-size:34px; font-weight:500; letter-spacing:10px; color:#00A844; font-family:'Thmanyah Serif Text', Georgia, serif;">{{.Code}}</div>
          </td>
        </tr>
        <tr>
          <td align="center" dir="rtl" style="padding:0 24px 8px; text-align:center;">
            <p class="ink" style="margin:0; font-size:15px; color:#17212F;">الكود صالح لمدة {{.Minutes}} دقائق.</p>
            <p class="ink" style="margin:6px 0 0; font-size:15px; color:#17212F;">يُمنع مشاركة الكود مع أي شخص، ولن يطلبه فريق CoCo Orders أبدًا.</p>
          </td>
        </tr>
        <tr>
          <td align="center" dir="rtl" style="padding:16px 24px 28px; text-align:center; border-top:1px dashed #C5CED9;">
            <p class="muted" style="margin:0; font-size:13px; color:#68778A;">إذا لم يُطلب هذا الكود، يمكن تجاهل هذه الرسالة.</p>
          </td>
        </tr>
      </table>
      <p dir="rtl" style="margin:16px 0 0; font-size:12px; color:#68778A; text-align:center;">CoCo Orders · متجرك أونلاين في دقيقة</p>
    </td>
  </tr>
</table>
</body>
</html>`))

// codeEmail builds the sign-up code email; assets is the public site that serves the font files.
func codeEmail(to, code string, minutes int, assets string) (mail.Message, error) {
	var html bytes.Buffer
	data := struct {
		Subject, Code, Assets string
		Minutes               int
	}{codeSubject, code, assets, minutes}
	if err := codeEmailHTML.Execute(&html, data); err != nil {
		return mail.Message{}, err
	}
	text := fmt.Sprintf("كود التأكيد في CoCo Orders\n\n%s\n\nالكود صالح لمدة %d دقائق.\nيُمنع مشاركة الكود مع أي شخص، ولن يطلبه فريق CoCo Orders أبدًا.\nإذا لم يُطلب هذا الكود، يمكن تجاهل هذه الرسالة.\n", code, minutes)
	return mail.Message{To: to, Subject: codeSubject, HTML: html.String(), Text: text}, nil
}
