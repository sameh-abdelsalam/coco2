package auth

import (
	"bytes"
	"fmt"
	"html/template"

	"koko/services/api/internal/mail"
)

// codeSubject is the subject of the sign-up code email.
const codeSubject = "كـــود التأكيـــد بتاعك في كوكو أوردرز"

// codeEmailHTML: a white card that dark mode never changes, the wordmark, the code in a dashed
// box, how long it lasts, and a note to ignore the email when it was not asked for. The layout
// follows the owner's chosen design (taken from Yalla Orders with the owner's approval,
// 2026-11-26), in koko's green and font.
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
@font-face { font-family: 'Vodafone'; src: url('{{.Assets}}/fonts/vodafone/vodafone-regular-ar.woff') format('woff'); unicode-range: U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF; }
@font-face { font-family: 'Vodafone'; src: url('{{.Assets}}/fonts/vodafone/vodafone-regular-en.woff') format('woff'); unicode-range: U+0000-05FF, U+2000-206F, U+20A0-20CF, U+2100-214F; }
@font-face { font-family: 'Thmanyah Serif Text'; font-weight: 400; src: url('{{.Assets}}/fonts/thmanyah-serif-text/woff2/thmanyah-serif-text-Regular.woff2') format('woff2'); }
@font-face { font-family: 'Thmanyah Serif Text'; font-weight: 700; src: url('{{.Assets}}/fonts/thmanyah-serif-text/woff2/thmanyah-serif-text-Bold.woff2') format('woff2'); }
body, table, td, p, h1 { font-family: 'Vodafone', 'Thmanyah Serif Text', 'Noto Naskh Arabic', Tahoma, Arial, sans-serif; }
</style>
</head>
<body class="bg" style="margin:0; padding:0; background:#FFFFFF; background-image:linear-gradient(#FFFFFF,#FFFFFF);">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg" bgcolor="#FFFFFF" style="background:#FFFFFF; background-image:linear-gradient(#FFFFFF,#FFFFFF);">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" bgcolor="#FFFFFF" style="max-width:480px; background:#FFFFFF; background-image:linear-gradient(#FFFFFF,#FFFFFF); border:1px solid #C5CED9; border-radius:5px;">
        <tr>
          <td align="center" dir="rtl" style="padding:28px 24px 8px; text-align:center;">
            <p style="margin:0; font-size:30px; font-weight:700;"><span class="brand" style="color:#00A844;">كـــوكو</span> <span class="ink" style="color:#17212F;">أوردرز</span></p>
          </td>
        </tr>
        <tr>
          <td align="center" dir="rtl" style="padding:8px 24px 0; text-align:center;">
            <h1 class="ink" style="margin:0; font-size:22px; font-weight:700; color:#17212F;">كـــود التأكيـــد بتاعك</h1>
            <p class="muted" style="margin:8px 0 0; font-size:15px; color:#526174;">اكتـــب الكود ده في الصفحة اللي فاتحها</p>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:20px 24px;">
            <div dir="ltr" class="brand" style="display:inline-block; padding:12px 24px; border:1px dashed #00A844; border-radius:5px; font-size:34px; font-weight:700; letter-spacing:10px; color:#00A844; font-family:'Thmanyah Serif Text', Tahoma, Arial, sans-serif;">{{.Code}}</div>
          </td>
        </tr>
        <tr>
          <td align="center" dir="rtl" style="padding:0 24px 8px; text-align:center;">
            <p class="ink" style="margin:0; font-size:15px; color:#17212F;">صالـــح لمـــدة {{.Minutes}} دقايق</p>
            <p class="ink" style="margin:6px 0 0; font-size:15px; color:#17212F;">متشاركوش مع أي حد، وفريق كوكو أوردرز مش هيطلبه منك أبدًا</p>
          </td>
        </tr>
        <tr>
          <td align="center" dir="rtl" style="padding:16px 24px 28px; text-align:center; border-top:1px dashed #C5CED9;">
            <p class="muted" style="margin:0; font-size:13px; color:#68778A;">لو مطلبتـــش الكود ده تقدر تتجاهـــل الإيميل</p>
          </td>
        </tr>
      </table>
      <p dir="rtl" style="margin:16px 0 0; font-size:12px; color:#68778A; text-align:center;">كـــوكو أوردرز · متجرك أونلاين في دقيقة</p>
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
	text := fmt.Sprintf("كـــود التأكيـــد بتاعك في كوكو أوردرز\n\n%s\n\nصالـــح لمـــدة %d دقايق\nمتشاركوش مع أي حد، وفريق كوكو أوردرز مش هيطلبه منك أبدًا\nلو مطلبتـــش الكود ده تقدر تتجاهـــل الإيميل\n", code, minutes)
	return mail.Message{To: to, Subject: codeSubject, HTML: html.String(), Text: text}, nil
}
