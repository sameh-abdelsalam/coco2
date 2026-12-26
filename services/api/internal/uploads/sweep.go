package uploads

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
)

// SweepAfter: an upload no record used within this time is deleted (a picked image left unsaved).
const SweepAfter = 48 * time.Hour

// Deleter removes one object (objectstore.Client).
type Deleter interface {
	Delete(ctx context.Context, key string) error
}

// usedSQL finds the image's key in every record that can hold an image address. A row's text form
// is searched, so an address inside any JSON (settings, theme, cart lines) counts.
// shortcut: an image a product dropped after it reached an order is kept only if it was seen in use
// first (used_at); checking order_items too needs an index on it, add it if that case shows up.
const usedSQL = `SELECT
	EXISTS (SELECT 1 FROM products p WHERE p.tenant_id = $1 AND (strpos(p::text, $2) > 0 OR strpos(p::text, $3) > 0)) OR
	EXISTS (SELECT 1 FROM product_variants v WHERE v.tenant_id = $1 AND (strpos(v::text, $2) > 0 OR strpos(v::text, $3) > 0)) OR
	EXISTS (SELECT 1 FROM categories c WHERE c.tenant_id = $1 AND (strpos(c::text, $2) > 0 OR strpos(c::text, $3) > 0)) OR
	EXISTS (SELECT 1 FROM store_settings s WHERE s.tenant_id = $1 AND (strpos(s::text, $2) > 0 OR strpos(s::text, $3) > 0)) OR
	EXISTS (SELECT 1 FROM store_themes t WHERE t.tenant_id = $1 AND (strpos(t::text, $2) > 0 OR strpos(t::text, $3) > 0)) OR
	EXISTS (SELECT 1 FROM store_theme_versions tv WHERE tv.tenant_id = $1 AND (strpos(tv::text, $2) > 0 OR strpos(tv::text, $3) > 0)) OR
	EXISTS (SELECT 1 FROM store_theme_history th WHERE th.tenant_id = $1 AND (strpos(th::text, $2) > 0 OR strpos(th::text, $3) > 0)) OR
	EXISTS (SELECT 1 FROM store_pages sp WHERE sp.tenant_id = $1 AND (strpos(sp::text, $2) > 0 OR strpos(sp::text, $3) > 0)) OR
	EXISTS (SELECT 1 FROM design_requests d WHERE d.tenant_id = $1 AND (strpos(d::text, $2) > 0 OR strpos(d::text, $3) > 0)) OR
	EXISTS (SELECT 1 FROM abandoned_carts a WHERE a.tenant_id = $1 AND (strpos(a::text, $2) > 0 OR strpos(a::text, $3) > 0)) OR
	EXISTS (SELECT 1 FROM storefront_carts f WHERE f.tenant_id = $1 AND (strpos(f::text, $2) > 0 OR strpos(f::text, $3) > 0))`

// Sweep deletes, in every store, the uploads older than SweepAfter that no record uses, and marks
// the used ones so they are never checked again. It returns how many uploads were deleted.
func Sweep(ctx context.Context, pool *pgxpool.Pool, store Deleter, now time.Time) (int, error) {
	rows, err := pool.Query(ctx, `SELECT id FROM tenants`)
	if err != nil {
		return 0, err
	}
	tids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return 0, err
	}
	deleted := 0
	var errs []error
	for _, tid := range tids {
		// Again while there is more: a removed channel leaves its whole chat history to delete.
		for more := true; more; {
			var n int
			var err error
			n, more, err = sweepStore(ctx, pool, store, tid, now)
			deleted += n
			if err != nil {
				errs = append(errs, fmt.Errorf("store %s: %w", tid, err))
				break
			}
		}
	}
	return deleted, errors.Join(errs...)
}

// sweepBatch is how many uploads of one store a pass looks at.
const sweepBatch = 500

// chatFile: a chat's file is named by its message only, so once unmarked it is never searched for.
func chatFile(tid uuid.UUID, key string) bool { return strings.HasPrefix(key, tid.String()+"/chat/") }

// sweepStore looks at one batch; more says another waits (never when a file failed to delete, or the
// same ones would come back for ever).
func sweepStore(ctx context.Context, pool *pgxpool.Pool, store Deleter, tid uuid.UUID, now time.Time) (deleted int, more bool, err error) {
	type upload struct{ key, thumb string }
	var gone []upload
	seen := 0
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT key, thumb_key FROM uploaded_images
			WHERE tenant_id = $1 AND used_at IS NULL AND created_at < $2 ORDER BY created_at LIMIT $3`, tid, now.Add(-SweepAfter), sweepBatch)
		if err != nil {
			return err
		}
		var all []upload
		for rows.Next() {
			var u upload
			if err := rows.Scan(&u.key, &u.thumb); err != nil {
				rows.Close()
				return err
			}
			all = append(all, u)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		seen = len(all)
		for _, u := range all {
			if chatFile(tid, u.key) {
				gone = append(gone, u)
				continue
			}
			var used bool
			if err := tx.QueryRow(ctx, usedSQL, tid, u.key, u.thumb).Scan(&used); err != nil {
				return err
			}
			if used {
				if _, err := tx.Exec(ctx, `UPDATE uploaded_images SET used_at = $3 WHERE tenant_id = $1 AND key = $2`, tid, u.key, now); err != nil {
					return err
				}
				continue
			}
			gone = append(gone, u)
		}
		return nil
	})
	if err != nil {
		return 0, false, err
	}
	for _, u := range gone {
		// Recheck right before deleting: a product saved with this image after the first
		// check (the sweep walks up to 500 uploads) must keep its picture.
		var used bool
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			if chatFile(tid, u.key) {
				return nil
			}
			if err := tx.QueryRow(ctx, usedSQL, tid, u.key, u.thumb).Scan(&used); err != nil {
				return err
			}
			if used {
				_, err := tx.Exec(ctx, `UPDATE uploaded_images SET used_at = $3 WHERE tenant_id = $1 AND key = $2`, tid, u.key, now)
				return err
			}
			return nil
		}); err != nil {
			return deleted, false, err
		}
		if used {
			continue
		}
		// The files first: a row whose files failed to delete stays, and the next sweep tries again.
		if store.Delete(ctx, u.key) != nil || store.Delete(ctx, u.thumb) != nil {
			continue
		}
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `DELETE FROM uploaded_images WHERE tenant_id = $1 AND key = $2 AND used_at IS NULL`, tid, u.key)
			return err
		}); err != nil {
			return deleted, false, err
		}
		deleted++
	}
	return deleted, seen == sweepBatch && deleted == len(gone), nil
}
