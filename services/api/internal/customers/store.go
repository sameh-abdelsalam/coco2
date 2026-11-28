package customers

import (
	"context"

	"github.com/google/uuid"
)

// Store keeps the store's customers. Phone numbers are always saved normalized.
type Store interface {
	Get(ctx context.Context, tenantID uuid.UUID, id string) (Customer, error)
	List(ctx context.Context, tenantID uuid.UUID, p ListParams) (Page, error)
	Create(ctx context.Context, tenantID uuid.UUID, c Customer) (Customer, error)
	Update(ctx context.Context, tenantID uuid.UUID, id string, c Customer) (Customer, error)
	Delete(ctx context.Context, tenantID uuid.UUID, id string) error
	FindByPhone(ctx context.Context, tenantID uuid.UUID, phone string) (Customer, bool)
	RecordOutcome(ctx context.Context, tenantID uuid.UUID, phone, outcome string) error
}
