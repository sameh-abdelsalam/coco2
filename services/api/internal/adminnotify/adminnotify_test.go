package adminnotify

import (
	"strings"
	"testing"
)

// Store names typed by merchants are escaped in the HTML email.
func TestMessageEscapes(t *testing.T) {
	m := Message("متجر جديد", []string{`<script>x</script>`})
	if strings.Contains(m.HTML, "<script>") || !strings.Contains(m.Text, "<script>x</script>") || !strings.HasSuffix(m.Subject, "CoCo Orders") {
		t.Fatalf("message: %+v", m)
	}
	var n *Notifier
	n.Notify("nothing") // nil notifier sends nothing and does not panic
}
