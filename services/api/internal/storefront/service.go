// Package storefront is the stores' door (storefront plan S2): every store, written in any
// language, reads the store, its catalog and its checkout options here, keeps its cart on the
// server, and places orders that go through the same order engine as the dashboard. The store is
// recognized by its key (internal/storekeys); this package never trusts an amount from a store.
package storefront

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/settings"
	"coco/services/api/internal/themes"
)

// ErrNotFound is a product, cart or order the store asked for that does not exist (or is hidden).
var ErrNotFound = errors.New("not found")

// Service reads everything a store needs, scoped to one store per call.
type Service struct {
	pool         *pgxpool.Pool
	catalog      catalog.Store
	settings     *settings.Store
	integrations *integrations.PGStore
	discounts    *discounts.PGStore
	orders       *orders.Store
	loc          *time.Location
	designs      *themes.Designs
	storeHost    string
	// Public catalog and settings kept for browseTTL (cache.go).
	browse  *ttlCache[catalogSnapshot]
	configs *ttlCache[Config]
}

type catalogSnapshot struct {
	products   []catalog.Product
	categories []catalog.Category
}

func NewService(pool *pgxpool.Pool, cat catalog.Store, set *settings.Store, apps *integrations.PGStore, disc *discounts.PGStore, ord *orders.Store) *Service {
	loc := egypt.Cairo
	return &Service{pool: pool, catalog: cat, settings: set, integrations: apps, discounts: disc, orders: ord, loc: loc,
		browse: newVersionedCache[catalogSnapshot](), configs: newVersionedCache[Config]()}
}

func (s *Service) today() string { return time.Now().In(s.loc).Format("2006-01-02") }

// PublicConfig is Config kept for browseTTL, for the pages visitors browse; checkout reads Config.
func (s *Service) PublicConfig(ctx context.Context, tid uuid.UUID) (Config, error) {
	return s.configs.get(tid.String(), func() (Config, error) { return s.Config(context.WithoutCancel(ctx), tid) })
}

// Config returns the store's public details and checkout options, read fresh.
func (s *Service) Config(ctx context.Context, tid uuid.UUID) (Config, error) {
	var slug, name string
	if err := s.pool.QueryRow(ctx, `SELECT slug, name FROM tenants WHERE id = $1`, tid).Scan(&slug, &name); err != nil {
		return Config{}, err
	}
	st, err := s.settings.Get(ctx, tid)
	if err != nil {
		return Config{}, err
	}
	apps, err := s.storeApps(ctx, tid)
	if err != nil {
		return Config{}, err
	}
	return buildConfig(st, slug, name, apps), nil
}

// storeApps are the store's apps; with online payment turned off by the platform (owner
// 2026-12-11), its payment apps other than cash on delivery are left out.
func (s *Service) storeApps(ctx context.Context, tid uuid.UUID) ([]integrations.Integration, error) {
	apps, err := s.integrations.List(ctx, tid, "")
	if err != nil || !db.ServiceOff(ctx, s.pool, tid, db.ServicePayments) {
		return apps, err
	}
	out := apps[:0:0]
	for _, a := range apps {
		if a.Kind != "payment" || a.ID == CODMethod {
			out = append(out, a)
		}
	}
	return out, nil
}

// Categories returns the published categories.
func (s *Service) Categories(ctx context.Context, tid uuid.UUID) ([]Category, error) {
	_, all, err := s.catalogData(ctx, tid)
	if err != nil {
		return nil, err
	}
	return publicCategories(all), nil
}

// catalogData is the store's catalog for browsing, kept for browseTTL (shared, never changed by callers).
func (s *Service) catalogData(ctx context.Context, tid uuid.UUID) ([]catalog.Product, []catalog.Category, error) {
	snap, err := s.browse.get(tid.String(), func() (catalogSnapshot, error) {
		// Shared by every visitor waiting on this load, so one cancelled request never fails the others.
		p, c, err := s.catalogFresh(context.WithoutCancel(ctx), tid)
		return catalogSnapshot{p, c}, err
	})
	return snap.products, snap.categories, err
}

// catalogFresh reads the catalog from the database: cart pricing and checkout use it.
func (s *Service) catalogFresh(ctx context.Context, tid uuid.UUID) ([]catalog.Product, []catalog.Category, error) {
	products, err := s.catalog.ListProducts(ctx, tid)
	if err != nil {
		return nil, nil, err
	}
	categories, err := s.catalog.ListCategories(ctx, tid)
	return products, categories, err
}

// cartCatalog reads, fresh, only the products a cart holds (load test 2026-12-03: reading the whole
// catalog for every cart call took seconds on a store of 20,000 products). A line that names a
// product by its number, not its id, falls back to the whole catalog.
func (s *Service) cartCatalog(ctx context.Context, tid uuid.UUID, items []CartItem) ([]catalog.Product, []catalog.Category, error) {
	seen := map[string]bool{}
	for _, it := range items {
		if _, err := uuid.Parse(it.ProductID); err != nil {
			return s.catalogFresh(ctx, tid)
		}
		seen[it.ProductID] = true
	}
	categories, err := s.catalog.ListCategories(ctx, tid)
	if err != nil {
		return nil, nil, err
	}
	products := make([]catalog.Product, 0, len(seen))
	for id := range seen {
		p, err := s.catalog.GetProduct(ctx, tid, id)
		if errors.Is(err, catalog.ErrNotFound) {
			continue // resolve reports it as no longer available
		}
		if err != nil {
			return nil, nil, err
		}
		products = append(products, p)
	}
	return products, categories, nil
}

// Products returns one page of published products.
func (s *Service) Products(ctx context.Context, tid uuid.UUID, q ProductQuery) (ProductPage, error) {
	products, categories, err := s.catalogData(ctx, tid)
	if err != nil {
		return ProductPage{}, err
	}
	return listProducts(products, categories, q), nil
}

// Product returns a published product by id or number.
func (s *Service) Product(ctx context.Context, tid uuid.UUID, ref string) (Product, error) {
	products, categories, err := s.catalogData(ctx, tid)
	if err != nil {
		return Product{}, err
	}
	p, ok := findProduct(products, categories, strings.TrimSpace(ref))
	if !ok {
		return Product{}, ErrNotFound
	}
	return publicProduct(p), nil
}
