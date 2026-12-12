package newsletter

import "testing"

// The sign-up keeps a clean email and an Egyptian mobile only, and names the wrong field.
func TestInputValidate(t *testing.T) {
	in := Input{Email: "  Mona@Example.COM ", Phone: "٠١٠١٢٣٤٥٦٧٨", Source: "/"}
	if f := in.Validate(); len(f) != 0 || in.Email != "mona@example.com" || in.Phone != "01012345678" {
		t.Fatalf("good input: %v %+v", f, in)
	}
	for _, bad := range []Input{{Email: "mona"}, {Email: "a@b"}, {Email: "<x>@y.com"}, {Email: "a@b.com", Phone: "12345"}} {
		if f := bad.Validate(); len(f) == 0 {
			t.Errorf("accepted %+v", bad)
		}
	}
}

// A phone of spaces is no phone, and +20 is the same number as the local form.
func TestValidatePhoneForms(t *testing.T) {
	in := Input{Email: "a@b.com", Phone: "   "}
	if f := in.Validate(); len(f) > 0 || in.Phone != "" {
		t.Fatalf("spaces phone: %v %q", f, in.Phone)
	}
	in = Input{Email: "a@b.com", Phone: "+201012345678"}
	if f := in.Validate(); len(f) > 0 || in.Phone != "01012345678" {
		t.Fatalf("+20 phone: %v %q", f, in.Phone)
	}
}
