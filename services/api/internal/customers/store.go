package customers

import (
	"context"

	"github.com/google/uuid"
)

// Store keeps the store's customers. Phone numbers are always saved normalized.
type Store interface {
	Get(ctx context.Context, tenantID uuid.UUID, id string) (Customer, error)
	List(ctx context.Context, tenantID uuid.UUID) ([]Customer, error)
	Create(ctx context.Context, tenantID uuid.UUID, c Customer) (Customer, error)
	Update(ctx context.Context, tenantID uuid.UUID, id string, c Customer) (Customer, error)
	Delete(ctx context.Context, tenantID uuid.UUID, id string) error
	FindByPhone(ctx context.Context, tenantID uuid.UUID, phone string) (Customer, bool)
	RecordOutcome(ctx context.Context, tenantID uuid.UUID, phone, outcome string) error
}

// MemStore is an in-memory Store used for unit tests.
type MemStore struct {
	items map[uuid.UUID][]Customer
}

func NewMemStore() *MemStore { return &MemStore{items: map[uuid.UUID][]Customer{}} }

func (m *MemStore) List(_ context.Context, tid uuid.UUID) ([]Customer, error) {
	return append([]Customer(nil), m.items[tid]...), nil
}

func (m *MemStore) Create(_ context.Context, tid uuid.UUID, c Customer) (Customer, error) {
	c.Phone = NormalizePhone(c.Phone)
	for _, x := range m.items[tid] {
		if NormalizePhone(x.Phone) == c.Phone {
			return Customer{}, ErrPhoneExists
		}
	}
	if c.ID == "" {
		c.ID = uuid.NewString()
	}
	m.items[tid] = append(m.items[tid], c)
	return c, nil
}

func (m *MemStore) Update(_ context.Context, tid uuid.UUID, id string, c Customer) (Customer, error) {
	c.Phone = NormalizePhone(c.Phone)
	for i, x := range m.items[tid] {
		if x.ID == id {
			c.ID = id
			m.items[tid][i] = c
			return c, nil
		}
	}
	return Customer{}, ErrNotFound
}

func (m *MemStore) Delete(_ context.Context, tid uuid.UUID, id string) error {
	var kept []Customer
	found := false
	for _, x := range m.items[tid] {
		if x.ID == id {
			found = true
			continue
		}
		kept = append(kept, x)
	}
	if !found {
		return ErrNotFound
	}
	m.items[tid] = kept
	return nil
}

func (m *MemStore) FindByPhone(_ context.Context, tid uuid.UUID, phone string) (Customer, bool) {
	p := NormalizePhone(phone)
	for _, x := range m.items[tid] {
		if NormalizePhone(x.Phone) == p {
			return x, true
		}
	}
	return Customer{}, false
}

func (m *MemStore) RecordOutcome(_ context.Context, tid uuid.UUID, phone, outcome string) error {
	p := NormalizePhone(phone)
	for i, x := range m.items[tid] {
		if NormalizePhone(x.Phone) != p {
			continue
		}
		switch outcome {
		case "delivered":
			m.items[tid][i].DeliveredOrders++
		case "refused":
			m.items[tid][i].RefusedOrders++
		case "returned":
			m.items[tid][i].ReturnedOrders++
		}
		return nil
	}
	return nil
}

func (m *MemStore) Get(_ context.Context, tid uuid.UUID, id string) (Customer, error) {
	for _, x := range m.items[tid] {
		if x.ID == id {
			return x, nil
		}
	}
	return Customer{}, ErrNotFound
}
