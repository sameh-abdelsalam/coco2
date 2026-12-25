package orders

import (
	"fmt"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"coco/services/api/internal/customers"
)

// orderNumberRe is a whole order number typed in the search box (OR-10234); only the OR prefix,
// so a carrier tracking number of the same shape still goes through the search text.
var orderNumberRe = regexp.MustCompile(`^(?i:or)-\d+$`)

// Listing orders: the same tabs and filters the dashboard's orders page sends (orderListQuery in
// orders-list-config.ts); the server filters, so a filter covers every order of the store, not
// only the ones loaded.

const (
	defaultPageSize = 30 // TABLE_PAGE_SIZE in the dashboard (data-table/table-card.ts)
	maxPageSize     = 200
)

// ListParams are the list filters, read from the query string.
type ListParams struct {
	Tab            string // all | waiting_payment | a shown status (action_needed among them)
	Search         string
	Period         string // today | yesterday | last_7_days | this_month | last_30_days | custom
	From, To       time.Time
	PaymentStatus  string
	PaymentMethod  string // cod, or the id of an installed wallet app
	CustomerStatus string // high_delivery | risky | new | duplicate | blocked
	Delivery       string // one delivery status id (new, shipped...), the stored status
	Number         string // one order number (OR-10401), exact
	Review         string // the suspect orders page: waiting | duplicate | done
	Customer       string // a customer's phone: the orders of that number (main or extra)
	Page, Limit    int
}

// ParseListParams reads the filters; an empty value means "all".
func ParseListParams(q url.Values, now time.Time, loc *time.Location) ListParams {
	p := ListParams{
		Tab:            orAll(q.Get("tab")),
		Search:         strings.TrimSpace(q.Get("search")),
		Period:         q.Get("period"),
		PaymentStatus:  orAll(q.Get("paymentStatus")),
		PaymentMethod:  orAll(q.Get("paymentMethod")),
		CustomerStatus: orAll(q.Get("customerStatus")),
		Delivery:       strings.TrimSpace(q.Get("deliveryStatus")),
		Number:         strings.ToUpper(strings.TrimSpace(q.Get("number"))),
		Review:         strings.TrimSpace(q.Get("review")),
		Customer:       customers.NormalizePhone(q.Get("customer")),
		Page:           atoiOr(q.Get("page"), 1),
		Limit:          atoiOr(q.Get("limit"), defaultPageSize),
	}
	p.Page = min(max(p.Page, 1), 100000) // a page past the end is empty, never an overflowed offset
	p.Limit = min(max(p.Limit, 1), maxPageSize)
	p.From, p.To = periodRange(p.Period, q.Get("from"), q.Get("to"), now, loc)
	return p
}

// periodRange returns the [from, to) window of a period, same presets as rangeForPeriod.
// The zero times mean no limit.
func periodRange(period, from, to string, now time.Time, loc *time.Location) (time.Time, time.Time) {
	now = now.In(loc)
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	switch period {
	case "today":
		return day, day.AddDate(0, 0, 1)
	case "yesterday":
		return day.AddDate(0, 0, -1), day
	case "last_7_days":
		return day.AddDate(0, 0, -6), day.AddDate(0, 0, 1)
	case "this_month":
		first := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, loc)
		return first, first.AddDate(0, 1, 0)
	case "last_30_days":
		return day.AddDate(0, 0, -29), day.AddDate(0, 0, 1)
	case "custom":
		f, errF := time.ParseInLocation("2006-01-02", from, loc)
		t, errT := time.ParseInLocation("2006-01-02", to, loc)
		if errF == nil && errT == nil {
			return f, t.AddDate(0, 0, 1)
		}
	}
	return time.Time{}, time.Time{}
}

