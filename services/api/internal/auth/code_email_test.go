package auth

import (
	"strings"
	"testing"
)

// The code email uses the platform font and the dashboard's tone: simple formal Arabic, never
// first person, English digits, and no word of the old colloquial copy.
func TestCodeEmailFontAndTone(t *testing.T) {
	m, err := codeEmail(purposeSignup, "a@b.co", "123456", 10, "https://dashboard.example")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(m.HTML, "Thmanyah Sans") || !strings.Contains(m.HTML, "@dawod/thmanyah-font-web@1.2.0/sans.css") {
		t.Fatal("the email must load the platform font from its package stylesheet")
	}
	if strings.Contains(m.HTML, "Vodafone") || strings.Contains(m.HTML, "Serif Text") {
		t.Fatal("the email still names the old font")
	}
	for _, old := range []string{"بتاعك", "دقايق", "متشاركوش", "مش هيطلبه", "اللي", " ده"} {
		if strings.Contains(m.HTML, old) || strings.Contains(m.Text, old) || strings.Contains(m.Subject, old) {
			t.Fatalf("colloquial word %q is still in the email", old)
		}
	}
	for _, r := range m.HTML + m.Text {
		if r >= '٠' && r <= '٩' {
			t.Fatal("digits in the email must be English")
		}
	}
	if !strings.Contains(m.Subject, "CoCo Orders") || !strings.Contains(m.HTML, ">CoCo</span>") || !strings.Contains(m.Text, "CoCo Orders") {
		t.Fatal("the platform name is always written CoCo Orders")
	}
	if strings.Contains(m.HTML+m.Text+m.Subject, "كوكو") {
		t.Fatal("the Arabic spelling of the platform name must not appear")
	}
	if !strings.Contains(m.Text, "123456") || !strings.Contains(m.Text, "10 دقائق") {
		t.Fatalf("the text part must carry the code and its time: %q", m.Text)
	}
}

// Every code email says what it is for, in its subject, heading and text (owner, 2026-12-03).
func TestCodeEmailSaysItsPurpose(t *testing.T) {
	for _, c := range []struct {
		p    codePurpose
		word string
	}{{purposeSignup, "إنشاء حساب"}, {purposeReset, "كلمة السر"}} {
		m, err := codeEmail(c.p, "a@b.co", "123456", 10, "https://dashboard.example")
		if err != nil {
			t.Fatal(err)
		}
		for name, s := range map[string]string{"subject": m.Subject, "html": m.HTML, "text": m.Text} {
			if !strings.Contains(s, c.word) {
				t.Fatalf("%s of the %q email does not say %q", name, c.p.Title, c.word)
			}
		}
	}
}
