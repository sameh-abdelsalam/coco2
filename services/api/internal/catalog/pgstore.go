package catalog

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
)

// ErrDuplicate is returned when a category name/slug, product code or SKU is already used in the store.
var ErrDuplicate = errors.New("الاسم أو الكود مستخدم بالفعل في المتجر.")

// PGStore keeps categories, products and variants in PostgreSQL, always inside the tenant's transaction.
type PGStore struct {
	pool *pgxpool.Pool
}

// NewPGStore returns the PostgreSQL catalog store.
func NewPGStore(pool *pgxpool.Pool) *PGStore { return &PGStore{pool: pool} }

func (s *PGStore) ListCategories(ctx context.Context, tid uuid.UUID) ([]Category, error) {
	out := []Category{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx,
			`SELECT id, name, slug, description, image, status, number FROM categories
			 WHERE tenant_id = $1 ORDER BY created_at`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var c Category
			if err := rows.Scan(&c.ID, &c.Name, &c.Slug, &c.Description, &c.Image, &c.Status, &c.Number); err != nil {
				return err
			}
			out = append(out, c)
		}
		return rows.Err()
	})
	return out, err
}

func (s *PGStore) CreateCategory(ctx context.Context, tid uuid.UUID, c Category) (Category, error) {
	if c.Status == "" {
		c.Status = "published"
	}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		// The number the trigger assigns (migration 0021) comes back with the record, like
		// products re-reading their row: the dashboard's saved copy shows it without a reload.
		return tx.QueryRow(ctx,
			`INSERT INTO categories (tenant_id, name, slug, description, image, status)
			 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, number`,
			tid, c.Name, c.Slug, c.Description, c.Image, c.Status).Scan(&c.ID, &c.Number)
	})
	return c, mapErr(err)
}

// UpdateCategory renames the category on its products in the same transaction, as the dashboard does.
func (s *PGStore) UpdateCategory(ctx context.Context, tid uuid.UUID, id string, patch Category) (Category, error) {
	var c Category
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var oldName string
		if err := tx.QueryRow(ctx,
			`SELECT name FROM categories WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
			tid, id).Scan(&oldName); err != nil {
			return err
		}
		err := tx.QueryRow(ctx,
			`UPDATE categories SET
			   name = COALESCE(NULLIF($3, ''), name),
			   slug = COALESCE(NULLIF($4, ''), slug),
			   status = COALESCE(NULLIF($5, ''), status),
			   description = $6, image = $7
			 WHERE tenant_id = $1 AND id = $2
			 RETURNING id, name, slug, description, image, status, number`,
			tid, id, patch.Name, patch.Slug, patch.Status, patch.Description, patch.Image,
		).Scan(&c.ID, &c.Name, &c.Slug, &c.Description, &c.Image, &c.Status, &c.Number)
		if err != nil {
			return err
		}
		if c.Name != oldName {
			_, err = tx.Exec(ctx,
				`UPDATE products SET category_name = $3, updated_at = NOW()
				 WHERE tenant_id = $1 AND category_name = $2`, tid, oldName, c.Name)
		}
		return err
	})
	return c, mapErr(err)
}

// DeleteCategories moves the products of every removed category to Uncategorized.
func (s *PGStore) DeleteCategories(ctx context.Context, tid uuid.UUID, ids []string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx,
			`WITH removed AS (
			   DELETE FROM categories WHERE tenant_id = $1 AND id = ANY(coco_uuids($2)) RETURNING name
			 )
			 UPDATE products SET category_name = $3, updated_at = NOW()
			 WHERE tenant_id = $1 AND category_name IN (SELECT name FROM removed)`,
			tid, ids, Uncategorized)
		return err
	})
}

const productColumns = `id, name, code, category_name, image, images, description, status, has_variants, store_page, shipping_dims, number`

func (s *PGStore) ListProducts(ctx context.Context, tid uuid.UUID) ([]Product, error) {
	out := []Product{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx,
			`SELECT `+productColumns+` FROM products WHERE tenant_id = $1 ORDER BY created_at DESC`, tid)
		if err != nil {
			return err
		}
		byID := map[string]int{}
		for rows.Next() {
			p, err := scanProduct(rows)
			if err != nil {
				rows.Close()
				return err
			}
			byID[p.ID] = len(out)
			out = append(out, p)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		variants, err := loadVariants(ctx, tx, tid, "")
		if err != nil {
			return err
		}
		for pid, list := range variants {
			if i, ok := byID[pid]; ok {
				out[i].Variants = list
			}
		}
		return nil
	})
	return out, err
}

func (s *PGStore) GetProduct(ctx context.Context, tid uuid.UUID, id string) (Product, error) {
	var p Product
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		p, err = getProduct(ctx, tx, tid, id)
		return err
	})
	return p, mapErr(err)
}

func (s *PGStore) CreateProduct(ctx context.Context, tid uuid.UUID, p Product) (Product, error) {
	normalizeProduct(&p)
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		images, storePage, shipping := productJSON(p)
		if err := tx.QueryRow(ctx,
			`INSERT INTO products (tenant_id, name, code, category_name, image, images, description, status, has_variants, store_page, shipping_dims)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
			tid, p.Name, p.Code, p.Category, p.Image, images, p.Description, p.Status, *p.HasVariants, storePage, shipping,
		).Scan(&p.ID); err != nil {
			return err
		}
		if err := insertVariants(ctx, tx, tid, p.ID, p.Variants); err != nil {
			return err
		}
		if err := logEdit(ctx, tx, tid, p.ID, map[string]int{}, ReasonInitial, actorName(ctx)); err != nil {
			return err
		}
		var err error
		p, err = getProduct(ctx, tx, tid, p.ID)
		return err
	})
	return p, mapErr(err)
}

