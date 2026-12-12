// Package damaged holds the damaged goods page: pieces damaged in returns, shipping or the
// warehouse, and what happened to them. Same rules as the dashboard's damaged-store.ts.
package damaged

import (
	"context"
	"errors"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/money"
)

// cairo is the store's day boundaries (every CoCo Orders store is in Egypt), like the orders store: a
// record dated "today" always means the Cairo day, never the server's UTC day.
var cairo = egypt.Cairo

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
	// AttentionReason is why the piece waits for the merchant (list answers only; never stored).
	AttentionReason string `json:"attentionReason,omitempty"`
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
	} else if d.Quantity > math.MaxInt32 {
		// The column is a PostgreSQL INT: a bigger number can only fail at the insert.
		e["quantity"] = "الكمية كبيرة جدًا."
	}
	if SourceLabels[d.Source] == "" {
		e["source"] = "اختر مصدر التلف."
	}
	if StatusLabels[d.Status] == "" {
		e["status"] = "اختر حالة القطعة."
	}
	if d.Date != "" {
		if _, err := time.Parse("2006-01-02", d.Date); err != nil {
			e["date"] = "اكتب التاريخ بصيغة صحيحة."
		}
	}
	if d.UnitCost < 0 {
		e["unitCost"] = "التكلفة لا تكون بالسالب."
	} else if d.Quantity > 0 && d.UnitCost > money.Piasters(math.MaxInt64)/money.Piasters(d.Quantity) {
		// The loss (quantity x unit cost) must fit in money.Piasters, or the page's sum breaks.
		e["unitCost"] = "التكلفة كبيرة جدًا."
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

// Create records a damaged piece by hand (warehouse damage, mostly).
func (s *Store) Create(ctx context.Context, tid uuid.UUID, d Item) (Item, error) {
	if d.Date == "" {
		d.Date = s.now().In(cairo).Format("2006-01-02")
	}
	if errs := d.validate(); len(errs) > 0 {
		return d, &ValidationError{Fields: errs}
	}
	d.Variant = strings.TrimSpace(d.Variant)
	var saved Item
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		saved, err = scan(tx.QueryRow(ctx, `INSERT INTO damaged_items (tenant_id, product_name, variant, quantity, unit_cost_piasters,
			source, order_number, reason, item_date, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING `+columns,
			tid, strings.TrimSpace(d.ProductName), d.Variant, d.Quantity, d.UnitCost, d.Source, d.OrderNumber, d.Reason, d.Date, d.Status))
		if err != nil {
			return err
		}
		// The record keeps the stock in step with what it says for all of its life (stock.go).
		return syncStock(ctx, tx, tid, Item{}, saved, "تالف "+saved.Number)
	})
	return saved, err
}

// Update edits a record (the edit page) or only its status (the status changer).
func (s *Store) Update(ctx context.Context, tid uuid.UUID, id string, d Item) (Item, error) {
	if errs := d.validate(); len(errs) > 0 {
		return d, &ValidationError{Fields: errs}
	}
	d.Variant = strings.TrimSpace(d.Variant)
	var saved Item
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		old, err := scan(tx.QueryRow(ctx, `SELECT `+columns+` FROM damaged_items WHERE tenant_id = $1 AND id = coco_uuid($2) FOR UPDATE`, tid, id))
		if err != nil {
			return err
		}
		// The edit form has no date field, so a request without one keeps the record's own day.
		if d.Date == "" {
			d.Date = old.Date
		}
		saved, err = scan(tx.QueryRow(ctx, `UPDATE damaged_items SET product_name=$3, variant=$4, quantity=$5,
			unit_cost_piasters=$6, source=$7, reason=$8, item_date=$9, status=$10
			WHERE tenant_id = $1 AND id = coco_uuid($2) RETURNING `+columns,
			tid, id, strings.TrimSpace(d.ProductName), d.Variant, d.Quantity, d.UnitCost, d.Source, d.Reason, d.Date, d.Status))
		if err != nil {
			return err
		}
		return syncStock(ctx, tx, tid, old, saved, "تعديل "+saved.Number)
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
		old, err := scan(tx.QueryRow(ctx, `SELECT `+columns+` FROM damaged_items WHERE tenant_id = $1 AND id = coco_uuid($2) FOR UPDATE`, tid, id))
		if err != nil {
			return err
		}
		saved, err = scan(tx.QueryRow(ctx, `UPDATE damaged_items SET status = $3 WHERE tenant_id = $1 AND id = coco_uuid($2) RETURNING `+columns, tid, id, status))
		if err != nil {
			return err
		}
		// «أُصلح وعاد للمخزون»: a repaired warehouse piece is back in the stock (stock.go).
		ref := "تالف " + saved.Number
		if stockHeld(saved) < stockHeld(old) {
			ref = "إصلاح " + saved.Number
		}
		return syncStock(ctx, tx, tid, old, saved, ref)
	})
	return saved, err
}

// Delete removes a record and releases whatever it held.
func (s *Store) Delete(ctx context.Context, tid uuid.UUID, id string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		old, err := scan(tx.QueryRow(ctx, `SELECT `+columns+` FROM damaged_items WHERE tenant_id = $1 AND id = coco_uuid($2) FOR UPDATE`, tid, id))
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM damaged_items WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, id); err != nil {
			return err
		}
		return syncStock(ctx, tx, tid, old, Item{}, "حذف "+old.Number)
	})
}
