package storefront

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
)

// A transfer reference without the order's phone is refused before any lookup.
func TestSubmitTransferReferenceNeedsPhone(t *testing.T) {
	s := &Service{}
	if err := s.SubmitTransferReference(context.Background(), uuid.New(), "OR-1001", "", "123456", "01012345678"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}
