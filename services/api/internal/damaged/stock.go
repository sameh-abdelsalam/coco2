package damaged

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/catalog"
)

// The record's hold on the stock. A piece damaged in the warehouse leaves the stock (owner,
// 2026-11-30: it used to stay counted) and is back when the record says repaired, the label's
// «أُصلح وعاد للمخزون». Returned and shipping damage never came back to the stock (the pieces
// left with an order), so those records never hold any. Every write path moves the stock to what
// the record says now, so the stock always equals the catalog minus what the records hold.

// stockHeld is how many pieces one record keeps out of the stock.
func stockHeld(d Item) int {
	if d.Source == "warehouse" && d.Status != "repaired" {
		return d.Quantity
	}
	return 0
}

// syncStock moves the stock from what the old record held to what the new one holds: Create
// passes a zero old, Delete a zero new, and the reference (which record, which change) goes to
// the stock log. The same product takes one movement for the difference; a changed product
// releases the old hold and takes the new one. A product missing from the catalog is skipped,
// like every stock move in koko.
func syncStock(ctx context.Context, tx pgx.Tx, tid uuid.UUID, old, saved Item, reference string) error {
	oldHeld, savedHeld := stockHeld(old), stockHeld(saved)
	ref := catalog.StockRef{Reason: catalog.ReasonEdit, Reference: reference}
	take := func(name, variant string, n int) error {
		items := []catalog.StockItem{{Name: name, Variant: variant, Quantity: n}}
		// A hold never goes below zero, but the record would later give back its full quantity
		// (repaired, edited, deleted), so a damage larger than the stock would create pieces that
		// never existed: it is refused instead.
		short, err := catalog.ShortagesInTx(ctx, tx, tid, items)
		if err != nil {
			return err
		}
		if len(short) > 0 {
			return &ValidationError{Fields: FieldErrors{"quantity": "الكمية التالفة أكبر من المتاح في المخزون: " + short[0]}}
		}
		return catalog.HoldInTx(ctx, tx, tid, items, ref)
	}
	give := func(name, variant string, n int) error {
		return catalog.ReleaseInTx(ctx, tx, tid, []catalog.StockItem{{Name: name, Variant: variant, Quantity: n}}, ref)
	}
	if old.ProductName == saved.ProductName && old.Variant == saved.Variant {
		if delta := savedHeld - oldHeld; delta > 0 {
			return take(saved.ProductName, saved.Variant, delta)
		} else if delta < 0 {
			return give(saved.ProductName, saved.Variant, -delta)
		}
		return nil
	}
	if oldHeld > 0 {
		if err := give(old.ProductName, old.Variant, oldHeld); err != nil {
			return err
		}
	}
	if savedHeld > 0 {
		return take(saved.ProductName, saved.Variant, savedHeld)
	}
	return nil
}
