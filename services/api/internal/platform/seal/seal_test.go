package seal

import "testing"

func TestRoundTripAndBind(t *testing.T) {
	s, err := New("secret", "coco/test/v1")
	if err != nil {
		t.Fatal(err)
	}
	enc, err := s.Seal([]byte("a"), []byte("hello"))
	if err != nil {
		t.Fatal(err)
	}
	if got, err := s.Open([]byte("a"), enc); err != nil || string(got) != "hello" {
		t.Fatalf("open: %q %v", got, err)
	}
	if _, err := s.Open([]byte("b"), enc); err == nil {
		t.Fatal("opened under another bind")
	}
	other, _ := New("secret", "coco/other/v1")
	if _, err := other.Open([]byte("a"), enc); err == nil {
		t.Fatal("opened with another purpose")
	}
	if _, err := New(" ", "x"); err == nil {
		t.Fatal("empty secret accepted")
	}
}
