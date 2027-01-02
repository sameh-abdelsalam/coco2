package auth

import (
	"bytes"
	"fmt"
	"html/template"

	"coco/services/api/internal/mail"
)

// codePurpose says what a code email is for (owner, 2026-12-03: every email says plainly what it
// is about): its subject, heading, the line that explains it and the line for someone who did not ask.
type codePurpose struct {
	Subject, Title, Lead, Ignore string
}

var (
	// purposeSignup: the code that confirms a new account (signup.go).
	purposeSignup = codePurpose{
		Subject: "كود تأكيد إنشاء حساب جديد في CoCo Orders",
		Title:   "تأكيد إنشاء حساب جديد",
		Lead:    "هذا الكود لتأكيد إنشاء حساب جديد في CoCo Orders بهذا البريد الإلكتروني. اكتبه في صفحة إنشاء الحساب المفتوحة.",
		Ignore:  "إذا لم يُطلب إنشاء حساب بهذا البريد، يمكن تجاهل هذه الرسالة، ولن يُنشأ أي حساب.",
	}
	// purposeReset: the code that lets the account owner set a new password (reset.go).
	purposeReset = codePurpose{
		Subject: "كود إعادة تعيين كلمة المرور في CoCo Orders",
		Title:   "إعادة تعيين كلمة المرور",
		Lead:    "هذا الكود لإعادة تعيين كلمة المرور لحسابك في CoCo Orders. اكتبه في صفحة استعادة كلمة المرور المفتوحة.",
		Ignore:  "إذا لم يُطلب تغيير كلمة المرور، يمكن تجاهل هذه الرسالة، وتبقى كلمة المرور كما هي.",
	}
	// purposeEmail: the code that proves a new account email before it is saved (account_change.go).
	purposeEmail = codePurpose{
		Subject: "كود تأكيد البريد الإلكتروني الجديد في CoCo Orders",
		Title:   "تأكيد البريد الإلكتروني الجديد",
		Lead:    "هذا الكود لاستخدام هذا البريد الإلكتروني في حسابك على CoCo Orders. اكتبه في صفحة بيانات الحساب المفتوحة.",
		Ignore:  "إذا لم يُطلب هذا التغيير، يمكن تجاهل هذه الرسالة، ولن يُستخدم هذا البريد في أي حساب.",
	}
	// purposePlatform: the code that sets a platform admin's password (internal/platformadmin).
	purposePlatform = codePurpose{
		Subject: "كود تعيين كلمة المرور للوحة إدارة CoCo Orders",
		Title:   "تعيين كلمة المرور للوحة الإدارة",
		Lead:    "هذا الكود لتعيين كلمة المرور لحساب إدارة منصة CoCo Orders. اكتبه في صفحة لوحة الإدارة المفتوحة.",
		Ignore:  "إذا لم يُطلب تعيين كلمة المرور، يمكن تجاهل هذه الرسالة، وتبقى كلمة المرور كما هي.",
	}
)

// codeEmailHTML: a white card that dark mode never changes, the wordmark, the code in a dashed
// box, how long it lasts, and a note to ignore the email when it was not asked for. The layout
// follows the owner's chosen design (taken from Yalla Orders with the owner's approval,
// 2026-11-26), in CoCo Orders' green. The font is the platform's (Thmanyah Sans, owner 2026-12-04; no outside stylesheet, used where installed)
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
body, table, td, p, h1, div, span { font-family: 'Thmanyah Sans', Tahoma, Arial, sans-serif; font-weight: 400; }
</style>
</head>
<body class="bg" style="margin:0; padding:0; background:#FFFFFF; background-image:linear-gradient(#FFFFFF,#FFFFFF);">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg" bgcolor="#FFFFFF" style="background:#FFFFFF; background-image:linear-gradient(#FFFFFF,#FFFFFF);">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" bgcolor="#FFFFFF" style="max-width:480px; background:#FFFFFF; background-image:linear-gradient(#FFFFFF,#FFFFFF); border:1px solid #C5CED9; border-radius:7px;">
        <tr>
          <td align="center" dir="rtl" style="padding:28px 24px 8px; text-align:center;">
            <p style="margin:0; font-size:30px; font-weight:500;"><span class="brand" style="color:#00A844;">كوكو</span> <span class="ink" style="color:#17212F;">أوردرز</span></p>
          </td>
        </tr>
        <tr>
          <td align="center" dir="rtl" style="padding:8px 24px 0; text-align:center;">
            <h1 class="ink" style="margin:0; font-size:22px; font-weight:500; color:#17212F;">{{.Title}}</h1>
            <p class="muted" style="margin:8px 0 0; font-size:15px; color:#526174;">{{.Lead}}</p>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:20px 24px;">
            <div dir="ltr" class="brand" style="display:inline-block; padding:12px 24px; border:1px dashed #00A844; border-radius:7px; font-size:34px; font-weight:500; letter-spacing:10px; color:#00A844; font-family:'Thmanyah Sans', Tahoma, Arial, sans-serif;">{{.Code}}</div>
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
            <p class="muted" style="margin:0; font-size:13px; color:#68778A;">{{.Ignore}}</p>
          </td>
        </tr>
      </table>
      <p dir="rtl" style="margin:16px 0 0; font-size:12px; color:#68778A; text-align:center;">CoCo Orders · متجرك أونلاين في دقيقة</p>
    </td>
  </tr>
</table>
</body>
</html>`))

// codeEmail builds a code email for its purpose; assets is the public site address.
func codeEmail(purpose codePurpose, to, code string, minutes int, assets string) (mail.Message, error) {
	var html bytes.Buffer
	data := struct {
		codePurpose
		Code, Assets string
		Minutes      int
	}{purpose, code, assets, minutes}
	if err := codeEmailHTML.Execute(&html, data); err != nil {
		return mail.Message{}, err
	}
	text := fmt.Sprintf("%s\n\n%s\n\n%s\n\nالكود صالح لمدة %d دقائق.\nيُمنع مشاركة الكود مع أي شخص، ولن يطلبه فريق CoCo Orders أبدًا.\n%s\n", purpose.Title, purpose.Lead, code, minutes, purpose.Ignore)
	return mail.Message{To: to, Subject: purpose.Subject, HTML: html.String(), Text: text}, nil
}

// PlatformCodeEmail is the email carrying a platform admin's password code.
func PlatformCodeEmail(to, code string, minutes int, assets string) (mail.Message, error) {
	return codeEmail(purposePlatform, to, code, minutes, assets)
}
