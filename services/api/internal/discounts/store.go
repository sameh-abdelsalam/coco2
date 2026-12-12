package discounts

import (
	"context"
	"strings"

	"github.com/google/uuid"
)

// Store keeps the store's discount codes. Codes are saved upper-case and are unique per store.
type Store interface {
	List(ctx context.Context, tenantID uuid.UUID) ([]Discount, error)
	// Get reads one code's row (the update handler needs its usage count before writing).
	Get(ctx context.Context, tenantID uuid.UUID, id string) (Discount, error)
	Create(ctx context.Context, tenantID uuid.UUID, d Discount) (Discount, error)
	Update(ctx context.Context, tenantID uuid.UUID, id string, d Discount) (Discount, error)
	Toggle(ctx context.Context, tenantID uuid.UUID, id string) (Discount, error)
	Delete(ctx context.Context, tenantID uuid.UUID, id string) error
	// FindByCode is false only when the store has no such code; a failed read returns the error
	// and must never be read as a missing code.
	FindByCode(ctx context.Context, tenantID uuid.UUID, code string) (Discount, bool, error)
}

// NormalizeCode is how a code is compared and saved. Arabic-Indic digits a customer types
// (SAVE١٠) become Latin ones, so they find the code the merchant saved (SAVE10).
func NormalizeCode(code string) string {
	return strings.ToUpper(strings.TrimSpace(strings.Map(func(r rune) rune {
		if r >= '٠' && r <= '٩' {
			return '0' + (r - '٠')
		}
		return r
	}, code)))
}
