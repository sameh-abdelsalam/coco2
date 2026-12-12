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
	stored = json.RawMessage(`{"tiktok":{"enabled":true,"id":"1","token":"SECRET"}}`)
	removed := string(mergeTracking(json.RawMessage(`{"tiktok":{"enabled":true,"id":"1","token":""}}`), stored))
	if strings.Contains(removed, "SECRET") {
		t.Fatalf("removed: %s", removed)
	}
	changed := string(mergeTracking(json.RawMessage(`{"tiktok":{"token":"NEW","tokenSaved":true}}`), stored))
	if !strings.Contains(changed, `"token":"NEW"`) {
		t.Fatalf("changed: %s", changed)
	}
}

// Meta's pixel and key are never typed by hand: a save keeps what the automatic connect stored.
func TestMetaPixelOnlyFromConnect(t *testing.T) {
	stored := json.RawMessage(`{"meta":{"enabled":true,"id":"1","token":"SECRET","source":"meta"}}`)
	got := string(mergeTracking(json.RawMessage(`{"meta":{"enabled":false,"id":"999","token":"HAND","source":"x"}}`), stored))
	if !strings.Contains(got, `"id":"1"`) || !strings.Contains(got, `"token":"SECRET"`) || !strings.Contains(got, `"source":"meta"`) || !strings.Contains(got, `"enabled":false`) {
		t.Fatalf("got: %s", got)
	}
	if got := string(mergeTracking(json.RawMessage(`{"meta":{"id":"999"}}`), nil)); strings.Contains(got, "999") {
		t.Fatalf("never connected: %s", got)
	}
}

func TestMaskTrackingFailsClosed(t *testing.T) {
	if got := string(maskTracking(json.RawMessage(`{"meta":{"token":"SECRET"`))); got != "{}" {
		t.Fatalf("unmaskable tracking handed back: %s", got)
	}
}
