package integrations

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/db"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/money"
)

var ErrNotFound = errors.New("التطبيق غير موجود.")

type PGStore struct {
	pool *pgxpool.Pool
}

func NewPGStore(pool *pgxpool.Pool) *PGStore {
	return &PGStore{pool: pool}
}

func (s *PGStore) List(ctx context.Context, tid uuid.UUID, kind string) ([]Integration, error) {
	var out []Integration
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		q := `SELECT id, kind, name, installed, enabled, settings, number FROM integrations WHERE tenant_id = $1`
		args := []any{tid}
		if kind != "" {
			q += ` AND kind = $2`
			args = append(args, kind)
		}
		q += ` ORDER BY kind ASC, name ASC`
		rows, err := tx.Query(ctx, q, args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var it Integration
			var raw []byte
			if err := rows.Scan(&it.ID, &it.Kind, &it.Name, &it.Installed, &it.Enabled, &raw, &it.Number); err != nil {
				return err
			}
			if len(raw) > 0 {
				_ = json.Unmarshal(raw, &it.Settings)
			}
			out = append(out, it)
		}
		return rows.Err()
	})
	return out, err
}

func (s *PGStore) Get(ctx context.Context, tid uuid.UUID, id string) (Integration, error) {
	var it Integration
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return getTx(ctx, tx, tid, id, &it)
	})
	return it, err
}

func getTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string, out *Integration) error {
	var raw []byte
	err := tx.QueryRow(ctx,
		`SELECT id, kind, name, installed, enabled, settings, number FROM integrations WHERE tenant_id = $1 AND id = $2`,
		tid, id,
	).Scan(&out.ID, &out.Kind, &out.Name, &out.Installed, &out.Enabled, &raw, &out.Number)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &out.Settings)
	}
	return nil
}

func (s *PGStore) Install(ctx context.Context, tid uuid.UUID, id, kind, name string, settings IntegrationSettings) (Integration, error) {
	raw, _ := json.Marshal(settings)
	var it Integration
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx,
			`INSERT INTO integrations (id, tenant_id, kind, name, installed, enabled, settings, updated_at)
			 VALUES ($1, $2, $3, $4, true, true, $5::jsonb, NOW())
			 ON CONFLICT (tenant_id, id) DO UPDATE
			 SET installed = true, enabled = true, name = EXCLUDED.name, settings = EXCLUDED.settings, updated_at = NOW()`,
			id, tid, kind, name, string(raw),
		)
		if err != nil {
			return err
		}
		return getTx(ctx, tx, tid, id, &it)
	})
	return it, err
}

func (s *PGStore) Uninstall(ctx context.Context, tid uuid.UUID, id string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx,
			`UPDATE integrations SET installed = false, enabled = false, settings = '{}'::jsonb, updated_at = NOW()
			 WHERE tenant_id = $1 AND id = $2`,
			tid, id,
		)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrNotFound
		}
		return nil
	})
}

func (s *PGStore) UpdateSettings(ctx context.Context, tid uuid.UUID, id string, enabled bool, settings IntegrationSettings) (Integration, error) {
	raw, _ := json.Marshal(settings)
	var it Integration
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := getTx(ctx, tx, tid, id, &it); err != nil {
			return err
		}
		if it.Kind == "shipping" && settings.IsDefault {
			_, err := tx.Exec(ctx,
				`UPDATE integrations SET settings = settings - 'isDefault', updated_at = NOW()
				 WHERE tenant_id = $1 AND kind = 'shipping' AND id <> $2`,
				tid, id,
			)
			if err != nil {
				return err
			}
		}
		_, err := tx.Exec(ctx,
			`UPDATE integrations SET enabled = $1, settings = $2::jsonb, updated_at = NOW()
			 WHERE tenant_id = $3 AND id = $4`,
			enabled, string(raw), tid, id,
		)
		if err != nil {
			return err
		}
		return getTx(ctx, tx, tid, id, &it)
	})
	return it, err
}

func (s *PGStore) SettleInvoice(ctx context.Context, tid uuid.UUID, id string) (Integration, error) {
	var it Integration
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := getTx(ctx, tx, tid, id, &it); err != nil {
			return err
		}
		if it.Settings.Billing != nil {
			it.Settings.Billing.Owed = 0
		}
		raw, _ := json.Marshal(it.Settings)
		_, err := tx.Exec(ctx,
			`UPDATE integrations SET settings = $1::jsonb, updated_at = NOW() WHERE tenant_id = $2 AND id = $3`,
			string(raw), tid, id,
		)
		return err
	})
	return it, err
}

// Quote implements orders.CarrierBilling.
func (s *PGStore) Quote(ctx context.Context, tx pgx.Tx, tid uuid.UUID, carrier, governorate, area string, due money.Piasters) (orders.CarrierQuote, error) {
	var it Integration
	err := getTx(ctx, tx, tid, carrier, &it)
	if errors.Is(err, ErrNotFound) {
		return orders.CarrierQuote{Billing: "deduct"}, nil
	}
	if err != nil {
		return orders.CarrierQuote{}, err
	}
	return Quote(it, governorate, area, due), nil
}

// Charge implements orders.CarrierBilling, matching chargeCarrierAccount in engine.ts.
func (s *PGStore) Charge(ctx context.Context, tx pgx.Tx, tid uuid.UUID, carrier string, cost money.Piasters) (string, error) {
	if cost <= 0 {
		return "", nil
	}
	var it Integration
	err := getTx(ctx, tx, tid, carrier, &it)
	if errors.Is(err, ErrNotFound) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	b := it.Settings.Billing
	if b == nil {
		return "", nil
	}
	switch b.Mode {
	case "prepaid":
		b.Balance -= cost
		raw, _ := json.Marshal(it.Settings)
		if _, err := tx.Exec(ctx, `UPDATE integrations SET settings = $1::jsonb, updated_at = NOW() WHERE tenant_id = $2 AND id = $3`, string(raw), tid, carrier); err != nil {
			return "", err
		}
		return fmt.Sprintf(". خُصم %s من رصيد %s، والمتبقي %s", cost.Format(), it.Name, b.Balance.Format()), nil
	case "invoice":
		b.Owed += cost
		raw, _ := json.Marshal(it.Settings)
		if _, err := tx.Exec(ctx, `UPDATE integrations SET settings = $1::jsonb, updated_at = NOW() WHERE tenant_id = $2 AND id = $3`, string(raw), tid, carrier); err != nil {
			return "", err
		}
		return fmt.Sprintf(". أُضيف %s إلى فاتورة %s", cost.Format(), it.Name), nil
	default:
		return "", nil
	}
}
