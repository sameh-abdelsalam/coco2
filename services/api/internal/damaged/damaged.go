// Package damaged holds the damaged goods page: pieces damaged in returns, shipping or the
// warehouse, and what happened to them. Same rules as the dashboard's damaged-store.ts.
package damaged

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/catalog"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/money"
)

// Item is one damaged piece record.
type Item struct {
	ID          string         `json:"id"`
	Number      string         `json:"number"` // unified numbering (migration 0021)
	ProductName string         `json:"productName"`
	Variant     string         `json:"variant,omitempty"`
	Quantity    int            `json:"quantity"`
	UnitCost    money.Piasters `json:"unitCost"`
	Source      string         `json:"source"` // return | warehouse | shipping
	OrderNumber string         `json:"orderNumber,omitempty"`
	ReturnID    string         `json:"returnId,omitempty"`
	Reason      string         `json:"reason,omitempty"`
	Date        string         `json:"date"`
	Status      string         `json:"status"`
}

// SourceLabels and StatusLabels match DAMAGE_SOURCES and DAMAGE_STATUSES.
var (
	SourceLabels = map[string]string{"return": "من مرتجع", "shipping": "تلف أثناء الشحن", "warehouse": "تلف في المخزن"}
	StatusLabels = map[string]string{
		"pending":     "بانتظار القرار",
		"written_off": "شُطب كخسارة",
		"repaired":    "أُصلح وعاد للمخزون",
		"to_supplier": "أُعيد للمورد",
		"claimed":     "عُوّض من شركة الشحن",
	}
)

// Loss is what the piece costs the store (nothing once repaired or compensated), same as damageLoss.
func (d Item) Loss() money.Piasters {
	if d.Status == "repaired" || d.Status == "claimed" {
		return 0
	}
	return d.UnitCost * money.Piasters(d.Quantity)
}

// ErrNotFound is returned when the record does not exist for this store.
var ErrNotFound = errors.New("هذه القطعة غير موجودة. ربما حُذفت.")

// FieldErrors maps a form field to its message (CreateDamagedPage).
type FieldErrors map[string]string

// ValidationError carries field messages (422).
type ValidationError struct{ Fields FieldErrors }

func (e *ValidationError) Error() string { return "validation" }

func (d Item) validate() FieldErrors {
	e := FieldErrors{}
	if strings.TrimSpace(d.ProductName) == "" {
		e["product"] = "اختر المنتج أو اكتب اسمه."
	}
	if d.Quantity <= 0 {
		e["quantity"] = "اكتب الكمية التالفة."
	}
	if SourceLabels[d.Source] == "" {
		e["source"] = "اختر مصدر التلف."
	}
	if StatusLabels[d.Status] == "" {
		e["status"] = "اختر حالة القطعة."
	}
	if d.UnitCost < 0 {
		e["unitCost"] = "التكلفة لا تكون بالسالب."
	}
	return e
}

// Store keeps damaged pieces in PostgreSQL, one tenant transaction per call.
type Store struct {
	pool *pgxpool.Pool
	now  func() time.Time
}

// NewStore returns the damaged goods store.
func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool, now: time.Now} }

const columns = `id::text, product_name, variant, quantity, unit_cost_piasters, source, order_number,
	COALESCE(return_id::text, ''), reason, item_date, status, number`

func scan(row pgx.Row) (Item, error) {
	var d Item
	err := row.Scan(&d.ID, &d.ProductName, &d.Variant, &d.Quantity, &d.UnitCost, &d.Source, &d.OrderNumber,
		&d.ReturnID, &d.Reason, &d.Date, &d.Status, &d.Number)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNotFound
	}
	return d, err
}

// List returns the store's damaged pieces, newest first.
func (s *Store) List(ctx context.Context, tid uuid.UUID) ([]Item, error) {
	list := []Item{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT `+columns+` FROM damaged_items WHERE tenant_id = $1 ORDER BY created_at DESC`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			d, err := scan(rows)
			if err != nil {
				return err
			}
			list = append(list, d)
		}
		return rows.Err()
	})
	return list, err
}

// Create records a damaged piece by hand (warehouse damage, mostly).
func (s *Store) Create(ctx context.Context, tid uuid.UUID, d Item) (Item, error) {
	if d.Date == "" {
		d.Date = s.now().UTC().Format("2006-01-02")
	}
	if errs := d.validate(); len(errs) > 0 {
		return d, &ValidationError{Fields: errs}
	}
	var saved Item
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		saved, err = scan(tx.QueryRow(ctx, `INSERT INTO damaged_items (tenant_id, product_name, variant, quantity, unit_cost_piasters,
			source, order_number, reason, item_date, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING `+columns,
			tid, strings.TrimSpace(d.ProductName), d.Variant, d.Quantity, d.UnitCost, d.Source, d.OrderNumber, d.Reason, d.Date, d.Status))
		if err != nil || d.Source != "warehouse" {
			return err
		}
		// A piece damaged in the warehouse leaves the stock (owner, 2026-11-30: it used to stay
		// counted). Returned and shipping damage never came back to the stock, so nothing moves.
		return catalog.HoldInTx(ctx, tx, tid, []catalog.StockItem{{Name: saved.ProductName, Variant: saved.Variant, Quantity: saved.Quantity}},
			catalog.StockRef{Reason: catalog.ReasonEdit, Reference: "تالف " + saved.Number})
	})
	return saved, err
}

// Update edits a record (the edit page) or only its status (the status changer).
func (s *Store) Update(ctx context.Context, tid uuid.UUID, id string, d Item) (Item, error) {
	if errs := d.validate(); len(errs) > 0 {
		return d, &ValidationError{Fields: errs}
	}
	var saved Item
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		saved, err = scan(tx.QueryRow(ctx, `UPDATE damaged_items SET product_name=$3, variant=$4, quantity=$5,
			unit_cost_piasters=$6, source=$7, reason=$8, item_date=$9, status=$10
			WHERE tenant_id = $1 AND id = koko_uuid($2) RETURNING `+columns,
			tid, id, strings.TrimSpace(d.ProductName), d.Variant, d.Quantity, d.UnitCost, d.Source, d.Reason, d.Date, d.Status))
		return err
	})
	return saved, err
}

// SetStatus changes only the status, with the dashboard's notification text.
func (s *Store) SetStatus(ctx context.Context, tid uuid.UUID, id, status string) (Item, error) {
	if StatusLabels[status] == "" {
		return Item{}, &ValidationError{Fields: FieldErrors{"status": "اختر حالة القطعة."}}
	}
	var saved Item
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		saved, err = scan(tx.QueryRow(ctx, `UPDATE damaged_items SET status = $3 WHERE tenant_id = $1 AND id = koko_uuid($2) RETURNING `+columns, tid, id, status))
		return err
	})
	return saved, err
}

// Delete removes a record.
func (s *Store) Delete(ctx context.Context, tid uuid.UUID, id string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `DELETE FROM damaged_items WHERE tenant_id = $1 AND id = koko_uuid($2)`, tid, id)
		if err == nil && tag.RowsAffected() == 0 {
			return ErrNotFound
		}
		return err
	})
}
