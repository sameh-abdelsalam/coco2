package carriers

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/db"
)

// Sealer encrypts a merchant's company credentials at rest (AES-256-GCM, key derived from the
// application secret). Each ciphertext is bound to its store, company and environment, so a row
// copied anywhere else does not open.
type Sealer struct{ aead cipher.AEAD }

func NewSealer(appSecret string) (*Sealer, error) {
	if strings.TrimSpace(appSecret) == "" {
		return nil, errors.New("carriers: application secret is empty")
	}
	key, err := hkdf.Key(sha256.New, []byte(appSecret), nil, "koko/carriers/credentials/v1", 32)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &Sealer{aead: aead}, nil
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
	nonce := make([]byte, s.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return s.aead.Seal(nonce, nonce, plain, bound(tid, carrier, env)), nil
}

// Open decrypts what Seal wrote for the same store, company and environment.
func (s *Sealer) Open(tid uuid.UUID, carrier, env string, enc []byte) (Credentials, error) {
	n := s.aead.NonceSize()
	if len(enc) < n {
		return nil, errors.New("carriers: stored credentials are too short")
	}
	plain, err := s.aead.Open(nil, enc[:n], enc[n:], bound(tid, carrier, env))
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

// MarkReconnect records that a company refused the stored credentials.
func (s *Store) MarkReconnect(ctx context.Context, tid uuid.UUID, carrier, env string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE merchant_carrier_credentials SET status = 'reconnect_required', last_health_check_at = NOW()
			WHERE tenant_id = $1 AND carrier = $2 AND environment = $3`, tid, carrier, env)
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
