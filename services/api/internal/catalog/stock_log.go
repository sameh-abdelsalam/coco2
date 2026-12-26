package catalog

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/webhooks"
)

// defaultVariant is the name the product form gives a product without variants: never shown.
const defaultVariant = "أساسي"

// The stock movement log and the low-stock alert (owner, 2026-11-29). Every change of a
// variant's stock is written to stock_movements with its reason; when the stock reaches the
// store's limit (orderFlow.lowStockAt, 3 when not set, 0 turns the alert off) or runs out, the
// bell gets a notification.

// Reasons of a stock movement (the CHECK of migration 0035).
const (
	ReasonOrder   = "order"
	ReasonRelease = "release"
	ReasonReturn  = "return"
	ReasonEdit    = "edit"
	ReasonInitial = "initial"
)

// StockRef says why the stock moved and for which record (an order number), and who moved it.
type StockRef struct {
	Reason    string
	Reference string
	By        string
}

// LowStockAt is the store's low-stock limit. A missing row or a missing value is the default 3;
// a failed read is a real error and never silently becomes the default.
func LowStockAt(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (int, error) {
	var v *float64
	err := tx.QueryRow(ctx, `SELECT (order_flow->>'lowStockAt')::numeric FROM store_settings WHERE tenant_id = $1`, tid).Scan(&v)
	if errors.Is(err, pgx.ErrNoRows) {
		return 3, nil
	}
	if err != nil {
		return 0, err
	}
	if v == nil {
		return 3, nil
	}
	return int(*v), nil
}

// standing is what a store page says of a stock: sold out, the last pieces, or in stock.
func standing(stock int) int {
	switch {
	case stock <= 0:
		return 0
	case stock <= LowStockLimit:
		return 1
	}
	return 2
}

// tellPages makes the store pages read the products again, once for a whole change: orders do not do
// it by themselves (events.CatalogVersion).
func tellPages(ctx context.Context, tx pgx.Tx, tid uuid.UUID, changed bool) error {
	if !changed {
		return nil
	}
	return events.Notify(ctx, tx, tid, "products.changed", nil)
}

// logMovement records one change and warns once when the stock crosses the limit or runs out.
func logMovement(ctx context.Context, tx pgx.Tx, tid uuid.UUID, variantID string, change, before int, ref StockRef) error {
	if change == 0 {
		return nil
	}
	var productID uuid.UUID
	var product, variant string
	var after int
	if err := tx.QueryRow(ctx, `SELECT p.id, p.name, v.name, v.stock FROM product_variants v JOIN products p ON p.id = v.product_id
		WHERE v.tenant_id = $1 AND v.id = coco_uuid($2)`, tid, variantID).Scan(&productID, &product, &variant, &after); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO stock_movements (tenant_id, product_id, variant_id, product_name, variant_name, change, stock_after, reason, reference, created_by)
		VALUES ($1, $2, $3::uuid, $4, $5, $6, $7, $8, $9, $10)`, tid, productID, variantID, product, variant, change, after, ref.Reason, ref.Reference, ref.By); err != nil {
		return err
	}
	if err := webhooks.EnqueueInTx(ctx, tx, tid, webhooks.StockChanged, map[string]any{
		"productId": productID.String(), "productName": product, "variantId": variantID, "variantName": variant,
		"change": change, "stock": after, "reason": ref.Reason, "reference": ref.Reference,
	}); err != nil {
		return err
	}
	return warnLowStock(ctx, tx, tid, productID, product, variant, before, after)
}

func warnLowStock(ctx context.Context, tx pgx.Tx, tid, productID uuid.UUID, product, variant string, before, after int) error {
	limit, err := LowStockAt(ctx, tx, tid)
	if err != nil {
		return err
	}
	label := product
	if variant != "" && variant != defaultVariant {
		label += " (" + variant + ")"
	}
	link := "/products/" + productID.String() + "/edit"
	switch {
	case after <= 0 && before > 0:
		return notify.AddInTx(ctx, tx, tid, notify.KindOutOfStock, "نفد المخزون: "+label, "لا توجد قطع متاحة، ولن يظهر للعملاء كمتاح حتى تضيف مخزونًا.", link, "")
	case limit > 0 && after > 0 && after <= limit && before > limit:
		return notify.AddInTx(ctx, tx, tid, notify.KindLowStock, "مخزون منخفض: "+label, fmt.Sprintf("المتبقي في المخزون %d، وحد التنبيه %d.", after, limit), link, "")
	}
	return nil
}

// variantStocks reads a product's variants (id to stock) for the stock log around an edit. The
// rows are locked (FOR UPDATE): a stock move that commits while the edit runs must not be
// overwritten in the log as "no change" — the snapshot waits for it and records the truth.
func variantStocks(ctx context.Context, tx pgx.Tx, tid uuid.UUID, productID string) (map[string]int, error) {
	rows, err := tx.Query(ctx, `SELECT id::text, stock FROM product_variants WHERE tenant_id = $1 AND product_id = coco_uuid($2) ORDER BY id FOR UPDATE`, tid, productID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int{}
	for rows.Next() {
		var id string
		var stock int
		if err := rows.Scan(&id, &stock); err != nil {
			return nil, err
		}
		out[id] = stock
	}
	return out, rows.Err()
}

// logEdit records the stock the merchant changed on a product page (a new variant counts from 0).
func logEdit(ctx context.Context, tx pgx.Tx, tid uuid.UUID, productID string, before map[string]int, reason, by string) error {
	after, err := variantStocks(ctx, tx, tid, productID)
	if err != nil {
		return err
	}
	changed := false
	for id, stock := range after {
		changed = changed || standing(before[id]) != standing(stock)
		if err := logMovement(ctx, tx, tid, id, stock-before[id], before[id], StockRef{Reason: reason, By: by}); err != nil {
			return err
		}
	}
	return tellPages(ctx, tx, tid, changed)
}

type actorKey struct{}

// WithActor names who changes the catalog (the signed-in member), for the stock log.
func WithActor(ctx context.Context, name string) context.Context {
	return context.WithValue(ctx, actorKey{}, name)
}

func actorName(ctx context.Context) string {
	s, _ := ctx.Value(actorKey{}).(string)
	return s
}

// actorOf is the signed-in member's name.
func actorOf(r *http.Request) string {
	c, _ := auth.ClaimsFromContext(r.Context())
	return c.Name
}

// Movement is one row of the stock log.
type Movement struct {
	ID          int64     `json:"id"`
	ProductID   string    `json:"productId"`
	ProductName string    `json:"productName"`
	VariantName string    `json:"variantName,omitempty"`
	Change      int       `json:"change"`
	StockAfter  int       `json:"stockAfter"`
	Reason      string    `json:"reason"`
	Reference   string    `json:"reference,omitempty"`
	By          string    `json:"by,omitempty"`
	At          time.Time `json:"at"`
}

// Movements is the newest stock changes, of one product or of the whole store.
func (s *PGStore) Movements(ctx context.Context, tid uuid.UUID, productID string, limit int) ([]Movement, error) {
	out := []Movement{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		q := `SELECT id, COALESCE(product_id::text, ''), product_name, variant_name, change, stock_after, reason, reference, created_by, created_at
			FROM stock_movements WHERE tenant_id = $1`
		args := []any{tid}
		if productID != "" {
			q += ` AND product_id = coco_uuid($2)`
			args = append(args, productID)
		}
		q += fmt.Sprintf(` ORDER BY created_at DESC, id DESC LIMIT %d`, limit)
		rows, err := tx.Query(ctx, q, args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var m Movement
			if err := rows.Scan(&m.ID, &m.ProductID, &m.ProductName, &m.VariantName, &m.Change, &m.StockAfter, &m.Reason, &m.Reference, &m.By, &m.At); err != nil {
				return err
			}
			out = append(out, m)
		}
		return rows.Err()
	})
	return out, err
}

// MovementsRoute serves GET /admin/stock/movements?product=<id> (catalog.view).
func MovementsRoute(r chi.Router, s *PGStore) {
	r.Get("/stock/movements", func(w http.ResponseWriter, r *http.Request) {
		list, err := s.Movements(r.Context(), auth.TenantID(r), r.URL.Query().Get("product"), 200)
		if err != nil {
			httpx.Internal(w)
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
	})
}
