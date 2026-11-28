package integrations

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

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
	keepAccount(settings.Billing, nil) // a new install starts with an empty account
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
	var it Integration
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := getTx(ctx, tx, tid, id, &it); err != nil {
			return err
		}
		keepAccount(settings.Billing, it.Settings.Billing)
		raw, _ := json.Marshal(settings)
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

// ErrAccount is an account action the carrier's billing mode does not allow.
var ErrAccount = errors.New("account action not allowed")

// Account lists the latest movements on a shipping company's account, newest first.
func (s *PGStore) Account(ctx context.Context, tid uuid.UUID, id string, limit int) ([]AccountEntry, error) {
	out := []AccountEntry{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx,
			`SELECT id, kind, amount, amount_after, channel, reference, note, created_by, created_at
			 FROM carrier_account_entries WHERE tenant_id = $1 AND integration_id = $2
			 ORDER BY created_at DESC, id DESC LIMIT $3`,
			tid, id, limit,
		)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var e AccountEntry
			if err := rows.Scan(&e.ID, &e.Kind, &e.Amount, &e.After, &e.Channel, &e.Reference, &e.Note, &e.By, &e.CreatedAt); err != nil {
				return err
			}
			out = append(out, e)
		}
		return rows.Err()
	})
	return out, err
}

// RecordAccount applies a top-up, a payment or a correction to the account and logs it.
// A top-up suits prepaid and deposit accounts, a payment suits accounts that owe, and a
// correction sets the balance (or the amount owed) to the amount given, with a reason.
func (s *PGStore) RecordAccount(ctx context.Context, tid uuid.UUID, id string, a AccountAction, by string) (Integration, error) {
	var it Integration
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := getTx(ctx, tx, tid, id, &it); err != nil {
			return err
		}
		b := it.Settings.Billing
		if !it.Installed || it.Kind != "shipping" || b == nil {
			return ErrAccount
		}
		balance := usesBalance(b.Mode)
		var amount money.Piasters
		switch {
		case a.Kind == EntryTopUp && balance && a.Amount > 0:
			b.Balance += a.Amount
			amount = a.Amount
		case a.Kind == EntryPay && usesOwed(*b) && a.Amount > 0 && a.Amount <= b.Owed:
			b.Owed -= a.Amount
			amount = a.Amount
		case a.Kind == EntryAdjust && balance && strings.TrimSpace(a.Note) != "":
			amount = a.Amount - b.Balance
			b.Balance = a.Amount
		case a.Kind == EntryAdjust && usesOwed(*b) && a.Amount >= 0 && strings.TrimSpace(a.Note) != "":
			amount = a.Amount - b.Owed
			b.Owed = a.Amount
		default:
			return ErrAccount
		}
		after := b.Owed
		if balance {
			after = b.Balance
		}
		if err := saveSettings(ctx, tx, tid, &it); err != nil {
			return err
		}
		return addEntry(ctx, tx, tid, id, a.Kind, amount, after, a.Channel, a.Reference, a.Note, by)
	})
	return it, err
}

func saveSettings(ctx context.Context, tx pgx.Tx, tid uuid.UUID, it *Integration) error {
	raw, _ := json.Marshal(it.Settings)
	_, err := tx.Exec(ctx, `UPDATE integrations SET settings = $1::jsonb, updated_at = NOW() WHERE tenant_id = $2 AND id = $3`, string(raw), tid, it.ID)
	return err
}

func addEntry(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id, kind string, amount, after money.Piasters, channel, reference, note, by string) error {
	_, err := tx.Exec(ctx,
		`INSERT INTO carrier_account_entries (tenant_id, integration_id, kind, amount, amount_after, channel, reference, note, created_by)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		tid, id, kind, amount, after, strings.TrimSpace(channel), strings.TrimSpace(reference), strings.TrimSpace(note), by,
	)
	return err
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

// Charge implements orders.CarrierBilling, matching chargeCarrierAccount in engine.ts: a shipment
// is taken from a prepaid balance or a deposit, added to what is owed, or recorded as paid on
// pickup. A company paid from its collections is not charged here.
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
	after := money.Piasters(0)
	switch {
	case usesBalance(b.Mode):
		b.Balance -= cost
		after = b.Balance
	case b.Mode == ModePerShipment && b.PayTiming == "at_pickup":
	case usesOwed(*b):
		b.Owed += cost
		after = b.Owed
	default:
		return "", nil
	}
	kind, text := chargeText(*b, it.Name, cost)
	if err := saveSettings(ctx, tx, tid, &it); err != nil {
		return "", err
	}
	channel := ""
	if kind == EntryPaid {
		channel = b.PayMethod
	}
	if err := addEntry(ctx, tx, tid, carrier, kind, cost, after, channel, "", "", ""); err != nil {
		return "", err
	}
	return text, nil
}