// whereClause builds the SQL filter of a list; $1 is always the tenant id.
func (p ListParams) whereClause() (string, []any) {
	conds := []string{"tenant_id = $1"}
	args := []any{nil} // $1 is filled by the caller
	add := func(cond string, v any) {
		args = append(args, v)
		conds = append(conds, fmt.Sprintf(cond, len(args)))
	}
	switch p.Review {
	case "":
	case "done":
		conds = append(conds, "review IS NOT NULL AND review->>'state' <> 'waiting'")
	case "duplicate":
		conds = append(conds, "status_view = 'under_review' AND review->>'kind' = 'duplicate'")
	default:
		conds = append(conds, "status_view = 'under_review'")
	}
	switch p.Tab {
	case "all":
		// A held order is on its own page; here only a search for it, or its customer, finds it.
		if p.Review == "" && p.Search == "" && p.Number == "" && p.Customer == "" {
			conds = append(conds, "status_view <> 'under_review'")
		}
	case "waiting_payment":
		conds = append(conds, "waits_for_transfer AND status_view <> 'action_needed'")
	default:
		// An order sits in one tab only, so the tabs add up to «الكل» (third live review, H-5: 33
		// counted for 31 orders): one waiting for a transfer in «انتظار التحويل», unless it has a
		// problem, which always shows in «يحتاج إجراء».
		add("status_view = $%d AND (NOT waits_for_transfer OR status_view = 'action_needed')", p.Tab)
	}
	if p.PaymentStatus != "all" {
		add("payment_status = $%d", p.PaymentStatus)
	}
	switch p.PaymentMethod {
	case "all":
	case "cod":
		conds = append(conds, "payment_plan <> 'wallet' AND payment_method = 'cod'")
	default:
		// A transfer through that wallet, or an order paid on the wallet's name (usesPaymentMethod
		// in orders-list-config.ts).
		add(`(transfer->>'channel' = $%[1]d OR payment_channel =
			(SELECT i.name FROM integrations i WHERE i.tenant_id = o.tenant_id AND i.id = $%[1]d))`, p.PaymentMethod)
	}
	switch p.CustomerStatus {
	case "high_delivery":
		conds = append(conds, "delivery_success_rate >= 90 AND COALESCE(customer_delivered_orders, 0) + COALESCE(customer_refused_orders, 0) > 0") // a new customer defaults to 100
	case "risky":
		conds = append(conds, "delivery_success_rate < 75")
	case "new":
		conds = append(conds, "COALESCE(customer_delivered_orders, 0) + COALESCE(customer_refused_orders, 0) = 0")
	case "duplicate":
		conds = append(conds, isDuplicateSQL)
	case "blocked":
		conds = append(conds, isBlockedSQL)
	}
	if p.Delivery != "" {
		add("delivery_status = $%d", p.Delivery)
	}
	if p.Number != "" {
		add("order_number = $%d", p.Number)
	}
	if p.Customer != "" {
		add("("+digits("customer_phone")+" = $%[1]d OR "+digits("customer_alt_phone")+" = $%[1]d)", p.Customer)
	}
	if s := strings.TrimSpace(p.Search); customers.IsEgyptMobile(s) {
		s = customers.NormalizePhone(s) // +20, 0020, Arabic digits and spaces are the same number
		// A whole mobile number: the phone indexes, not a LIKE over every order (load test
		// 2026-12-08: 1 s a search on a store of 300,000 orders under load).
		// A phone saved with the country code (+20 10...) keeps its 20 in the digits.
		add("(customer_phone_digits IN ($%[1]d, '2' || $%[1]d) OR customer_alt_phone_digits IN ($%[1]d, '2' || $%[1]d))", s)
	} else if orderNumberRe.MatchString(s) {
		add("order_number = $%d", strings.ToUpper(s))
	} else if p.Search != "" {
		// One stored lower-case text of number, name, phone, city and tracking (migration 0055).
		add("search_text LIKE $%d", "%"+escapeLike(strings.ToLower(p.Search))+"%")
	}
	if !p.From.IsZero() {
		add("created_at >= $%d", p.From)
		add("created_at < $%d", p.To)
	}
	return strings.Join(conds, " AND "), args
}

// TabCounts are the counters on the status tabs, over all of the store's orders: the sum of the
// changes a trigger appends to order_tab_counts (migration 0055), never counted.
type TabCounts map[string]int

const tabCountsQuery = `WITH g AS (
		SELECT status_view, waits_for_transfer AS w, SUM(n) AS n
		FROM order_tab_counts WHERE tenant_id = $1 GROUP BY 1, 2)
	SELECT 'all', COALESCE(SUM(n) FILTER (WHERE status_view <> 'under_review'), 0)::int FROM g
	UNION ALL SELECT 'waiting_payment', COALESCE(SUM(n) FILTER (WHERE w AND status_view <> 'action_needed'), 0)::int FROM g
	UNION ALL SELECT status_view, SUM(n)::int FROM g WHERE NOT w OR status_view = 'action_needed' GROUP BY status_view`

// onlyTab is true when the list has no filter but its tab, so its total is that tab's counter.
func (p ListParams) onlyTab() bool {
	return p.Search == "" && p.From.IsZero() && p.PaymentStatus == "all" && p.PaymentMethod == "all" &&
		p.CustomerStatus == "all" && p.Delivery == "" && p.Number == "" && p.Customer == "" && p.Review == ""
}

func orAll(s string) string {
	if s == "" {
		return "all"
	}
	return s
}

func atoiOr(s string, def int) int {
	if n, err := strconv.Atoi(s); err == nil {
		return n
	}
	return def
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}
