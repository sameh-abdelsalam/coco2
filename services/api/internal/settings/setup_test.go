package settings

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestCleanSetup(t *testing.T) {
	for in, want := range map[string]string{
		`{}`: `{"reviewed":[],"hidden":false}`,
		`{"reviewed":["store"],"hidden":true,"other":1}`: `{"reviewed":["store"],"hidden":true}`,
	} {
		if got, ok := cleanSetup(json.RawMessage(in)); !ok || string(got) != want {
			t.Errorf("%s: %s %v", in, got, ok)
		}
	}
	long, _ := json.Marshal(setup{Reviewed: strings.Split(strings.Repeat("a,", 40), ",")})
	for _, in := range []string{`{"reviewed":"store"}`, `{"reviewed":[""]}`, `{"hidden":"yes"}`, `{"reviewed":["` + strings.Repeat("x", 41) + `"]}`, string(long)} {
		if _, ok := cleanSetup(json.RawMessage(in)); ok {
			t.Errorf("accepted %.60s", in)
		}
	}
}
