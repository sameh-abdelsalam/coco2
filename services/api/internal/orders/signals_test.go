package orders

import "testing"

// Real names and addresses, short ones and Latin ones too, are never called random.
func TestGibberish(t *testing.T) {
	for _, ok := range []string{"منى علي", "عبد الرحمن عبد الله", "مي", "Schwartz", "Mostafa Elsherbiny", "Mr Sphynx", "شارع 9 المعادي، عمارة 12", "الدقي",
		"كفر الشيخ - بيلا - شارع البحر", "5th settlement, 90 street", "Bldg 5, Str 10, Maadi", "ممدوح"} {
		if gibberish(ok) {
			t.Errorf("%q is a real text", ok)
		}
	}
	for _, bad := range []string{"ااااا", "aaa", "شسيبلا", "asdfgh", "123456", "...", "xkcdwqrtp", "منى ههههههه", "qwerty street"} {
		if !gibberish(bad) {
			t.Errorf("%q must look random", bad)
		}
	}
	if gibberish("") {
		t.Error("an empty text is the form's error, not a sign")
	}
}
