package catalog

import (
	"context"
	"errors"
	"fmt"
	"sort"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/platform/money"
)

// Stock changes inside the caller's tenant transaction. The match: the variant by id, else the
// product by name and the variant by name; a product with one variant matches that one whatever
// the line calls it. A named variant that no longer exists never falls back to another variant
// (an order for the deleted "red" must not take the "blue"). Each variant row is locked
// (FOR UPDATE), so two orders can never take the same last piece.

func lockVariant(ctx context.Context, tx pgx.Tx, tid uuid.UUID, it StockItem) (id string, stock int, ok bool, err error) {
	if _, err := uuid.Parse(it.VariantID); err == nil {
		err = tx.QueryRow(ctx, `SELECT id::text, stock FROM product_variants WHERE tenant_id = $1 AND id = $2::uuid FOR UPDATE`,
			tid, it.VariantID).Scan(&id, &stock)
		if err == nil {
			return id, stock, true, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return "", 0, false, err
		}
		// The variant was deleted: try the name, as for old lines.
	}
	name, variant := it.Name, it.Variant
	err = tx.QueryRow(ctx, `SELECT v.id::text, v.stock FROM product_variants v JOIN products p ON p.id = v.product_id
		WHERE p.tenant_id = $1 AND p.name = $2
		AND (v.name = $3 OR (SELECT count(*) FROM product_variants o WHERE o.product_id = p.id) = 1)
		ORDER BY (v.name = $3) DESC, v.position, v.id LIMIT 1 FOR UPDATE OF v`, tid, name, variant).Scan(&id, &stock)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", 0, false, nil
	}
	return id, stock, err == nil, err
}

// ShortagesInTx lists the pieces that are not in stock, with the dashboard's message. Lines of
// the same variant are added together first: two lines of 3 against a stock of 5 are short.
func ShortagesInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, items []StockItem) ([]string, error) {
	type want struct {
		label string
		stock int
		qty   int
	}
	var order []string
	byID := map[string]*want{}
	for _, it := range sortedStockItems(items) {
		if it.Quantity <= 0 {
			continue
		}
		id, stock, ok, err := lockVariant(ctx, tx, tid, it)
		if err != nil {
			return nil, err
		}
		if !ok {
			continue
		}
		w, seen := byID[id]
		if !seen {
			label := it.Name
			if it.Variant != "" {
				label += " (" + it.Variant + ")"
			}
			w = &want{label: label, stock: stock}
			byID[id] = w
			order = append(order, id)
		}
		w.qty += it.Quantity
	}
	var short []string
	for _, id := range order {
		if w := byID[id]; w.stock < w.qty {
			short = append(short, fmt.Sprintf("%s: المتاح %d والمطلوب %d", w.label, w.stock, w.qty))
		}
	}
	return short, nil
}

// sortedStockItems orders lines the same way for every caller, so two orders holding the same
// variants in opposite line order lock them in one order and cannot deadlock each other.
func sortedStockItems(items []StockItem) []StockItem {
	out := append([]StockItem(nil), items...)
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].VariantID != out[j].VariantID {
			return out[i].VariantID < out[j].VariantID
		}
		if out[i].Name != out[j].Name {
			return out[i].Name < out[j].Name
		}
		return out[i].Variant < out[j].Variant
	})
	return out
}

// HoldInTx takes the pieces out of stock (never below zero).
func HoldInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, items []StockItem, ref ...StockRef) error {
	return moveStock(ctx, tx, tid, items, -1, refOr(ref, ReasonOrder))
}

// ReleaseInTx puts the pieces back in stock.
func ReleaseInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, items []StockItem, ref ...StockRef) error {
	return moveStock(ctx, tx, tid, items, 1, refOr(ref, ReasonRelease))
}

// refOr is the given reference, or one with the default reason.
func refOr(ref []StockRef, reason string) StockRef {
	if len(ref) > 0 {
		if ref[0].Reason == "" {
			ref[0].Reason = reason
		}
		return ref[0]
	}
	return StockRef{Reason: reason}
}

func moveStock(ctx context.Context, tx pgx.Tx, tid uuid.UUID, items []StockItem, sign int, ref StockRef) error {
	type move struct {
		before int
		qty    int
	}
	var order []string
	byID := map[string]*move{}
	for _, it := range sortedStockItems(items) {
		if it.Quantity <= 0 {
			continue // a negative line must never reverse a hold into a release
		}
		id, before, ok, err := lockVariant(ctx, tx, tid, it)
		if err != nil {
			return err
		}
		if !ok {
			continue
		}
		m, seen := byID[id]
		if !seen {
			m = &move{before: before}
			byID[id] = m
			order = append(order, id)
		}
		m.qty += it.Quantity
	}
	changed := false
	for _, id := range order {
		m := byID[id]
		if _, err := tx.Exec(ctx, `UPDATE product_variants SET stock = GREATEST(stock + $3, 0)
			WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, id, sign*m.qty); err != nil {
			return err
		}
		// The real change (never below zero), so the log matches the stock.
		change := max(m.before+sign*m.qty, 0) - m.before
		changed = changed || standing(m.before) != standing(m.before+change)
		if err := logMovement(ctx, tx, tid, id, change, m.before, ref); err != nil {
			return err
		}
	}
	return tellPages(ctx, tx, tid, changed)
}

// UnitCostInTx is the purchase cost of one piece: the cost price the merchant set; zero
// (unknown) when none is set or the product is not in the catalog.
func UnitCostInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, name, variant string) (money.Piasters, error) {
	var cost *int64
	err := tx.QueryRow(ctx, `SELECT v.cost_price_piasters FROM product_variants v
		JOIN products p ON p.id = v.product_id WHERE p.tenant_id = $1 AND p.name = $2
		AND (v.name = $3 OR (SELECT count(*) FROM product_variants o WHERE o.product_id = p.id) = 1)
		ORDER BY (v.name = $3) DESC, v.position, v.id LIMIT 1`, tid, name, variant).Scan(&cost)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	if cost != nil {
		return money.Piasters(*cost), nil
	}
	return 0, nil // never guessed (audit A41: 55% of the price was used)
}

// VariantIDInTx is the variant an order line names today (the same match as the stock moves),
// or "" when no product has that name; it is saved on the line when the line is written.
func VariantIDInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, name, variant string) (string, error) {
	var id string
	err := tx.QueryRow(ctx, `SELECT v.id::text FROM product_variants v JOIN products p ON p.id = v.product_id
		WHERE p.tenant_id = $1 AND p.name = $2
		AND (v.name = $3 OR (SELECT count(*) FROM product_variants o WHERE o.product_id = p.id) = 1)
		ORDER BY (v.name = $3) DESC, v.position, v.id LIMIT 1`, tid, name, variant).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return id, err
}

// VariantPriceInTx is the catalog price of the variant an order line names: the variant with that
// name, or the only variant of a product without choices. ok is false when the store has no such
// product or the product has no variant with that name.
func VariantPriceInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, name, variant string) (id string, price money.Piasters, ok bool, err error) {
	var p int64
	err = tx.QueryRow(ctx, `SELECT v.id::text, v.price_piasters FROM product_variants v JOIN products p ON p.id = v.product_id
		WHERE p.tenant_id = $1 AND p.name = $2
		AND (v.name = $3 OR (SELECT count(*) FROM product_variants o WHERE o.product_id = p.id) = 1)
		ORDER BY (v.name = $3) DESC, v.position, v.id LIMIT 1`, tid, name, variant).Scan(&id, &p)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", 0, false, nil
	}
	return id, money.Piasters(p), err == nil, err
}
