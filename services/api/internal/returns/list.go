package returns

import (
	"context"
	"fmt"
	"net/url"
	"strconv"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
)

// The returns list is filtered, searched, counted, summed and paged here (plan
// PLAN_server_calculations_2026-11-30, phase 4): the dashboard reads one page at a time instead of
// every case of the store.

// AttentionTab is the tab of the cases that wait for the merchant ("تحتاج تدخّلك").
const AttentionTab = "attention"

// ListParams are the returns page's tab, filters, search and page.
type ListParams struct {
	Tab    string // all | attention | a case status
	Type   string // all | refusal | return | exchange
	Money  string // all | a money status
	Fault  string // all | customer | store
	Search string
	Page   int
	Limit  int
}

// ParseListParams reads the list query (the dashboard's returnsListQuery).
func ParseListParams(q url.Values) ListParams {
	p := ListParams{Tab: q.Get("tab"), Type: q.Get("type"), Money: q.Get("money"), Fault: q.Get("fault"),
		Search: strings.TrimSpace(q.Get("search")), Page: atoiOr(q.Get("page"), 1), Limit: atoiOr(q.Get("limit"), 30)}
	for _, v := range []*string{&p.Tab, &p.Type, &p.Money, &p.Fault} {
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

// Summary sums the filtered cases (the page's four tiles).
type Summary struct {
	Shipping        money.Piasters `json:"shipping"`
	CustomerShare   money.Piasters `json:"customerShare"`
	OwedToCustomers money.Piasters `json:"owedToCustomers"`
	OwedByCustomers money.Piasters `json:"owedByCustomers"`
}

// Page is one page of the returns list.
type Page struct {
	Cases     []ReturnCase   `json:"data"`
	Total     int            `json:"total"`
	Page      int            `json:"page"`
	PageSize  int            `json:"pageSize"`
	TabCounts map[string]int `json:"tabCounts"`
	Summary   Summary        `json:"summary"`
}

// AttentionReason is why a case waits for the merchant (returnAttention in lib/attention.ts, and
// the sidebar counter in internal/attention): every case that is not closed.
func AttentionReason(c ReturnCase) string {
	switch {
	case c.MoneyStatus == "refund_pending":
		return "مبلغ مستحق للعميل"
	case c.MoneyStatus == "collect_pending":
		return "مبلغ مستحق على العميل"
	case c.Status == "closed":
		return ""
	case c.Status == "received":
		return "القطع وصلت وفُحصت، والحالة تنتظر الإغلاق"
	case c.Status == "in_transit":
		return "القطع في الطريق، سجّل وصولها عند الاستلام"
	}
	return "القطع ما زالت عند العميل"
}

// whereClause builds the filters without the tab; $1 is the tenant.
func (p ListParams) whereClause() (string, []any) {
	conds := []string{"tenant_id = $1"}
	args := []any{nil}
	add := func(cond string, v any) {
		args = append(args, v)
		conds = append(conds, fmt.Sprintf(cond, len(args)))
	}
	if TypeLabels[p.Type] != "" {
		add("type = $%d", p.Type)
	}
	if MoneyStatusLabels[p.Money] != "" {
		add("money_status = $%d", p.Money)
	}
	if p.Fault == "customer" || p.Fault == "store" {
		add("fault_by = $%d", p.Fault)
	}
	if p.Search != "" {
		args = append(args, "%"+escapeLike(strings.ToLower(p.Search))+"%")
		n := len(args)
		phone := ""
		if d := customers.NormalizePhone(p.Search); d != "" {
			args = append(args, "%"+d+"%")
			phone = fmt.Sprintf(" OR customer_phone LIKE $%d", len(args))
		}
		conds = append(conds, fmt.Sprintf(`(lower(number) LIKE $%[1]d OR lower(order_number) LIKE $%[1]d
			OR lower(customer_name) LIKE $%[1]d%[2]s)`, n, phone))
	}
	return strings.Join(conds, " AND "), args
}

// tabSQL is the condition of a tab ("" for all).
func tabSQL(tab string) string {
	if tab == AttentionTab {
		// Money still owed waits for the merchant even on a closed case.
		return "(status <> 'closed' OR money_status IN ('refund_pending', 'collect_pending'))"
	}
	if StatusLabels[tab] != "" {
		return "status = '" + tab + "'"
	}
	return ""
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

// ListPage returns one page of the store's cases with the tab counters (over all of the store's
// cases, like the orders list) and the sums of the filtered cases.
func (s *Store) ListPage(ctx context.Context, tid uuid.UUID, p ListParams) (Page, error) {
	page := Page{Cases: []ReturnCase{}, Page: p.Page, PageSize: p.Limit, TabCounts: map[string]int{}}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		where, args := p.whereClause()
		args[0] = tid
		// The tab counters cover all of the store's cases (the filters narrow only the total and
		// the sums, which also follow the shown tab), in one pass.
		tab := tabSQL(p.Tab)
		inTab := "true"
		if tab != "" {
			inTab = tab
		}
		var counts struct{ all, attention, awaiting, transit, received, closed int }
		if err := tx.QueryRow(ctx, `SELECT COUNT(*), COUNT(*) FILTER (WHERE status <> 'closed' OR money_status IN ('refund_pending', 'collect_pending')),
				COUNT(*) FILTER (WHERE status = 'awaiting'), COUNT(*) FILTER (WHERE status = 'in_transit'),
				COUNT(*) FILTER (WHERE status = 'received'), COUNT(*) FILTER (WHERE status = 'closed'),
				COUNT(*) FILTER (WHERE `+where+` AND `+inTab+`),
				COALESCE(SUM(shipping_cost_piasters) FILTER (WHERE `+where+` AND `+inTab+`), 0)::bigint,
				COALESCE(SUM(customer_share_piasters) FILTER (WHERE `+where+` AND `+inTab+`), 0)::bigint,
				COALESCE(SUM(GREATEST(paid_by_customer_piasters - customer_share_piasters - surcharge_piasters, 0))
					FILTER (WHERE `+where+` AND `+inTab+` AND money_status = 'refund_pending'), 0)::bigint,
				COALESCE(SUM(GREATEST(customer_share_piasters + surcharge_piasters - paid_by_customer_piasters, 0))
					FILTER (WHERE `+where+` AND `+inTab+` AND money_status = 'collect_pending'), 0)::bigint
			FROM return_cases WHERE tenant_id = $1`, args...).Scan(&counts.all, &counts.attention, &counts.awaiting,
			&counts.transit, &counts.received, &counts.closed, &page.Total, &page.Summary.Shipping,
			&page.Summary.CustomerShare, &page.Summary.OwedToCustomers, &page.Summary.OwedByCustomers); err != nil {
			return err
		}
		page.TabCounts = map[string]int{"all": counts.all, AttentionTab: counts.attention, "awaiting": counts.awaiting,
			"in_transit": counts.transit, "received": counts.received, "closed": counts.closed}
		if tab != "" {
			where += " AND " + tab
		}
		args = append(args, p.Limit, (p.Page-1)*p.Limit)
		list, err := queryCasesTail(ctx, tx, tid, fmt.Sprintf("%s ORDER BY created_at DESC, id LIMIT $%d OFFSET $%d", where, len(args)-1, len(args)), args...)
		if err != nil {
			return err
		}
		for i := range list {
			list[i].AttentionReason = AttentionReason(list[i])
		}
		page.Cases = list
		return nil
	})
	return page, err
}

// ForOrder returns the cases of one order (the return window counts the pieces already returned).
func (s *Store) ForOrder(ctx context.Context, tid uuid.UUID, orderID string) ([]ReturnCase, error) {
	var list []ReturnCase
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		list, err = queryCases(ctx, tx, tid, `tenant_id = $1 AND order_id = coco_uuid($2)`, tid, orderID)
		return err
	})
	return list, err
}
