package integrations

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
)

var ErrNotFound = errors.New("التطبيق غير موجود.")

// ErrAlwaysOn refuses turning cash on delivery off or removing it (owner, 2027-01-01).
var ErrAlwaysOn = errors.New("cash on delivery is always on")

const codID = "cod"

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
	return readTx(ctx, tx, tid, id, out, "")
}

// lockTx reads an integration and locks its row until the transaction ends. Every read that
// leads to a write uses it: the company balance and amount owed live in the settings, so two
// shipments, or a shipment and a settings save, at the same moment used to lose one change (audit A45).
func lockTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string, out *Integration) error {
	return readTx(ctx, tx, tid, id, out, " FOR UPDATE")
}

func readTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string, out *Integration, lock string) error {
	var raw []byte
	err := tx.QueryRow(ctx,
		`SELECT id, kind, name, installed, enabled, settings, number FROM integrations WHERE tenant_id = $1 AND id = $2`+lock,
		tid, id,
	).Scan(&out.ID, &out.Kind, &out.Name, &out.Installed, &out.Enabled, &raw, &out.Number)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if len(raw) > 0 {
		// Corrupt settings must not read as empty ones: a later save would overwrite the
		// company balance and amount owed with zeros.
		if err := json.Unmarshal(raw, &out.Settings); err != nil {
			return fmt.Errorf("integrations: settings of %s: %w", id, err)
		}
	}
	return nil
}

func (s *PGStore) Install(ctx context.Context, tid uuid.UUID, id, kind, name string, settings IntegrationSettings) (Integration, error) {
	return s.InstallAs(ctx, tid, id, kind, name, true, settings)
}

// InstallAs installs a method on or off: CoCo Pay stays off until its start steps are done.
func (s *PGStore) InstallAs(ctx context.Context, tid uuid.UUID, id, kind, name string, enabled bool, settings IntegrationSettings) (Integration, error) {
	var it Integration
	if id == codID && !enabled {
		return it, ErrAlwaysOn
	}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		// Installing again keeps the company account (balance, amount owed) the row already holds:
		// only a brand new install starts with an empty account (2026-12-01 review).
		var stored Integration
		switch err := lockTx(ctx, tx, tid, id, &stored); {
		case errors.Is(err, ErrNotFound):
			keepAccount(settings.Billing, nil)
		case err != nil:
			return err
		default:
			if stored.Kind != kind {
				return ErrNotFound
			}
			if settings.Billing == nil && accountOpen(stored.Settings.Billing) {
				b := *stored.Settings.Billing
				settings.Billing = &b
			}
			// The same guard as a settings save: reinstalling must not change how the store
			// pays a company while its account holds a balance or a debt (the amount would
			// leave the screens, carried into a mode that never shows it).
			if !modeChangeAllowed(stored.Settings.Billing, settings.Billing) {
				return ErrAccountOpen
			}
			keepAccount(settings.Billing, stored.Settings.Billing)
		}
		// Installing turns the method on at once, so the one-method-per-governorate rule is
		// refused here too, not only on a settings save: a hand-made request must not be able to
		// enable a method over a governorate another enabled method already serves.
		if kind == "shipping" && enabled {
			candidate := Integration{ID: id, Kind: kind, Name: name, Installed: true, Enabled: true, Settings: settings}
			if err := checkCoverage(ctx, tx, tid, candidate); err != nil {
				return err
			}
		}
		raw, _ := json.Marshal(settings)
		_, err := tx.Exec(ctx,
			`INSERT INTO integrations (id, tenant_id, kind, name, installed, enabled, settings, updated_at)
			 VALUES ($1, $2, $3, $4, true, $6, $5::jsonb, NOW())
			 ON CONFLICT (tenant_id, id) DO UPDATE
			 SET installed = true, enabled = EXCLUDED.enabled, name = EXCLUDED.name, settings = EXCLUDED.settings, updated_at = NOW()`,
			id, tid, kind, name, string(raw), enabled,
		)
		if err != nil {
			return err
		}
		return getTx(ctx, tx, tid, id, &it)
	})
	return it, err
}

