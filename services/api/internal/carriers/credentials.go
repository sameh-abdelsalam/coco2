package carriers

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/platform/seal"
)

// Sealer encrypts a merchant's company credentials at rest (platform/seal), bound to its store,
// company and environment, so a row copied anywhere else does not open.
type Sealer struct{ s *seal.Sealer }

func NewSealer(appSecret string) (*Sealer, error) {
	s, err := seal.New(appSecret, "koko/carriers/credentials/v1")
	return &Sealer{s}, err
}

func bound(tid uuid.UUID, carrier, env string) []byte {
	return append(append(tid[:], carrier...), "|"+env...)
}

// Seal encrypts the credentials for one store, company and environment.
func (s *Sealer) Seal(tid uuid.UUID, carrier, env string, c Credentials) ([]byte, error) {
	plain, err := json.Marshal(c)
	if err != nil {
		return nil, err
	}
	return s.s.Seal(bound(tid, carrier, env), plain)
}

// Open decrypts what Seal wrote for the same store, company and environment.
func (s *Sealer) Open(tid uuid.UUID, carrier, env string, enc []byte) (Credentials, error) {
	plain, err := s.s.Open(bound(tid, carrier, env), enc)
	if err != nil {
		return nil, err
	}
	var c Credentials
	return c, json.Unmarshal(plain, &c)
}

// Connection is what the dashboard may see of a connected company: never a credential value.
type Connection struct {
	Carrier     string `json:"carrier"`
	Environment string `json:"environment"`
	Status      string `json:"status"`
}

// Store keeps the sealed credentials.
type Store struct {
	pool   *pgxpool.Pool
	sealer *Sealer
}

func NewStore(pool *pgxpool.Pool, sealer *Sealer) *Store { return &Store{pool: pool, sealer: sealer} }

// Save seals and stores a company's credentials after its health check passed.
func (s *Store) Save(ctx context.Context, tid uuid.UUID, carrier, env string, c Credentials) error {
	enc, err := s.sealer.Seal(tid, carrier, env, c)
	if err != nil {
		return err
	}
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO merchant_carrier_credentials (tenant_id, carrier, environment, encrypted_blob, status, last_health_check_at, updated_at)
			VALUES ($1, $2, $3, $4, 'ok', NOW(), NOW())
			ON CONFLICT (tenant_id, carrier, environment) DO UPDATE SET encrypted_blob = EXCLUDED.encrypted_blob,
				status = 'ok', last_health_check_at = NOW(), updated_at = NOW()`, tid, carrier, env, enc)
		return err
	})
}

// Load opens a company's credentials for a server-side call.
func (s *Store) Load(ctx context.Context, tid uuid.UUID, carrier, env string) (Credentials, error) {
	var enc []byte
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT encrypted_blob FROM merchant_carrier_credentials WHERE tenant_id = $1 AND carrier = $2 AND environment = $3`,
			tid, carrier, env).Scan(&enc)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrReconnect
	}
	if err != nil {
		return nil, err
	}
	return s.sealer.Open(tid, carrier, env, enc)
}

// MarkReconnect records that a company refused the stored credentials, and tells the merchant once:
// the next refusals change nothing until the account is connected again. name is the company's.
func (s *Store) MarkReconnect(ctx context.Context, tid uuid.UUID, carrier, name, env string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE merchant_carrier_credentials SET status = 'reconnect_required', last_health_check_at = NOW()
			WHERE tenant_id = $1 AND carrier = $2 AND environment = $3 AND status <> 'reconnect_required'`, tid, carrier, env)
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		return notify.AddInTx(ctx, tx, tid, notify.KindCarrierLink, "توقف الربط مع "+name,
			"رفضت الشركة بيانات الربط، فلا تُنشأ شحنات ولا تتحدث حالاتها حتى تربط الحساب من جديد.", "/shipping/"+carrier, "")
	})
}

// MarkWorking clears a refusal once the company accepts the same credentials again, so a later real
// stop is told too.
func (s *Store) MarkWorking(ctx context.Context, tid uuid.UUID, carrier, env string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE merchant_carrier_credentials SET status = 'ok', last_health_check_at = NOW()
			WHERE tenant_id = $1 AND carrier = $2 AND environment = $3 AND status = 'reconnect_required'`, tid, carrier, env)
		return err
	})
}

// List returns the store's connected companies without any credential value.
func (s *Store) List(ctx context.Context, tid uuid.UUID) ([]Connection, error) {
	out := []Connection{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT carrier, environment, status FROM merchant_carrier_credentials WHERE tenant_id = $1 ORDER BY carrier`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var c Connection
			if err := rows.Scan(&c.Carrier, &c.Environment, &c.Status); err != nil {
				return err
			}
			out = append(out, c)
		}
		return rows.Err()
	})
	return out, err
}

// Disconnect deletes a company's credentials.
func (s *Store) Disconnect(ctx context.Context, tid uuid.UUID, carrier, env string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `DELETE FROM merchant_carrier_credentials WHERE tenant_id = $1 AND carrier = $2 AND environment = $3`, tid, carrier, env)
		return err
	})
}
