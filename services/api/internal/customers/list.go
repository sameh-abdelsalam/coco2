package customers

import (
	"fmt"
	"net/url"
	"strconv"
	"strings"
)

// Listing customers page by page with the same tabs and filters as the dashboard's customers
// page (owner, 2026-11-29: big lists on the server). Rules match customers-list-config.ts:
// tiers by delivery rate (trusted 90%+, average 75% to 89%, risky under 75%, no history = 100%),
// blocked by hand or after orderFlow.autoBlockRefusals refusals.

const (
	defaultPageSize = 30 // TABLE_PAGE_SIZE in the dashboard
	maxPageSize     = 200
)

// ListParams are the list filters, read from the query string.
type ListParams struct {
	Tab         string // all | trusted | average | risky | blocked
	Governorate string
	Search      string
	Phone       string // one mobile, main or extra (normalized): the lookups of other screens
	Page, Limit int
}

// Page is one page of customers with the tab counters and the governorates for the filter.
type Page struct {
	Customers    []Customer     `json:"data"`
	Total        int            `json:"total"`
	TabCounts    map[string]int `json:"tabCounts"`
	Governorates []string       `json:"governorates"`
}

// ParseListParams reads the filters; empty values mean "all".
func ParseListParams(q url.Values) ListParams {
	p := ListParams{
		Tab:         q.Get("tab"),
		Governorate: q.Get("governorate"),
		Search:      strings.TrimSpace(q.Get("search")),
		Phone:       NormalizePhone(q.Get("phone")),
		Page:        atoiOr(q.Get("page"), 1),
		Limit:       atoiOr(q.Get("limit"), defaultPageSize),
	}
	if p.Tab == "" {
		p.Tab = "all"
	}
	if p.Governorate == "" {
		p.Governorate = "all"
	}
	p.Page = max(p.Page, 1)
	p.Limit = min(max(p.Limit, 1), maxPageSize)
	return p
}

// rateSQL is the delivery rate in percent, as DeliveryRateOf.
const rateSQL = `(CASE WHEN c.delivered_orders + c.refused_orders = 0 THEN 100
	ELSE round(c.delivered_orders * 100.0 / (c.delivered_orders + c.refused_orders)) END)`

// autoBlockSQL is the store's orderFlow.autoBlockRefusals (0: automatic block off).
const autoBlockSQL = `COALESCE((SELECT (order_flow->>'autoBlockRefusals')::int FROM store_settings WHERE tenant_id = $1), 0)`

// blockedSQL is IsBlocked in SQL.
var blockedSQL = fmt.Sprintf(`(c.blocked OR (%[1]s > 0 AND c.refused_orders >= %[1]s))`, autoBlockSQL)

// tabSQL is the condition of one tab ("" for all).
func tabSQL(tab string) string {
	switch tab {
	case "trusted":
		return rateSQL + " >= 90"
	case "average":
		return rateSQL + " >= 75 AND " + rateSQL + " < 90"
	case "risky":
		return rateSQL + " < 75"
	case "blocked":
		return blockedSQL
	}
	return ""
}

// whereClause builds the filter of the list without the tab; $1 is always the tenant id.
func (p ListParams) whereClause() (string, []any) {
	conds := []string{"c.tenant_id = $1"}
	args := []any{nil}
	add := func(cond string, v any) {
		args = append(args, v)
		conds = append(conds, fmt.Sprintf(cond, len(args)))
	}
	if p.Governorate != "all" {
		add("c.governorate = $%d", p.Governorate)
	}
	if p.Phone != "" {
		add("(regexp_replace(c.phone, '[^0-9]', '', 'g') = $%[1]d OR regexp_replace(c.alt_phone, '[^0-9]', '', 'g') = $%[1]d)", p.Phone)
	}
	if p.Search != "" {
		args = append(args, "%"+escapeLike(strings.ToLower(p.Search))+"%")
		n := len(args)
		digits := NormalizePhone(p.Search)
		phoneCond := ""
		if digits != "" {
			args = append(args, "%"+digits+"%")
			phoneCond = fmt.Sprintf(" OR c.phone LIKE $%[1]d OR c.alt_phone LIKE $%[1]d", len(args))
		}
		conds = append(conds, fmt.Sprintf(`(lower(c.number) LIKE $%[1]d OR lower(c.name) LIKE $%[1]d
			OR lower(c.governorate) LIKE $%[1]d OR lower(c.address) LIKE $%[1]d%[2]s)`, n, phoneCond))
	}
	return strings.Join(conds, " AND "), args
}

func atoiOr(s string, def int) int {
	if n, err := strconv.Atoi(s); err == nil {
		return n
	}
	return def
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\`, `%`, `\%`, `_`, `\_`).Replace(s)
}