// UpdateProduct replaces the product and its variant list; variant ids the dashboard sends back are kept.
func (s *PGStore) UpdateProduct(ctx context.Context, tid uuid.UUID, id string, p Product) (Product, error) {
	normalizeProduct(&p)
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		images, storePage, shipping := productJSON(p)
		tag, err := tx.Exec(ctx,
			`UPDATE products SET name = $3, code = $4, category_name = $5, image = $6, images = $7,
			   description = $8, status = $9, has_variants = $10, store_page = $11, shipping_dims = $12, updated_at = NOW()
			 WHERE tenant_id = $1 AND id = $2`,
			tid, id, p.Name, p.Code, p.Category, p.Image, images, p.Description, p.Status, *p.HasVariants, storePage, shipping)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		before, err := variantStocks(ctx, tx, tid, id)
		if err != nil {
			return err
		}
		if err := keepVariantIDs(ctx, tx, tid, id, p.Variants); err != nil {
			return err
		}
		for i, v := range p.Variants {
			if now, ok := before[v.ID]; ok && v.KeepStock {
				p.Variants[i].Stock = now
			}
			p.Variants[i].KeepStock = false // for this save only: the answer must not carry it into the next one
		}
		if _, err := tx.Exec(ctx, `DELETE FROM product_variants WHERE tenant_id = $1 AND product_id = $2`, tid, id); err != nil {
			return err
		}
		if err := insertVariants(ctx, tx, tid, id, p.Variants); err != nil {
			return err
		}
		if err := logEdit(ctx, tx, tid, id, before, ReasonEdit, actorName(ctx)); err != nil {
			return err
		}
		p, err = getProduct(ctx, tx, tid, id)
		return err
	})
	return p, mapErr(err)
}

func (s *PGStore) DeleteProduct(ctx context.Context, tid uuid.UUID, id string) error {
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `DELETE FROM products WHERE tenant_id = $1 AND id = $2`, tid, id)
		if err == nil && tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return err
	})
	return mapErr(err)
}

func normalizeProduct(p *Product) {
	if p.Category == "" {
		p.Category = Uncategorized
	}
	if p.Status == "" {
		p.Status = "published"
	}
	if p.HasVariants == nil {
		has := len(p.Variants) > 1
		p.HasVariants = &has
	}
}

func productJSON(p Product) (images, storePage, shipping []byte) {
	if p.Images == nil {
		p.Images = []string{}
	}
	images, _ = json.Marshal(p.Images)
	if p.StorePage != nil {
		storePage, _ = json.Marshal(p.StorePage)
	}
	if p.Shipping != nil {
		shipping, _ = json.Marshal(p.Shipping)
	}
	return images, storePage, shipping
}

func scanProduct(row pgx.Row) (Product, error) {
	var p Product
	var images, storePage, shipping []byte
	var hasVariants bool
	if err := row.Scan(&p.ID, &p.Name, &p.Code, &p.Category, &p.Image, &images, &p.Description,
		&p.Status, &hasVariants, &storePage, &shipping, &p.Number); err != nil {
		return Product{}, err
	}
	p.HasVariants = &hasVariants
	_ = json.Unmarshal(images, &p.Images)
	if len(storePage) > 0 {
		p.StorePage = &ProductStorePage{}
		_ = json.Unmarshal(storePage, p.StorePage)
	}
	if len(shipping) > 0 {
		p.Shipping = &ProductShipping{}
		_ = json.Unmarshal(shipping, p.Shipping)
	}
	p.Variants = []ProductVariant{}
	return p, nil
}

