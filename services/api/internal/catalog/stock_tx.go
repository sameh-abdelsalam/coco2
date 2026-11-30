package catalog

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/platform/money"
)

// Stock changes inside the caller's tenant transaction, with the same matching rules as
// FindVariant: the product by name, then the variant by name, else its first variant. Each
// variant row is locked (FOR UPDATE), so two orders can never take the same last piece.

func lockVariant(ctx context.Context, tx pgx.Tx, tid uuid.UUID, name, variant string) (id string, stock int, ok bool, err error) {
	err = tx.QueryRow(ctx, `SELECT v.id::text, v.stock FROM product_variants v JOIN products p ON p.id = v.product_id
		WHERE p.tenant_id = $1 AND p.name = $2
		ORDER BY (v.name = $3) DESC, v.position, v.id LIMIT 1 FOR UPDATE OF v`, tid, name, variant).Scan(&id, &stock)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", 0, false, nil
	}
	return id, stock, err == nil, err
}

// ShortagesInTx lists the pieces that are not in stock, with the dashboard's message.
func ShortagesInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, items []StockItem) ([]string, error) {
	var short []string
	for _, it := range items {
		_, stock, ok, err := lockVariant(ctx, tx, tid, it.Name, it.Variant)
		if err != nil {
			return nil, err
		}
		if ok && stock < it.Quantity {
			label := it.Name
			if it.Variant != "" {
				label += " (" + it.Variant + ")"
			}
			short = append(short, fmt.Sprintf("%s: المتاح %d والمطلوب %d", label, stock, it.Quantity))
		}
	}
	return short, nil
}

// HoldInTx takes the pieces out of stock (never below zero), same as HoldStock.
func HoldInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, items []StockItem, ref ...StockRef) error {
	return moveStock(ctx, tx, tid, items, -1, refOr(ref, ReasonOrder))
}

// ReleaseInTx puts the pieces back in stock, same as ReleaseStock.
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
	for _, it := range items {
		id, before, ok, err := lockVariant(ctx, tx, tid, it.Name, it.Variant)
		if err != nil {
			return err
		}
		if !ok {
			continue
		}
		if _, err := tx.Exec(ctx, `UPDATE product_variants SET stock = GREATEST(stock + $3, 0)
			WHERE tenant_id = $1 AND id = koko_uuid($2)`, tid, id, sign*it.Quantity); err != nil {
			return err
		}
		// The real change (never below zero), so the log matches the stock.
		change := max(before+sign*it.Quantity, 0) - before
		if err := logMovement(ctx, tx, tid, id, change, before, ref); err != nil {
			return err
		}
	}
	return nil
}

// UnitCostInTx is the purchase cost of one piece, same rule as UnitCostOf: the cost price, or
// 55% of the price in whole pounds; zero when the product is not in the catalog.
func UnitCostInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, name, variant string) (money.Piasters, error) {
	var price money.Piasters
	var cost *int64
	err := tx.QueryRow(ctx, `SELECT v.price_piasters, v.cost_price_piasters FROM product_variants v
		JOIN products p ON p.id = v.product_id WHERE p.tenant_id = $1 AND p.name = $2
		ORDER BY (v.name = $3) DESC, v.position, v.id LIMIT 1`, tid, name, variant).Scan(&price, &cost)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	if cost != nil {
		return money.Piasters(*cost), nil
	}
	return money.FromEGP(float64(int64(price.EGP()*0.55 + 0.5))), nil
}
