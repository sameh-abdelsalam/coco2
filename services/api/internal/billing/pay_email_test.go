package billing

import (
	"strings"
	"testing"
)

// A store name typed by the merchant is escaped in the HTML email, and the link is in both bodies.
func TestPayReminderEmail(t *testing.T) {
	m, err := payReminderEmail("a@b.co", "أحمد", "<script>x</script>", "https://dashboard.example/settings/subscription")
	if err != nil {
		t.Fatal(err)
	}
	if m.To != "a@b.co" || strings.Contains(m.HTML, "<script>") || !strings.Contains(m.HTML, "/settings/subscription") || !strings.Contains(m.Text, "/settings/subscription") {
		t.Fatalf("email = %+v", m)
	}
}
