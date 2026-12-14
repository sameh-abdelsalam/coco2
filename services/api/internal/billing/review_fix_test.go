package billing

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestLikePatternEscapesWildcards(t *testing.T) {
	if got, want := likePattern(`50%_x\y`), `%50\%\_x\\y%`; got != want {
		t.Fatalf("likePattern = %q, want %q", got, want)
	}
}

func TestStoreRejectsImpossibleValuesBeforeDB(t *testing.T) {
	s := &Store{}
	if err := s.SetPrices(context.Background(), map[string]int{"3m": 0, "6m": 1, "9m": 1}); err == nil {
		t.Fatal("zero price accepted")
	}
	if _, err := s.GiveTrial(context.Background(), uuid.New(), 0); err == nil {
		t.Fatal("zero trial accepted")
	}
	if _, err := s.GiveTrial(context.Background(), uuid.New(), 91*24*time.Hour); err == nil {
		t.Fatal("over-long trial accepted")
	}
	if err := s.SetStoreStatus(context.Background(), uuid.New(), "blocked"); err == nil {
		t.Fatal("blocked accepted through SetStoreStatus")
	}
}
