package oldlinks

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

const (
	pageSize  = 30
	maxBatch  = 500
	maxLinks  = 50000 // one store
	maxSearch = 200
)

var errTooMany = errors.New("too many old links")

// Link is an address of the store's previous website and the page it opens now.
type Link struct {
	ID        uuid.UUID `json:"id"`
	From      string    `json:"from"`
	To        string    `json:"to"`
	CreatedAt time.Time `json:"createdAt"`
}

// Store reads and writes the old links (tenant tables: every query runs under the store's row security).
type Store struct{ pool *pgxpool.Pool }

func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// Find is the page an old address opens now, or "" when the store saved none, and the query the new
// page keeps: all of it (ad tags, campaign data), but not the parts that named the old page.
func (s *Store) Find(ctx context.Context, tid uuid.UUID, uri string) (target, query string, err error) {
	key, ok := Key(uri)
	if !ok {
		return "", "", nil
	}
	_, query, _ = strings.Cut(uri, "?")
	bare, _, named := strings.Cut(key, "?")
	if named {
		query = onlyTracking(query)
	}
	err = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT target FROM store_old_links WHERE tenant_id = $1 AND path IN ($2, $3)
			ORDER BY path = $2 DESC LIMIT 1`, tid, key, bare).Scan(&target)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", nil
	}
	return target, query, err
}

// pair is one old address and its new page, already checked by Key and Target.
type pair struct{ from, to string }

// save writes the links; an old address saved before moves to its new page.
func (s *Store) save(ctx context.Context, tid uuid.UUID, pairs []pair) error {
	// One address twice in a request: the last one counts (an upsert cannot touch a row twice).
	last := map[string]string{}
	for _, p := range pairs {
		last[p.from] = p.to
	}
	from, to := make([]string, 0, len(last)), make([]string, 0, len(last))
	for f, t := range last {
		from, to = append(from, f), append(to, t)
	}
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('old-links:' || $1::text))`, tid); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO store_old_links (tenant_id, path, target)
			SELECT $1, f, t FROM unnest($2::text[], $3::text[]) AS x(f, t)
			ON CONFLICT (tenant_id, path) DO UPDATE SET target = EXCLUDED.target`, tid, from, to); err != nil {
			return err
		}
		var n int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM store_old_links WHERE tenant_id = $1`, tid).Scan(&n); err != nil {
			return err
		}
		if n > maxLinks {
			return errTooMany
		}
		return nil
	})
}

func (s *Store) list(ctx context.Context, tid uuid.UUID, search string, page int) ([]Link, int, error) {
	out, total := []Link{}, 0
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		const where = ` FROM store_old_links WHERE tenant_id = $1 AND ($2 = '' OR strpos(path, $2) > 0 OR strpos(target, $2) > 0)`
		if err := tx.QueryRow(ctx, `SELECT COUNT(*)`+where, tid, search).Scan(&total); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT id, path, target, created_at`+where+` ORDER BY created_at DESC, path LIMIT $3 OFFSET $4`,
			tid, search, pageSize, (page-1)*pageSize)
		if err != nil {
			return err
		}
		out, err = pgx.AppendRows(out, rows, func(r pgx.CollectableRow) (Link, error) {
			var l Link
			err := r.Scan(&l.ID, &l.From, &l.To, &l.CreatedAt)
			return l, err
		})
		return err
	})
	return out, total, err
}

func (s *Store) remove(ctx context.Context, tid, id uuid.UUID) (bool, error) {
	var n int64
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `DELETE FROM store_old_links WHERE tenant_id = $1 AND id = $2`, tid, id)
		n = tag.RowsAffected()
		return err
	})
	return n > 0, err
}

// Handler serves the old links to the dashboard.
type Handler struct{ store *Store }

func NewHandler(store *Store) *Handler { return &Handler{store: store} }

// Routes: GET and PUT /admin/old-links, DELETE /admin/old-links/{id}.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/old-links", h.list)
	r.Put("/old-links", h.save)
	r.Delete("/old-links/{id}", h.remove)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	page, err := strconv.Atoi(r.URL.Query().Get("page"))
	if err != nil || page < 1 || page > maxLinks {
		page = 1
	}
	search := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("search")))
	if len(search) > maxSearch || !validUTF8(search) || strings.ContainsRune(search, 0) {
		search = ""
	}
	links, total, err := h.store.list(r.Context(), auth.TenantID(r), search, page)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": links, "total": total})
}

func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Links []struct {
			From string `json:"from"`
			To   string `json:"to"`
		} `json:"links"`
	}
	if err := httpx.DecodeJSON(r, &in, 2<<20); err != nil || len(in.Links) == 0 || len(in.Links) > maxBatch {
		httpx.Error(w, http.StatusBadRequest, "bad_request", fmt.Sprintf("أرسل من رابط واحد إلى %d رابط.", maxBatch), nil)
		return
	}
	pairs := make([]pair, 0, len(in.Links))
	for _, l := range in.Links {
		from, ok := Key(l.From)
		if !ok {
			msg := "الرابط القديم غير صالح: " + clip(l.From)
			httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", msg, map[string]string{"from": msg})
			return
		}
		to, ok := Target(l.To)
		if !ok {
			msg := "الصفحة الجديدة يجب أن تكون صفحة من المتجر: " + clip(l.To)
			httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", msg, map[string]string{"to": msg})
			return
		}
		pairs = append(pairs, pair{from, to})
	}
	err := h.store.save(r.Context(), auth.TenantID(r), pairs)
	if errors.Is(err, errTooMany) {
		httpx.Error(w, http.StatusUnprocessableEntity, "too_many", fmt.Sprintf("وصل المتجر إلى الحد الأقصى للروابط القديمة (%d).", maxLinks), nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func clip(s string) string {
	if r := []rune(s); len(r) > 120 {
		return string(r[:120])
	}
	return s
}

func (h *Handler) remove(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err == nil {
		var found bool
		if found, err = h.store.remove(r.Context(), auth.TenantID(r), id); err != nil {
			httpx.Internal(w)
			return
		}
		if found {
			w.WriteHeader(http.StatusNoContent)
			return
		}
	}
	httpx.Error(w, http.StatusNotFound, "not_found", "الرابط غير موجود.", nil)
}
