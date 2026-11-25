package main

import (
	"context"
	"database/sql"
)

// sessionTable links a merchant (tenant) to the WhatsApp device stored by whatsmeow.
type sessionTable struct{ db *sql.DB }

func newSessionTable(db *sql.DB) *sessionTable { return &sessionTable{db: db} }

func (s *sessionTable) migrate(ctx context.Context) error {
	_, err := s.db.ExecContext(ctx, `
CREATE TABLE IF NOT EXISTS wa_sessions (
  tenant_id  text PRIMARY KEY,
  jid        text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
)`)
	return err
}

func (s *sessionTable) save(ctx context.Context, tenant, jid string) error {
	_, err := s.db.ExecContext(ctx, `
INSERT INTO wa_sessions (tenant_id, jid) VALUES ($1, $2)
ON CONFLICT (tenant_id) DO UPDATE SET jid = EXCLUDED.jid, updated_at = now()`, tenant, jid)
	return err
}

func (s *sessionTable) remove(ctx context.Context, tenant string) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM wa_sessions WHERE tenant_id = $1`, tenant)
	return err
}

func (s *sessionTable) all(ctx context.Context) (map[string]string, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT tenant_id, jid FROM wa_sessions`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]string{}
	for rows.Next() {
		var t, j string
		if err := rows.Scan(&t, &j); err != nil {
			return nil, err
		}
		out[t] = j
	}
	return out, rows.Err()
}
