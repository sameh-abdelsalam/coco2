package uploads

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

type deleted struct{ keys []string }

func (d *deleted) Delete(_ context.Context, key string) error {
	d.keys = append(d.keys, key)
	return nil
}

// An image a record holds is kept for ever; one never saved is deleted after SweepAfter.
func TestSweepKeepsSavedImages(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	s := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+s, "img-"+s, "المالك", "", "img-"+s+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	old := time.Now().Add(-3 * 24 * time.Hour)
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		for _, k := range []string{"saved", "left", "fresh"} {
			at := old
			if k == "fresh" {
				at = time.Now()
			}
			if _, err := tx.Exec(ctx, `INSERT INTO uploaded_images (tenant_id, key, thumb_key, created_at) VALUES ($1, $2, $3, $4)`,
				tid, tid.String()+"/"+k+"-l.webp", tid.String()+"/"+k+"-s.webp", at); err != nil {
				return err
			}
		}
		// A removed channel's chat files: more than one batch.
		if _, err := tx.Exec(ctx, `INSERT INTO uploaded_images (tenant_id, key, thumb_key, created_at)
			SELECT $1, k, k, $3 FROM (SELECT $2 || '/chat/left-' || g || '.ogg' AS k FROM generate_series(1, 501) g) f`, tid, tid.String(), old); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO categories (tenant_id, name, slug, image) VALUES ($1, 'تصنيف', 'cat', $2)`,
			tid, "https://img.example/"+tid.String()+"/saved-l.webp")
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	d := &deleted{}
	n, err := Sweep(ctx, pool, d, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if n < 502 || len(d.keys) < 504 {
		t.Fatalf("deleted %d, files %v", n, d.keys)
	}
	for _, k := range d.keys {
		if strings.HasPrefix(k, tid.String()) && !strings.Contains(k, "/left-") {
			t.Fatalf("deleted a kept image: %s", k)
		}
	}
	var used, left, fresh int
	_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT
			COUNT(*) FILTER (WHERE key LIKE '%saved%' AND used_at IS NOT NULL),
			COUNT(*) FILTER (WHERE key LIKE '%left%'),
			COUNT(*) FILTER (WHERE key LIKE '%fresh%' AND used_at IS NULL)
			FROM uploaded_images WHERE tenant_id = $1`, tid).Scan(&used, &left, &fresh)
	})
	if used != 1 || left != 0 || fresh != 1 {
		t.Fatalf("saved marked used=%d, left rows=%d, fresh waiting=%d", used, left, fresh)
	}
}
