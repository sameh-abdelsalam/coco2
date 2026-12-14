package mcp

import (
	"strings"
	"testing"
)

// Edits apply in order on a working copy, all or nothing, and name the edit that failed.
func TestApplyEdits(t *testing.T) {
	texts := map[string]string{"home": "<h1>a</h1><p>a</p>", "style": "h1{color:red}"}
	get := func(in string) (string, bool) { v, ok := texts[in]; return v, ok }
	set := func(in, v string) { texts[in] = v }
	if msg := applyEdits([]edit{{In: "home", Old: "<h1>a", New: "<h1>b"}, {In: "home", Old: "<h1>b</h1>", New: "<h2>b</h2>"}}, get, set); msg != "" || texts["home"] != "<h2>b</h2><p>a</p>" {
		t.Fatalf("chained edits: %q %q", msg, texts["home"])
	}
	for _, bad := range [][]edit{
		{{In: "style", Old: "red", New: "blue"}, {In: "home", Old: "missing", New: "x"}},
		{{In: "home", Old: "p>", New: "x"}}, // twice: <p> and </p>
		{{In: "nope", Old: "a", New: "x"}},
		{{In: "home", Old: "", New: "x"}},
	} {
		if msg := applyEdits(bad, get, set); msg == "" || !strings.HasPrefix(msg, "التعديل") {
			t.Errorf("edit %+v accepted: %q", bad, msg)
		}
	}
	if texts["style"] != "h1{color:red}" {
		t.Fatalf("a refused batch changed a text: %q", texts["style"])
	}
	if msg := applyEdits([]edit{{In: "home", Old: "p>", New: "q>", ReplaceAll: true}}, get, set); msg != "" || texts["home"] != "<h2>b</h2><q>a</q>" {
		t.Fatalf("replaceAll: %q %q", msg, texts["home"])
	}
}

// A replace-all chain cannot expand a text without bound.
func TestApplyEditsExpansionBounded(t *testing.T) {
	texts := map[string]string{"home": strings.Repeat("a", 1000)}
	get := func(in string) (string, bool) { v, ok := texts[in]; return v, ok }
	set := func(in, v string) { texts[in] = v }
	edits := make([]edit, 0, 30)
	for range 30 {
		edits = append(edits, edit{In: "home", Old: "a", New: "aa", ReplaceAll: true})
	}
	if msg := applyEdits(edits, get, set); msg == "" {
		t.Fatal("unbounded expansion accepted")
	}
	if len(texts["home"]) != 1000 {
		t.Fatal("a refused edit chain still changed the text")
	}
	many := make([]edit, 201)
	if msg := applyEdits(many, get, set); msg == "" {
		t.Fatal("more than 200 edits accepted")
	}
}
