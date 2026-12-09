package mcp

import (
	"errors"
	"strings"
	"testing"

	"coco/services/api/internal/themes"
)

func TestProblemsTextAndAsk(t *testing.T) {
	if _, ok := problemsText(errors.New("x")); ok {
		t.Error("a plain error is not a problems list")
	}
	txt, ok := problemsText(&themes.Problems{Fields: map[string]string{"sections.cart": "missing"}})
	if !ok || !strings.Contains(txt, "sections.cart") {
		t.Errorf("problems text: %q", txt)
	}
	if !strings.Contains(askMerchant("https://x/p"), "https://x/p") {
		t.Error("the merchant line carries the preview link")
	}
	names := map[string]bool{}
	for _, tl := range tools {
		names[tl.Name] = true
	}
	for _, n := range []string{"get_started", "rollback_design", "rollback_page", "publish_design", "save_page"} {
		if !names[n] {
			t.Errorf("tool %s missing", n)
		}
	}
}
