package catalog

import (
	"context"
	"errors"

	"github.com/google/uuid"
)

var ErrNotFound = errors.New("غير موجود.")

type Store interface {
	ListCategories(ctx context.Context, tenantID uuid.UUID) ([]Category, error)
	CreateCategory(ctx context.Context, tenantID uuid.UUID, c Category) (Category, error)
	UpdateCategory(ctx context.Context, tenantID uuid.UUID, id string, patch Category) (Category, error)
	DeleteCategories(ctx context.Context, tenantID uuid.UUID, ids []string) error

	ListProducts(ctx context.Context, tenantID uuid.UUID) ([]Product, error)
	GetProduct(ctx context.Context, tenantID uuid.UUID, id string) (Product, error)
	CreateProduct(ctx context.Context, tenantID uuid.UUID, p Product) (Product, error)
	UpdateProduct(ctx context.Context, tenantID uuid.UUID, id string, p Product) (Product, error)
	DeleteProduct(ctx context.Context, tenantID uuid.UUID, id string) error
}

// MemStore is an in-memory Store used for unit tests.
type MemStore struct {
	categories map[uuid.UUID][]Category
	products   map[uuid.UUID][]Product
}

func NewMemStore() *MemStore {
	return &MemStore{
		categories: map[uuid.UUID][]Category{},
		products:   map[uuid.UUID][]Product{},
	}
}

func (m *MemStore) ListCategories(_ context.Context, tid uuid.UUID) ([]Category, error) {
	return append([]Category(nil), m.categories[tid]...), nil
}

func (m *MemStore) CreateCategory(_ context.Context, tid uuid.UUID, c Category) (Category, error) {
	if c.ID == "" {
		c.ID = uuid.NewString()
	}
	if c.Status == "" {
		c.Status = "published"
	}
	m.categories[tid] = append(m.categories[tid], c)
	return c, nil
}

func (m *MemStore) UpdateCategory(_ context.Context, tid uuid.UUID, id string, patch Category) (Category, error) {
	list := m.categories[tid]
	for i, c := range list {
		if c.ID != id {
			continue
		}
		oldName := c.Name
		if patch.Name != "" {
			c.Name = patch.Name
		}
		if patch.Slug != "" {
			c.Slug = patch.Slug
		}
		if patch.Status != "" {
			c.Status = patch.Status
		}
		c.Description = patch.Description
		c.Image = patch.Image
		list[i] = c
		if oldName != c.Name {
			for pi, p := range m.products[tid] {
				if p.Category == oldName {
					m.products[tid][pi].Category = c.Name
				}
			}
		}
		return c, nil
	}
	return Category{}, ErrNotFound
}

func (m *MemStore) DeleteCategories(_ context.Context, tid uuid.UUID, ids []string) error {
	idSet := map[string]bool{}
	for _, id := range ids {
		idSet[id] = true
	}
	removedNames := map[string]bool{}
	var kept []Category
	for _, c := range m.categories[tid] {
		if idSet[c.ID] {
			removedNames[c.Name] = true
			continue
		}
		kept = append(kept, c)
	}
	m.categories[tid] = kept
	for pi, p := range m.products[tid] {
		if removedNames[p.Category] {
			m.products[tid][pi].Category = Uncategorized
		}
	}
	return nil
}

func (m *MemStore) ListProducts(_ context.Context, tid uuid.UUID) ([]Product, error) {
	return append([]Product(nil), m.products[tid]...), nil
}

func (m *MemStore) GetProduct(_ context.Context, tid uuid.UUID, id string) (Product, error) {
	for _, p := range m.products[tid] {
		if p.ID == id {
			return p, nil
		}
	}
	return Product{}, ErrNotFound
}

func (m *MemStore) CreateProduct(_ context.Context, tid uuid.UUID, p Product) (Product, error) {
	if p.ID == "" {
		p.ID = uuid.NewString()
	}
	if p.Category == "" {
		p.Category = Uncategorized
	}
	if p.Status == "" {
		p.Status = "published"
	}
	m.products[tid] = append(m.products[tid], p)
	return p, nil
}

func (m *MemStore) UpdateProduct(_ context.Context, tid uuid.UUID, id string, p Product) (Product, error) {
	for i, cur := range m.products[tid] {
		if cur.ID == id {
			p.ID = id
			m.products[tid][i] = p
			return p, nil
		}
	}
	return Product{}, ErrNotFound
}

func (m *MemStore) DeleteProduct(_ context.Context, tid uuid.UUID, id string) error {
	var kept []Product
	found := false
	for _, p := range m.products[tid] {
		if p.ID == id {
			found = true
			continue
		}
		kept = append(kept, p)
	}
	if !found {
		return ErrNotFound
	}
	m.products[tid] = kept
	return nil
}
