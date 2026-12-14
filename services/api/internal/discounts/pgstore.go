package discounts

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
)

// PGStore keeps discount codes in PostgreSQL. The value column holds hundredths, like Discount.Value.
type PGStore struct {
	pool *pgxpool.Pool
}

// NewPGStore returns the PostgreSQL discounts store.
func NewPGStore(pool *pgxpool.Pool) *PGStore { return &PGStore{pool: pool} }

const columns = `id, code, type, value, min_subtotal_piasters, max_uses, used, active,
	COALESCE(to_char(starts_at, 'YYYY-MM-DD'), ''), COALESCE(to_char(ends_at, 'YYYY-MM-DD'), ''), number, show_in_store`

func scan(row pgx.Row) (Discount, error) {
	var d Discount
	var value int64
	var minSubtotal *int64
	err := row.Scan(&d.ID, &d.Code, &d.Type, &value, &minSubtotal, &d.MaxUses, &d.Used, &d.Active, &d.StartsAt, &d.EndsAt, &d.Number, &d.ShowInStore)
	d.Value = money.Piasters(value)
	if minSubtotal != nil {
		m := money.Piasters(*minSubtotal)
		d.MinSubtotal = &m
	}
	return d, err
}

func minSubtotalArg(d Discount) *int64 {
	if d.MinSubtotal == nil {
		return nil
	}
	v := int64(*d.MinSubtotal)
	return &v
}

func (s *PGStore) List(ctx context.Context, tid uuid.UUID) ([]Discount, error) {
	out := []Discount{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT `+columns+` FROM discounts WHERE tenant_id = $1 ORDER BY created_at DESC`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			d, err := scan(rows)
			if err != nil {
				return err
			}
			out = append(out, d)
		}
		return rows.Err()
	})
	return out, err
}

// Get reads one discount by its id.
func (s *PGStore) Get(ctx context.Context, tid uuid.UUID, id string) (Discount, error) {
	var d Discount
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		d, err = scan(tx.QueryRow(ctx, `SELECT `+columns+` FROM discounts WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, id))
		return err
	})
	return d, mapErr(err)
}

func (s *PGStore) Create(ctx context.Context, tid uuid.UUID, d Discount) (Discount, error) {
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		d, err = scan(tx.QueryRow(ctx,
			`INSERT INTO discounts (tenant_id, code, type, value, min_subtotal_piasters, max_uses, active, starts_at, ends_at, show_in_store)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8, '')::date, NULLIF($9, '')::date, $10) RETURNING `+columns,
			tid, NormalizeCode(d.Code), d.Type, int64(d.Value), minSubtotalArg(d), d.MaxUses, d.Active, d.StartsAt, d.EndsAt, d.ShowInStore))
		return err
	})
	return d, mapErr(err)
}

// Update keeps the usage counter: it only moves when an order uses the code. The maximum
// is checked against the counter in the same statement, so a use counted between the
// handler's read and this update cannot leave max_uses below used.
func (s *PGStore) Update(ctx context.Context, tid uuid.UUID, id string, d Discount) (Discount, error) {
	maxUses := d.MaxUses
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		d, err = scan(tx.QueryRow(ctx,
			`UPDATE discounts SET code = $3, type = $4, value = $5, min_subtotal_piasters = $6, max_uses = $7,
			   active = $8, starts_at = NULLIF($9, '')::date, ends_at = NULLIF($10, '')::date, show_in_store = $11
			 WHERE tenant_id = $1 AND id = coco_uuid($2) AND ($7::int IS NULL OR $7 >= used) RETURNING `+columns,
			tid, id, NormalizeCode(d.Code), d.Type, int64(d.Value), minSubtotalArg(d), d.MaxUses, d.Active, d.StartsAt, d.EndsAt, d.ShowInStore))
		if errors.Is(err, pgx.ErrNoRows) && maxUses != nil {
			// No row updated: either the code is not this store's, or its counter already
			// passed the new maximum.
			var used int
			if e := tx.QueryRow(ctx, `SELECT used FROM discounts WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, id).Scan(&used); e == nil && *maxUses < used {
				return ErrMaxUsesBelowUsed
			}
		}
		return err
	})
	if errors.Is(err, ErrMaxUsesBelowUsed) {
		return Discount{}, err
	}
	return d, mapErr(err)
}

func (s *PGStore) Toggle(ctx context.Context, tid uuid.UUID, id string) (Discount, error) {
	var d Discount
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		d, err = scan(tx.QueryRow(ctx,
			`UPDATE discounts SET active = NOT active WHERE tenant_id = $1 AND id = coco_uuid($2) RETURNING `+columns, tid, id))
		return err
	})
	return d, mapErr(err)
}

func (s *PGStore) Delete(ctx context.Context, tid uuid.UUID, id string) error {
	return mapErr(db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `DELETE FROM discounts WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, id)
		if err == nil && tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return err
	}))
}

func (s *PGStore) FindByCode(ctx context.Context, tid uuid.UUID, code string) (Discount, bool, error) {
	var d Discount
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		d, err = scan(tx.QueryRow(ctx, `SELECT `+columns+` FROM discounts WHERE tenant_id = $1 AND code = $2`, tid, NormalizeCode(code)))
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Discount{}, false, nil // no such code: the customer is told, nothing failed
	}
	if err != nil {
		return Discount{}, false, err
	}
	return d, true, nil
}

func mapErr(err error) error {
	var pgErr *pgconn.PgError
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return ErrNotFound
	case errors.As(err, &pgErr) && pgErr.Code == "23505":
		return ErrCodeExists
	}
	return err
}
