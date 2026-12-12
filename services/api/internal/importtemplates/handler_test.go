package importtemplates

import (
	"strings"
	"testing"
)

func TestValidTemplateBounds(t *testing.T) {
	ok := template{Target: "products", Fingerprint: "abc", Name: "ملف المورد", Mapping: map[string]string{"الاسم": "name"}}
	if !validTemplate(ok) {
		t.Fatal("a normal mapping refused")
	}
	bad := ok
	bad.Fingerprint = strings.Repeat("x", 300)
	if validTemplate(bad) {
		t.Fatal("a giant fingerprint accepted")
	}
	bad = ok
	bad.Mapping = map[string]string{}
	for i := 0; i < 101; i++ {
		bad.Mapping[string(rune(i))] = "x"
	}
	if validTemplate(bad) {
		t.Fatal("101 mapping entries accepted")
	}
}