func getProduct(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string) (Product, error) {
	p, err := scanProduct(tx.QueryRow(ctx,
		`SELECT `+productColumns+` FROM products WHERE tenant_id = $1 AND id = $2`, tid, id))
	if err != nil {
		return Product{}, err
	}
	variants, err := loadVariants(ctx, tx, tid, id)
	if err != nil {
		return Product{}, err
	}
	if list, ok := variants[id]; ok {
		p.Variants = list
	}
	return p, nil
}

// loadVariants returns variants grouped by product id; an empty productID loads the whole store.
func loadVariants(ctx context.Context, tx pgx.Tx, tid uuid.UUID, productID string) (map[string][]ProductVariant, error) {
	// Two queries, not one with "$2 = '' OR ...": a reused plan of that one read every variant of the
	// store to find one product's (load test 2026-12-03).
	const cols = `SELECT product_id, id, name, sku, price_piasters, compare_at_price_piasters, cost_price_piasters, stock, image
		 FROM product_variants WHERE tenant_id = $1`
	var rows pgx.Rows
	var err error
	if productID == "" {
		rows, err = tx.Query(ctx, cols+` ORDER BY position, id`, tid)
	} else {
		rows, err = tx.Query(ctx, cols+` AND product_id = coco_uuid($2) ORDER BY position, id`, tid, productID)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string][]ProductVariant{}
	for rows.Next() {
		var pid string
		var v ProductVariant
		var compareAt, cost *int64
		if err := rows.Scan(&pid, &v.ID, &v.Name, &v.SKU, &v.Price, &compareAt, &cost, &v.Stock, &v.Image); err != nil {
			return nil, err
		}
		v.CompareAtPrice = optionalMoney(compareAt)
		v.CostPrice = optionalMoney(cost)
		out[pid] = append(out[pid], v)
	}
	return out, rows.Err()
}

// keepVariantIDs gives a saved variant without a known id (a product without choices sends its one
// variant with a made-up id) the id it already has: the same name, or the only one on both sides.
// Without it every save made a new variant, and the stock log showed its whole stock as an edit
// (third live review, H-7: a draft toggle logged +10).
func keepVariantIDs(ctx context.Context, tx pgx.Tx, tid uuid.UUID, productID string, variants []ProductVariant) error {
	rows, err := tx.Query(ctx, `SELECT id::text, name FROM product_variants WHERE tenant_id = $1 AND product_id = coco_uuid($2) ORDER BY position`, tid, productID)
	if err != nil {
		return err
	}
	type old struct{ id, name string }
	var olds []old
	known := map[string]bool{}
	for rows.Next() {
		var o old
		if err := rows.Scan(&o.id, &o.name); err != nil {
			rows.Close()
			return err
		}
		olds = append(olds, o)
		known[o.id] = true
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	used := map[string]bool{}
	for i := range variants {
		if known[variants[i].ID] {
			used[variants[i].ID] = true
		}
	}
	for i := range variants {
		v := &variants[i]
		if known[v.ID] {
			continue
		}
		for _, o := range olds {
			if !used[o.id] && (o.name == v.Name || (len(olds) == 1 && len(variants) == 1)) {
				v.ID, used[o.id] = o.id, true
				break
			}
		}
	}
	return nil
}

func insertVariants(ctx context.Context, tx pgx.Tx, tid uuid.UUID, productID string, variants []ProductVariant) error {
	for i, v := range variants {
		id, err := uuid.Parse(v.ID)
		if err != nil {
			id = uuid.New()
		}
		if _, err := tx.Exec(ctx,
			`INSERT INTO product_variants (id, tenant_id, product_id, name, sku, price_piasters,
			   compare_at_price_piasters, cost_price_piasters, stock, image, position)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
			id, tid, productID, v.Name, v.SKU, int64(v.Price),
			optionalInt(v.CompareAtPrice), optionalInt(v.CostPrice), v.Stock, v.Image, i); err != nil {
			return err
		}
	}
	return nil
}

func optionalMoney(v *int64) *money.Piasters {
	if v == nil {
		return nil
	}
	p := money.Piasters(*v)
	return &p
}

func optionalInt(p *money.Piasters) *int64 {
	if p == nil {
		return nil
	}
	v := int64(*p)
	return &v
}

func mapErr(err error) error {
	var pgErr *pgconn.PgError
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return ErrNotFound
	case errors.As(err, &pgErr) && pgErr.Code == "23505":
		return ErrDuplicate
	case errors.As(err, &pgErr) && pgErr.Code == "22P02":
		// A malformed id can never match a row.
		return ErrNotFound
	}
	return err
}
