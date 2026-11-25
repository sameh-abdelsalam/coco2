package discounts

import (
	"context"
	"strings"

	"github.com/google/uuid"
)

// Store keeps the store's discount codes. Codes are saved upper-case and are unique per store.
type Store interface {
	List(ctx context.Context, tenantID uuid.UUID) ([]Discount, error)
	Create(ctx context.Context, tenantID uuid.UUID, d Discount) (Discount, error)
	Update(ctx context.Context, tenantID uuid.UUID, id string, d Discount) (Discount, error)
	Toggle(ctx context.Context, tenantID uuid.UUID, id string) (Discount, error)
	Delete(ctx context.Context, tenantID uuid.UUID, id string) error
	FindByCode(ctx context.Context, tenantID uuid.UUID, code string) (Discount, bool)
	IncrementUse(ctx context.Context, tenantID uuid.UUID, code string) error
}

// NormalizeCode is how a code is compared and saved.
func NormalizeCode(code string) string { return strings.ToUpper(strings.TrimSpace(code)) }

// MemStore is an in-memory Store used for unit tests.
type MemStore struct {
	items map[uuid.UUID][]Discount
}

func NewMemStore() *MemStore { return &MemStore{items: map[uuid.UUID][]Discount{}} }

func (m *MemStore) List(_ context.Context, tid uuid.UUID) ([]Discount, error) {
	return append([]Discount(nil), m.items[tid]...), nil
}

func (m *MemStore) Create(_ context.Context, tid uuid.UUID, d Discount) (Discount, error) {
	d.Code = NormalizeCode(d.Code)
	for _, x := range m.items[tid] {
		if x.Code == d.Code {
			return Discount{}, ErrCodeExists
		}
	}
	if d.ID == "" {
		d.ID = uuid.NewString()
	}
	m.items[tid] = append(m.items[tid], d)
	return d, nil
}

func (m *MemStore) find(tid uuid.UUID, id string) int {
	for i, x := range m.items[tid] {
		if x.ID == id {
			return i
		}
	}
	return -1
}

func (m *MemStore) Update(_ context.Context, tid uuid.UUID, id string, d Discount) (Discount, error) {
	i := m.find(tid, id)
	if i < 0 {
		return Discount{}, ErrNotFound
	}
	d.ID, d.Used, d.Code = id, m.items[tid][i].Used, NormalizeCode(d.Code)
	m.items[tid][i] = d
	return d, nil
}

func (m *MemStore) Toggle(_ context.Context, tid uuid.UUID, id string) (Discount, error) {
	i := m.find(tid, id)
	if i < 0 {
		return Discount{}, ErrNotFound
	}
	m.items[tid][i].Active = !m.items[tid][i].Active
	return m.items[tid][i], nil
}

func (m *MemStore) Delete(_ context.Context, tid uuid.UUID, id string) error {
	i := m.find(tid, id)
	if i < 0 {
		return ErrNotFound
	}
	m.items[tid] = append(m.items[tid][:i], m.items[tid][i+1:]...)
	return nil
}

func (m *MemStore) FindByCode(_ context.Context, tid uuid.UUID, code string) (Discount, bool) {
	c := NormalizeCode(code)
	for _, x := range m.items[tid] {
		if x.Code == c {
			return x, true
		}
	}
	return Discount{}, false
}

func (m *MemStore) IncrementUse(_ context.Context, tid uuid.UUID, code string) error {
	c := NormalizeCode(code)
	for i, x := range m.items[tid] {
		if x.Code == c {
			m.items[tid][i].Used++
		}
	}
	return nil
}
