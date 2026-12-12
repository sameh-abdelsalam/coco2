package damaged

import (
	"context"
	"fmt"
	"net/url"
	"strconv"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
)

// The damaged goods list is filtered, searched, counted, summed and paged here (plan
// PLAN_server_calculations_2026-11-30, phase 4): the dashboard reads one page at a time.

// AttentionTab is the tab of the pieces that wait for a decision ("تحتاج تدخّلك").
const AttentionTab = "attention"

// statuses are the damaged piece statuses, in the order of the page's tabs.
var statuses = []string{"pending", "written_off", "repaired", "to_supplier", "claimed"}

// ListParams are the damaged goods page's tab, source filter, search and page.
type ListParams struct {
	Tab    string // all | attention | a status
	Source string // all | return | warehouse | shipping
	Search string
	Page   int
	Limit  int
}

// ParseListParams reads the list query (the dashboard's damagedListQuery).
func ParseListParams(q url.Values) ListParams {
	p := ListParams{Tab: q.Get("tab"), Source: q.Get("source"), Search: strings.TrimSpace(q.Get("search")),
		Page: atoiOr(q.Get("page"), 1), Limit: atoiOr(q.Get("limit"), 30)}
	if p.Tab == "" {
		p.Tab = "all"
	}
	if p.Source == "" {
		p.Source = "all"
	}
	p.Page = min(max(p.Page, 1), 100000) // (page-1)*limit must never overflow into a negative offset
	p.Limit = min(max(p.Limit, 1), 200)
	return p
}

func atoiOr(s string, def int) int {
	if n, err := strconv.Atoi(s); err == nil {
		return n
	}
	return def
}

// Summary sums the filtered pieces (the page's four tiles).
type Summary struct {
	Loss      money.Piasters `json:"loss"`
	Pieces    int            `json:"pieces"`
	Pending   int            `json:"pending"`
	Recovered int            `json:"recovered"`
}

// Page is one page of the damaged goods list.
type Page struct {
	Items     []Item         `json:"data"`
	Total     int            `json:"total"`
	Page      int            `json:"page"`
	PageSize  int            `json:"pageSize"`
	TabCounts map[string]int `json:"tabCounts"`
	Summary   Summary        `json:"summary"`
}

// AttentionReason is why a piece waits for the merchant (damagedAttention in the dashboard, and
// the sidebar counter in internal/attention).
func AttentionReason(d Item) string {
	if d.Status == "pending" {
		return "بانتظار قرارك في القطعة"
	}
	return ""
}

func (p ListParams) whereClause() (string, []any) {
	conds := []string{"tenant_id = $1"}
	args := []any{nil}
	add := func(cond string, v any) {
		args = append(args, v)
		conds = append(conds, fmt.Sprintf(cond, len(args)))
	}
	if SourceLabels[p.Source] != "" {
		add("source = $%d", p.Source)
	}
	if p.Search != "" {
		add(`(lower(number) LIKE $%[1]d OR lower(product_name) LIKE $%[1]d OR lower(order_number) LIKE $%[1]d)`,
			"%"+escapeLike(strings.ToLower(p.Search))+"%")
	}
	return strings.Join(conds, " AND "), args
}

func tabSQL(tab string) string {
	if tab == AttentionTab {
		return "status = 'pending'"
	}
	if StatusLabels[tab] != "" {
		return "status = '" + tab + "'"
	}
	return ""
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

// ListPage returns one page of the store's damaged pieces, the tab counters over the source filter
// and the search, and the sums of the shown tab.
func (s *Store) ListPage(ctx context.Context, tid uuid.UUID, p ListParams) (Page, error) {
	page := Page{Items: []Item{}, Page: p.Page, PageSize: p.Limit, TabCounts: map[string]int{}}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		where, args := p.whereClause()
		args[0] = tid
		tab := tabSQL(p.Tab)
		inTab := "true"
		if tab != "" {
			inTab = tab
		}
		var all int
		byStatus := make([]int, len(statuses))
		dest := []any{&all, &page.Total, &page.Summary.Loss, &page.Summary.Pieces, &page.Summary.Pending, &page.Summary.Recovered}
		for i := range byStatus {
			dest = append(dest, &byStatus[i])
		}
		if err := tx.QueryRow(ctx, `SELECT COUNT(*), COUNT(*) FILTER (WHERE `+where+` AND `+inTab+`),
				COALESCE(SUM(quantity * unit_cost_piasters) FILTER (WHERE `+where+` AND `+inTab+` AND status NOT IN ('repaired', 'claimed')), 0)::bigint,
				COALESCE(SUM(quantity) FILTER (WHERE `+where+` AND `+inTab+`), 0)::int,
				COUNT(*) FILTER (WHERE `+where+` AND `+inTab+` AND status = 'pending'),
				COUNT(*) FILTER (WHERE `+where+` AND `+inTab+` AND status IN ('repaired', 'claimed')),
				COUNT(*) FILTER (WHERE status = 'pending'), COUNT(*) FILTER (WHERE status = 'written_off'),
				COUNT(*) FILTER (WHERE status = 'repaired'), COUNT(*) FILTER (WHERE status = 'to_supplier'),
				COUNT(*) FILTER (WHERE status = 'claimed')
			FROM damaged_items WHERE tenant_id = $1`, args...).Scan(dest...); err != nil {
			return err
		}
		page.TabCounts["all"], page.TabCounts[AttentionTab] = all, byStatus[0]
		for i, st := range statuses {
			page.TabCounts[st] = byStatus[i]
		}
		if tab != "" {
			where += " AND " + tab
		}
		args = append(args, p.Limit, (p.Page-1)*p.Limit)
		rows, err := tx.Query(ctx, fmt.Sprintf(`SELECT %s FROM damaged_items WHERE %s ORDER BY created_at DESC, id LIMIT $%d OFFSET $%d`,
			columns, where, len(args)-1, len(args)), args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			d, err := scan(rows)
			if err != nil {
				return err
			}
			d.AttentionReason = AttentionReason(d)
			page.Items = append(page.Items, d)
		}
		return rows.Err()
	})
	return page, err
}

// Get returns one damaged piece (the edit page opened from a link).
func (s *Store) Get(ctx context.Context, tid uuid.UUID, id string) (Item, error) {
	var d Item
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		d, err = scan(tx.QueryRow(ctx, `SELECT `+columns+` FROM damaged_items WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, id))
		return err
	})
	return d, err
}
