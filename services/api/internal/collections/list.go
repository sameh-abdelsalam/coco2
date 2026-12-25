package collections

import (
	"context"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
)

// The collections list is filtered, searched, counted, summed and paged here (plan
// PLAN_server_calculations_2026-11-30, phase 4): the dashboard reads one page at a time.

// AttentionTab is the tab of the amounts that wait for the merchant ("تحتاج تدخّلك").
const AttentionTab = "attention"

// statuses are the collection statuses, in the order of the page's tabs.
var statuses = []string{"out_for_delivery", "held", "remitted", "short"}

// ListParams are the collections page's tab, filters, search and page.
type ListParams struct {
	Tab    string // all | attention | a status
	Holder string // all | a holder's name
	Type   string // all | company | courier
	Search string
	Page   int
	Limit  int
}

// ParseListParams reads the list query (the dashboard's collectionsListQuery).
func ParseListParams(q url.Values) ListParams {
	p := ListParams{Tab: q.Get("tab"), Holder: q.Get("holder"), Type: q.Get("type"), Search: strings.TrimSpace(q.Get("search")),
		Page: atoiOr(q.Get("page"), 1), Limit: atoiOr(q.Get("limit"), 30)}
	for _, v := range []*string{&p.Tab, &p.Holder, &p.Type} {
		if *v == "" {
			*v = "all"
		}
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

// Tile is one of the page's summary tiles: the net amount and how many orders.
type Tile struct {
	Amount money.Piasters `json:"amount"`
	Count  int            `json:"count"`
}

// Summary is the page's four tiles, over all of the store's amounts (what it waits for).
type Summary struct {
	HeldCompanies     Tile `json:"heldCompanies"`
	HeldCouriers      Tile `json:"heldCouriers"`
	NotCollected      Tile `json:"notCollected"`
	RemittedThisMonth Tile `json:"remittedThisMonth"`
}

// Page is one page of the collections list.
type Page struct {
	Items     []CollectionItem `json:"data"`
	Total     int              `json:"total"`
	Page      int              `json:"page"`
	PageSize  int              `json:"pageSize"`
	TabCounts map[string]int   `json:"tabCounts"`
	Summary   Summary          `json:"summary"`
	// Holders are the companies and couriers the store has amounts with (the holder filter).
	Holders []string `json:"holders"`
}

// AttentionReason is why an amount waits for the merchant (collectionAttention in the dashboard,
// and the sidebar counter in internal/attention).
func AttentionReason(c CollectionItem) string {
	switch c.Status {
	case "held":
		return "حصّله " + c.Holder + " ولم يورّده بعد"
	case "short":
		return "وصل ناقصًا " + c.ShortAmount.Format() + "، قيد المطالبة مع " + c.Holder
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
	if p.Holder != "all" {
		add("holder = $%d", p.Holder)
	}
	if p.Type == "company" || p.Type == "courier" {
		add("holder_type = $%d", p.Type)
	}
	if p.Search != "" {
		add(`(lower(remittance_number) LIKE $%[1]d OR lower(order_number) LIKE $%[1]d OR lower(customer_name) LIKE $%[1]d)`,
			"%"+escapeLike(strings.ToLower(p.Search))+"%")
	}
	return strings.Join(conds, " AND "), args
}

func tabSQL(tab string) string {
	if tab == AttentionTab {
		return "status IN ('held', 'short')"
	}
	for _, s := range statuses {
		if s == tab {
			return "status = '" + s + "'"
		}
	}
	return ""
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

const itemColumns = `id::text, COALESCE(order_id::text, ''), order_number, customer_name, holder, holder_type,
	amount_piasters, fees_piasters, status, collected_at, remitted_at, remittance_ref, short_amount_piasters, remittance_number`

// ListPage returns one page of the store's amounts, the tab counters over the filters, the four
// tiles over everything, and the holders for the filter.
func (s *PGStore) ListPage(ctx context.Context, tid uuid.UUID, p ListParams, now time.Time) (Page, error) {
	page := Page{Items: []CollectionItem{}, Page: p.Page, PageSize: p.Limit, TabCounts: map[string]int{}, Holders: []string{}}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		where, args := p.whereClause()
		args[0] = tid
		tab := tabSQL(p.Tab)
		inTab := "true"
		if tab != "" {
			inTab = tab
		}
		var all, attention, total int
		byStatus := make([]int, len(statuses))
		dest := []any{&all, &attention, &total}
		for i := range byStatus {
			dest = append(dest, &byStatus[i])
		}
		if err := tx.QueryRow(ctx, `SELECT COUNT(*), COUNT(*) FILTER (WHERE status IN ('held', 'short')), COUNT(*) FILTER (WHERE `+where+` AND `+inTab+`),
				COUNT(*) FILTER (WHERE status = 'out_for_delivery'), COUNT(*) FILTER (WHERE status = 'held'),
				COUNT(*) FILTER (WHERE status = 'remitted'), COUNT(*) FILTER (WHERE status = 'short')
			FROM collections WHERE tenant_id = $1`, args...).Scan(dest...); err != nil {
			return err
		}
		page.Total = total
		page.TabCounts["all"], page.TabCounts[AttentionTab] = all, attention
		for i, st := range statuses {
			page.TabCounts[st] = byStatus[i]
		}

		monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()).Format("2006-01-02")
		sm := &page.Summary
		if err := tx.QueryRow(ctx, `SELECT
				COALESCE(SUM(amount_piasters - fees_piasters) FILTER (WHERE status = 'held' AND holder_type = 'company'), 0)::bigint,
				COUNT(*) FILTER (WHERE status = 'held' AND holder_type = 'company'),
				COALESCE(SUM(amount_piasters - fees_piasters) FILTER (WHERE status = 'held' AND holder_type = 'courier'), 0)::bigint,
				COUNT(*) FILTER (WHERE status = 'held' AND holder_type = 'courier'),
				COALESCE(SUM(amount_piasters - fees_piasters) FILTER (WHERE status = 'out_for_delivery'), 0)::bigint,
				COUNT(*) FILTER (WHERE status = 'out_for_delivery'),
				-- A short remittance did arrive, less its missing part (read apart, so the rest stays on the index).
				COALESCE(SUM(amount_piasters - fees_piasters) FILTER (WHERE status IN ('remitted', 'short') AND remitted_at >= $2), 0)::bigint
					- (SELECT COALESCE(SUM(short_amount_piasters), 0)::bigint FROM collections WHERE tenant_id = $1 AND status = 'short' AND remitted_at >= $2),
				COUNT(*) FILTER (WHERE status IN ('remitted', 'short') AND remitted_at >= $2)
			FROM collections WHERE tenant_id = $1`, tid, monthStart).Scan(&sm.HeldCompanies.Amount, &sm.HeldCompanies.Count,
			&sm.HeldCouriers.Amount, &sm.HeldCouriers.Count, &sm.NotCollected.Amount, &sm.NotCollected.Count,
			&sm.RemittedThisMonth.Amount, &sm.RemittedThisMonth.Count); err != nil {
			return err
		}

		holders, err := tx.Query(ctx, `SELECT DISTINCT holder FROM collections WHERE tenant_id = $1 AND holder <> '' ORDER BY 1`, tid)
		if err != nil {
			return err
		}
		for holders.Next() {
			var h string
			if err := holders.Scan(&h); err != nil {
				holders.Close()
				return err
			}
			page.Holders = append(page.Holders, h)
		}
		holders.Close()
		if err := holders.Err(); err != nil {
			return err
		}

		if tab != "" {
			where += " AND " + tab
		}
		args = append(args, p.Limit, (p.Page-1)*p.Limit)
		rows, err := tx.Query(ctx, fmt.Sprintf(`SELECT %s FROM collections WHERE %s ORDER BY created_at DESC, id LIMIT $%d OFFSET $%d`,
			itemColumns, where, len(args)-1, len(args)), args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var c CollectionItem
			if err := rows.Scan(&c.ID, &c.OrderID, &c.OrderNumber, &c.CustomerName, &c.Holder, &c.HolderType,
				&c.Amount, &c.Fees, &c.Status, &c.CollectedAt, &c.RemittedAt, &c.RemittanceRef, &c.ShortAmount, &c.RemittanceNumber); err != nil {
				return err
			}
			c.AttentionReason = AttentionReason(c)
			page.Items = append(page.Items, c)
		}
		return rows.Err()
	})
	return page, err
}
