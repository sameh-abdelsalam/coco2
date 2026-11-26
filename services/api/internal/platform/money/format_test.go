package money

import "testing"

func TestFormatMatchesDashboard(t *testing.T) {
	cases := map[Piasters]string{
		0:         "0 ج.م",
		39500:     "395 ج.م",
		125000:    "1,250 ج.م",
		35050:     "350.5 ج.م",
		35005:     "350.05 ج.م",
		123456789: "1,234,567.89 ج.م",
		-2000:     "-20 ج.م",
	}
	for p, want := range cases {
		if got := p.Format(); got != want {
			t.Errorf("%d piasters: got %q, want %q", p, got, want)
		}
	}
}
