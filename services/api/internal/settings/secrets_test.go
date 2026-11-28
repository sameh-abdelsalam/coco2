package settings

import (
	"encoding/json"
	"strings"
	"testing"
)

// A saved key is never read back, survives a save that leaves it empty with the "saved" flag, and
// is removed when the flag is off.
func TestTrackingSecrets(t *testing.T) {
	stored := json.RawMessage(`{"meta":{"enabled":true,"id":"1","token":"SECRET"},"serverSide":true}`)
	masked := string(maskTracking(stored))
	if strings.Contains(masked, "SECRET") || !strings.Contains(masked, `"tokenSaved":true`) {
		t.Fatalf("masked: %s", masked)
	}
	kept := string(mergeTracking(json.RawMessage(masked), stored))
	if !strings.Contains(kept, `"token":"SECRET"`) || strings.Contains(kept, "tokenSaved") {
		t.Fatalf("kept: %s", kept)
	}
	removed := string(mergeTracking(json.RawMessage(`{"meta":{"enabled":true,"id":"1","token":""}}`), stored))
	if strings.Contains(removed, "SECRET") {
		t.Fatalf("removed: %s", removed)
	}
	changed := string(mergeTracking(json.RawMessage(`{"meta":{"token":"NEW","tokenSaved":true}}`), stored))
	if !strings.Contains(changed, `"token":"NEW"`) {
		t.Fatalf("changed: %s", changed)
	}
}
