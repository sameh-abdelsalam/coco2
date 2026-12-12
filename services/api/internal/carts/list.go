package carts

import (
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/platform/egypt"
)

// Listing abandoned carts page by page (owner, 2026-11-29: big lists on the server), with the
// same tabs, period and search as the dashboard's abandoned carts page. The period is on the
// date the cart was registered, like the report (Stats).

const (
	defaultPageSize = 30 // TABLE_PAGE_SIZE in the dashboard
	maxPageSize     = 200
)

// ListParams are the list filters, read from the query string.
type ListParams struct {
	Tab         string    // all | attention | abandoned | recovered_self | recovered_whatsapp
	From, To    time.Time // registered in [From, To); zero = no limit
	Search      string
	Page, Limit int
}

// Page is one page of carts with the tab counters of the period.
type Page struct {
	Carts     []Cart         `json:"data"`
	Total     int            `json:"total"`
	TabCounts map[string]int `json:"tabCounts"`
}

// ParseListParams reads the filters; `from` and `to` are inclusive Cairo dates (YYYY-MM-DD),
// the same days Stats reports on.
func ParseListParams(q url.Values) ListParams {
	p := ListParams{Tab: q.Get("tab"), Search: strings.TrimSpace(q.Get("search")), Page: atoiOr(q.Get("page"), 1), Limit: atoiOr(q.Get("limit"), defaultPageSize)}
	if p.Tab == "" {
		p.Tab = "all"
	}
	if f, err := time.ParseInLocation("2006-01-02", q.Get("from"), egypt.Cairo); err == nil {
		p.From = f
		p.To = f.AddDate(0, 0, 1)
		if t, err := time.ParseInLocation("2006-01-02", q.Get("to"), egypt.Cairo); err == nil && !t.Before(f) {
			p.To = t.AddDate(0, 0, 1)
		}
	}
	p.Page = min(max(p.Page, 1), 100000) // an offset past any real list, never an overflow
	p.Limit = min(max(p.Limit, 1), maxPageSize)
	return p
}

// periodWhere is the period and search filter; $1 is always the tenant id.
func (p ListParams) periodWhere() (string, []any) {
	conds := []string{"tenant_id = $1"}
	args := []any{nil}
	add := func(cond string, v any) {
		args = append(args, v)
		conds = append(conds, fmt.Sprintf(cond, len(args)))
	}
	if !p.From.IsZero() {
		add("created_at >= $%d", p.From)
		add("created_at < $%d", p.To)
	}
	if p.Search != "" {
		args = append(args, "%"+escapeLike(strings.ToLower(p.Search))+"%")
		n := len(args)
		cond := fmt.Sprintf("lower(number) LIKE $%[1]d OR lower(customer_name) LIKE $%[1]d", n)
		// Carts keep normalized phones, so the phone condition takes the search's digits the way
		// every phone path does, Arabic-Indic ones included (customers.NormalizePhone).
		if digits := customers.NormalizePhone(p.Search); digits != "" {
			args = append(args, "%"+digits+"%")
			cond += fmt.Sprintf(" OR phone LIKE $%d", len(args))
		}
		conds = append(conds, "("+cond+")")
	}
	return strings.Join(conds, " AND "), args
}

// tabSQL is the condition of one tab ("" for all); attention is a cart still abandoned.
func tabSQL(tab string) string {
	switch tab {
	case "attention", "abandoned":
		return "status = 'abandoned'"
	case "recovered_self", "recovered_whatsapp":
		return "status = '" + tab + "'"
	}
	return ""
}

// orderSQL lists carts still waiting by follow-up score (worth a call first), the rest by activity.
func (p ListParams) orderSQL() string {
	if p.Tab == "attention" || p.Tab == "abandoned" {
		return "score DESC, last_activity DESC, id"
	}
	return "last_activity DESC, id"
}

// escapeLike escapes a LIKE pattern's specials, backslash first, so the search text matches itself.
func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

func atoiOr(s string, def int) int {
	if n, err := strconv.Atoi(s); err == nil {
		return n
	}
	return def
}