// Uninstall turns an app off and clears its settings. A shipping method is uninstalled only when
// everything is closed: no order being prepared or on its way, and a company account with no
// money and no debt (owner, 2026-12-01). A transfer channel is uninstalled only when no order waits
// for a transfer (a late one may be reminded with a new deadline until it ships): its pay page would
// lose the number to send to.
func (s *PGStore) Uninstall(ctx context.Context, tid uuid.UUID, id string) (int, error) {
	if id == codID {
		return 0, ErrAlwaysOn
	}
	open := 0
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var it Integration
		if err := lockTx(ctx, tx, tid, id, &it); err != nil {
			return err
		}
		if it.Kind == "shipping" {
			if err := tx.QueryRow(ctx,
				`SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND carrier = $2 AND delivery_status IN ('processing', 'shipped')`,
				tid, id,
			).Scan(&open); err != nil {
				return err
			}
			if open > 0 {
				return ErrOpenShipments
			}
			// Nothing is uninstalled while the company account still holds money or a debt (owner,
			// 2026-12-01: settle everything first).
			if accountOpen(it.Settings.Billing) {
				return ErrAccountOpen
			}
		}
		if id == "vodafone_cash" || id == "instapay" {
			if err := tx.QueryRow(ctx,
				`SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND delivery_status <> 'cancelled_before_ship' AND (transfer->>'state' IN ('awaiting', 'checking')
				 OR (transfer->>'state' = 'failed' AND delivery_status NOT IN ('shipped', 'delivered', 'delivery_refused', 'partial_return', 'full_return', 'exchanged', 'lost')))`,
				tid,
			).Scan(&open); err != nil {
				return err
			}
			if open > 0 {
				return ErrOpenTransfers
			}
		}
		_, err := tx.Exec(ctx,
			`UPDATE integrations SET installed = false, enabled = false, settings = '{}'::jsonb, updated_at = NOW()
			 WHERE tenant_id = $1 AND id = $2`,
			tid, id,
		)
		return err
	})
	return open, err
}

func (s *PGStore) UpdateSettings(ctx context.Context, tid uuid.UUID, id string, enabled bool, settings IntegrationSettings) (Integration, error) {
	return s.update(ctx, tid, id, enabled, &settings)
}

// SetEnabled turns a method on or off and keeps its stored settings (owner, 2026-12-09: the card
// switch), read under the row lock so a settings save made meanwhile is never overwritten.
func (s *PGStore) SetEnabled(ctx context.Context, tid uuid.UUID, id string, enabled bool) (Integration, error) {
	return s.update(ctx, tid, id, enabled, nil)
}

// update saves on/off and the settings; nil settings keeps the stored ones.
func (s *PGStore) update(ctx context.Context, tid uuid.UUID, id string, enabled bool, settings *IntegrationSettings) (Integration, error) {
	var it Integration
	if id == codID && !enabled {
		return it, ErrAlwaysOn
	}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := lockTx(ctx, tx, tid, id, &it); err != nil {
			return err
		}
		if settings == nil {
			cp := it.Settings
			settings = &cp
		}
		// A save that omits billing keeps it while the account is open, as installing again does:
		// an open company account (balance, amount owed, mode) is never lost to a save that did
		// not touch it (owner, 2026-12-01).
		if settings.Billing == nil && accountOpen(it.Settings.Billing) {
			b := *it.Settings.Billing
			settings.Billing = &b
		}
		if !modeChangeAllowed(it.Settings.Billing, settings.Billing) {
			return ErrAccountOpen
		}
		keepAccount(settings.Billing, it.Settings.Billing)
		name := it.Name
		if IsCompany(it.ID) && strings.TrimSpace(settings.CompanyName) != "" {
			name = strings.TrimSpace(settings.CompanyName)
		}
		if it.Kind == "shipping" && enabled {
			candidate := Integration{ID: it.ID, Kind: it.Kind, Name: name, Installed: it.Installed, Enabled: true, Settings: *settings}
			if err := checkCoverage(ctx, tx, tid, candidate); err != nil {
				return err
			}
		}
		raw, _ := json.Marshal(settings)
		_, err := tx.Exec(ctx,
			`UPDATE integrations SET enabled = $1, settings = $2::jsonb, name = $3, updated_at = NOW()
			 WHERE tenant_id = $4 AND id = $5`,
			enabled, string(raw), name, tid, id,
		)
		if err != nil {
			return err
		}
		return getTx(ctx, tx, tid, id, &it)
	})
	return it, err
}

// CoverageError lists the governorates another enabled method already serves, keyed by
// governorate, with the other method's name.
type CoverageError struct{ Taken map[string]string }

func (e *CoverageError) Error() string { return "governorate served by another method" }

func listTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID) ([]Integration, error) {
	rows, err := tx.Query(ctx, `SELECT id, kind, name, installed, enabled, settings, number FROM integrations WHERE tenant_id = $1`, tid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Integration
	for rows.Next() {
		var it Integration
		var raw []byte
		if err := rows.Scan(&it.ID, &it.Kind, &it.Name, &it.Installed, &it.Enabled, &raw, &it.Number); err != nil {
			return nil, err
		}
		if len(raw) > 0 {
			if err := json.Unmarshal(raw, &it.Settings); err != nil {
				return nil, fmt.Errorf("integrations: settings of %s: %w", it.ID, err)
			}
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

// checkCoverage refuses a shipping method that would serve a governorate another enabled
// method already serves.
func checkCoverage(ctx context.Context, tx pgx.Tx, tid uuid.UUID, candidate Integration) error {
	// One coverage change at a time per store: two methods enabled at once for the same
	// governorate would each see the other still off and both pass.
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('integrations-coverage:' || $1::text))`, tid); err != nil {
		return err
	}
	apps, err := listTx(ctx, tx, tid)
	if err != nil {
		return err
	}
	if taken := Conflicts(apps, candidate); len(taken) > 0 {
		return &CoverageError{Taken: taken}
	}
	return nil
}

// IsCompany reports whether a shipping method is a company the merchant added (the first one
// keeps the old id private_company so its orders and account keep working).
func IsCompany(id string) bool {
	return id == "private_company" || strings.HasPrefix(id, "co_")
}

// AddCompany adds a shipping company with a new id, installed and on, with no prices yet (so it
// serves no governorate until the merchant prices it).
func (s *PGStore) AddCompany(ctx context.Context, tid uuid.UUID, name string) (Integration, error) {
	id := "co_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:12]
	settings := IntegrationSettings{CompanyName: name}
	return s.Install(ctx, tid, id, "shipping", name, settings)
}

// ErrOpenShipments is a company that still has orders being prepared or on their way.
var ErrOpenShipments = errors.New("open shipments")

// ErrOpenTransfers is a transfer channel while orders wait for a transfer.
var ErrOpenTransfers = errors.New("open transfers")

// DeleteCompany removes a shipping company the merchant added. Past orders keep its name as
// text; a company with orders still being prepared or on their way is kept.
func (s *PGStore) DeleteCompany(ctx context.Context, tid uuid.UUID, id string) (int, error) {
	open := 0
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if !IsCompany(id) {
			return ErrNotFound
		}
		if err := tx.QueryRow(ctx,
			`SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND carrier = $2 AND delivery_status IN ('processing', 'shipped')`,
			tid, id,
		).Scan(&open); err != nil {
			return err
		}
		if open > 0 {
			return ErrOpenShipments
		}
		var it Integration
		if err := lockTx(ctx, tx, tid, id, &it); err != nil {
			return err
		}
		if accountOpen(it.Settings.Billing) {
			return ErrAccountOpen
		}
		tag, err := tx.Exec(ctx, `DELETE FROM integrations WHERE tenant_id = $1 AND id = $2 AND kind = 'shipping'`, tid, id)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrNotFound
		}
		return nil
	})
	return open, err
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
		if err := lockTx(ctx, tx, tid, id, &it); err != nil {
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
		case a.Kind == EntryAdjust && balance && a.Amount >= 0 && strings.TrimSpace(a.Note) != "":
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
// pickup. A company paid from its collections is not charged here. A negative cost gives back a trip
// that did not happen, or cost less than it was charged. moved says the account itself changed.
func (s *PGStore) Charge(ctx context.Context, tx pgx.Tx, tid uuid.UUID, carrier string, cost money.Piasters) (text string, moved bool, err error) {
	if cost == 0 {
		return "", false, nil
	}
	var it Integration
	err = lockTx(ctx, tx, tid, carrier, &it)
	if errors.Is(err, ErrNotFound) {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	b := it.Settings.Billing
	if b == nil {
		return "", false, nil
	}
	after := money.Piasters(0)
	switch {
	case usesBalance(b.Mode):
		b.Balance -= cost
		after = b.Balance
	case b.Mode == ModePerShipment && b.PayTiming == "at_pickup":
		if cost < 0 {
			return "", false, nil // paid on the spot: the account holds nothing to give back
		}
	case usesOwed(*b):
		b.Owed += cost
		after = b.Owed
	default:
		return "", false, nil
	}
	var kind string
	kind, text = chargeText(*b, it.Name, cost)
	amount, note := cost, ""
	if cost < 0 {
		kind, text, note = EntryAdjust, ". أُعيد "+(-cost).Format()+" في حساب "+it.Name, "تصحيح تكلفة مرتجع"
		if usesBalance(b.Mode) {
			amount = -cost // a correction is written as what it did to the balance or the debt
		}
	}
	if err := saveSettings(ctx, tx, tid, &it); err != nil {
		return "", false, err
	}
	channel := ""
	if kind == EntryPaid {
		channel = b.PayMethod
	}
	if err := addEntry(ctx, tx, tid, carrier, kind, amount, after, channel, "", note, ""); err != nil {
		return "", false, err
	}
	return text, kind != EntryPaid, nil
}

// ListInTx is every app of the store, read inside the caller's transaction (an order is priced
// and saved in one transaction).
func ListInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID) ([]Integration, error) {
	return listTx(ctx, tx, tid)
}
