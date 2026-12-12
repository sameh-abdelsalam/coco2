package ads

import "testing"

// Every way an Egyptian customer writes the same mobile hashes to the one international form
// the platforms match on; without the leading zero it used to hash as a different person.
func TestHashPhoneForms(t *testing.T) {
	want := Hash("201012345678")
	for _, in := range []string{"01012345678", "1012345678", "+20 101 234 5678", "00201012345678", "٠١٠١٢٣٤٥٦٧٨", "١٠١٢٣٤٥٦٧٨"} {
		if got := HashPhone(in); got != want {
			t.Errorf("HashPhone(%q) = %s, want %s", in, got, want)
		}
	}
	if HashPhone("") != "" || HashPhone("بدون رقم") != "" {
		t.Error("no digits must hash to empty")
	}
}
