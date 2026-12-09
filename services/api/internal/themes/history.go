package themes

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// Design history (owner 2026-12-08): every design the store showed, newest first, each with its own
// preview link; restoring one makes it live (and is itself a new entry).

// HistoryKeep is how many entries a store keeps.
const HistoryKeep = 30

// History labels.
const (
	LabelOriginal = "original" // what the store showed before its first change
	LabelPublish  = "publish"
	LabelRollback = "rollback"
	LabelReset    = "reset"
	LabelRestore  = "restore"
	LabelSave     = "save"
)

// HistoryEntry is one design the store showed.
type HistoryEntry struct {
	ID       string    `json:"id"`
	Label    string    `json:"label"`
	At       time.Time `json:"at"`
	Sections int       `json:"sections"`
	BuiltIn  bool      `json:"builtIn"` // the store's built-in home
	Current  bool      `json:"current"`
	token    string
}

// snapshotLive adds the live design (empty = built-in home) to the history under label, then drops
// entries past HistoryKeep. Called inside the tx that changed the live design.
func snapshotLive(ctx context.Context, tx pgx.Tx, tid uuid.UUID, label string) error {
	_, err := tx.Exec(ctx, `INSERT INTO store_theme_history (tenant_id, label, slug, sections, theme_data, style, trusted, preview_token)
		SELECT t.id, $2, COALESCE(s.slug, ''), COALESCE(s.sections, '{}'), COALESCE(s.theme_data, '{}'), COALESCE(s.style, ''), COALESCE(s.trusted, false), $3
		FROM tenants t LEFT JOIN store_themes s ON s.tenant_id = t.id WHERE t.id = $1`, tid, label, newPreviewToken())
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `DELETE FROM store_theme_history WHERE tenant_id = $1 AND id IN (
		SELECT id FROM store_theme_history WHERE tenant_id = $1 ORDER BY created_at DESC OFFSET $2)`, tid, HistoryKeep)
	return err
}

// beforeChange keeps the design shown before the store's first change as the first entry.
func beforeChange(ctx context.Context, tx pgx.Tx, tid uuid.UUID) error {
	var any bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM store_theme_history WHERE tenant_id = $1)`, tid).Scan(&any); err != nil || any {
		return err
	}
	return snapshotLive(ctx, tx, tid, LabelOriginal)
}

// History lists the store's entries, newest first; the newest is the live design.
func (s *Designs) History(ctx context.Context, tid uuid.UUID) ([]HistoryEntry, error) {
	out := []HistoryEntry{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id, label, created_at, sections, style, preview_token FROM store_theme_history
			WHERE tenant_id = $1 ORDER BY created_at DESC`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var e HistoryEntry
			var id uuid.UUID
			var sections []byte
			var style string
			if err := rows.Scan(&id, &e.Label, &e.At, &sections, &style, &e.token); err != nil {
				return err
			}
			m := map[string]string{}
			_ = json.Unmarshal(sections, &m)
			e.ID, e.Sections, e.BuiltIn = id.String(), len(m), len(m) == 0 && style == ""
			out = append(out, e)
		}
		return rows.Err()
	})
	if len(out) > 0 {
		out[0].Current = true
	}
	return out, err
}

// HistoryPreviewLink opens an entry on the store with its real data.
func (s *Designs) HistoryPreviewLink(ctx context.Context, tid uuid.UUID, storeHost string, e HistoryEntry) string {
	return s.PreviewLink(ctx, tid, storeHost, e.token)
}

// historyByToken is the entry a preview link opens.
func historyByToken(ctx context.Context, tx pgx.Tx, tid uuid.UUID, token string) (Design, error) {
	var d Design
	var sections, data []byte
	var stored string
	err := tx.QueryRow(ctx, `SELECT slug, sections, theme_data, style, trusted, preview_token FROM store_theme_history
		WHERE tenant_id = $1 AND preview_token = $2`, tid, token).Scan(&d.Slug, &sections, &data, &d.Style, &d.Trusted, &stored)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && subtle.ConstantTimeCompare([]byte(stored), []byte(token)) != 1) {
		return d, ErrNoDraft
	}
	d.Sections, d.ThemeData = map[string]string{}, map[string]any{}
	_ = json.Unmarshal(sections, &d.Sections)
	_ = json.Unmarshal(data, &d.ThemeData)
	return d, err
}

// Restore makes a history entry the live design.
func (s *Designs) Restore(ctx context.Context, tid uuid.UUID, id string) error {
	hid, err := uuid.Parse(id)
	if err != nil {
		return ErrNoDraft
	}
	return s.designTx(ctx, tid, func(tx pgx.Tx) error {
		var sections, data []byte
		var slug, style string
		var trusted bool
		err := tx.QueryRow(ctx, `SELECT slug, sections, theme_data, style, trusted FROM store_theme_history WHERE tenant_id = $1 AND id = $2`, tid, hid).
			Scan(&slug, &sections, &data, &style, &trusted)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNoDraft
		}
		if err != nil {
			return err
		}
		if err := s.checkStored(ctx, tid, sections, data, style); err != nil {
			return err
		}
		if err := keepPrevious(ctx, tx, tid); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `INSERT INTO store_themes (tenant_id, slug, sections, theme_data, style, trusted, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, NOW())
			ON CONFLICT (tenant_id) DO UPDATE SET slug = EXCLUDED.slug, sections = EXCLUDED.sections, theme_data = EXCLUDED.theme_data,
				style = EXCLUDED.style, trusted = EXCLUDED.trusted, updated_at = NOW()`, tid, slug, sections, data, style, trusted)
		if err != nil {
			return err
		}
		return snapshotLive(ctx, tx, tid, LabelRestore)
	})
}
