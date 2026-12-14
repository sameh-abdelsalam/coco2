package storefront

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// A catalog read carries an ETag, varies by store key, and a repeat with that ETag gets an empty 304.
func TestWritePublic(t *testing.T) {
	r := httptest.NewRequest(http.MethodGet, "/products", nil)
	w := httptest.NewRecorder()
	writePublic(w, r, 10, map[string]int{"a": 1})
	etag := w.Header().Get("ETag")
	if w.Code != http.StatusOK || etag == "" || w.Header().Get("Vary") != "X-Store-Key" || w.Body.String() != "{\"a\":1}\n" {
		t.Fatalf("first read: %d %q %q %q", w.Code, etag, w.Header().Get("Vary"), w.Body.String())
	}
	r.Header.Set("If-None-Match", etag)
	w = httptest.NewRecorder()
	writePublic(w, r, 10, map[string]int{"a": 1})
	if w.Code != http.StatusNotModified || w.Body.Len() != 0 {
		t.Fatalf("repeat: %d %q", w.Code, w.Body.String())
	}
	w = httptest.NewRecorder()
	writePublic(w, r, 10, map[string]int{"a": 2})
	if w.Code != http.StatusOK {
		t.Fatalf("changed data answered %d", w.Code)
	}
}

// If-None-Match is a list compared weakly: a strong form, a list holding the tag, and *
// all match; another tag does not.
func TestETagMatchesForms(t *testing.T) {
	etag := `W/"abc"`
	for header, want := range map[string]bool{
		`W/"abc"`: true, `"abc"`: true, `W/"x", "abc"`: true, `*`: true,
		`W/"abd"`: false, ``: false,
	} {
		if got := etagMatches(header, etag); got != want {
			t.Errorf("etagMatches(%q) = %v, want %v", header, got, want)
		}
	}
}
