package orders

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/customers"
)

// Order flags (owner, 2026-11-28): another order from the same mobile within a day (a likely
// duplicate), and a blocked customer (any of their numbers against either number of the order).
// Same rules as orderFlags in the dashboard (src/lib/order-flags.ts), computed here so a list
// filter covers every order of the store and not only the ones on screen.

// Flags are the warnings of one order; empty fields mean no warning.
type Flags struct {
	DuplicateOf []string `json:"duplicateOf,omitempty"`
	Blocked     string   `json:"blocked,omitempty"`
}

// digits is the stored digits column of a phone column (migration 0054), so stored numbers compare
// like NormalizePhone and the comparison can use its index under row-level security.
func digits(col string) string { return col + "_digits" }

// duplicateJoin joins o2 = the other counted orders of the same mobile within a day of o. An exchange's
// replacement order was made by the store itself, so it repeats nothing.
var duplicateJoin = fmt.Sprintf(`o2.tenant_id = o.tenant_id AND o2.id <> o.id
	AND o2.delivery_status <> 'cancelled_before_ship' AND o.delivery_status <> 'cancelled_before_ship'
	AND %s = %s AND o2.created_at BETWEEN o.created_at - interval '1 day' AND o.created_at + interval '1 day'
	AND NOT EXISTS (SELECT 1 FROM return_cases rc WHERE rc.exchange_order_id IN (o.id, o2.id))`,
	digits("o2.customer_phone"), digits("o.customer_phone"))

// phoneCustomers are the blocked customers with either number of o (main or extra, against the
// order's two numbers), found through the phone indexes and the tier kept on the row (migration
// 0047; load test 2026-11-30: the old join rated every customer of the store, 12 s on a big one).
// COALESCE keeps the tier index out: with it each order read every blocked customer of the store
// instead of its own two numbers (load test 2026-12-25: the largest share of the database's time).
var phoneCustomers = fmt.Sprintf(`(SELECT c.phone, c.blocked, c.blocked_reason, c.refused_orders FROM customers c
		WHERE c.tenant_id = o.tenant_id AND COALESCE(c.tier, '') = 'blocked' AND %[1]s IN (%[3]s, NULLIF(%[4]s, ''))
	UNION
	SELECT c.phone, c.blocked, c.blocked_reason, c.refused_orders FROM customers c
		WHERE c.tenant_id = o.tenant_id AND COALESCE(c.tier, '') = 'blocked' AND c.alt_phone_digits <> '' AND %[2]s IN (%[3]s, NULLIF(%[4]s, '')))`, digits("c.phone"), digits("c.alt_phone"), digits("o.customer_phone"), digits("o.customer_alt_phone"))

// Conditions of the list filters (customer status), on the orders table aliased as o.
var (
	isDuplicateSQL = `EXISTS (SELECT 1 FROM orders o2 WHERE ` + duplicateJoin + `)`
	// isBlockedSQL matches each order's numbers against the numbers of the store's blocked customers
	// (an uncorrelated subquery the planner hashes, over the stored tier). $1 is the tenant, as in
	// every orders list filter.
	isBlockedSQL = `(` + digits("o.customer_phone") + ` IN (SELECT p FROM ` + blockedPhones + ` b)
		OR NULLIF(` + digits("o.customer_alt_phone") + `, '') IN (SELECT p FROM ` + blockedPhones + ` b))`
)

// loadFlags returns the flags of the given orders that have one, by order id.
func loadFlags(ctx context.Context, tx pgx.Tx, tid uuid.UUID, ids []string) (map[string]Flags, error) {
	out := map[string]Flags{}
	if len(ids) == 0 {
		return out, nil
	}
	// The first duplicates are the warning; a flood of orders from one number must not build an
	// unbounded array for every listed order.
	rows, err := tx.Query(ctx, `SELECT o.id::text, d.numbers FROM orders o
		CROSS JOIN LATERAL (SELECT array_agg(n.order_number ORDER BY n.created_at) AS numbers FROM (
			SELECT o2.order_number, o2.created_at FROM orders o2 WHERE `+duplicateJoin+`
			ORDER BY o2.created_at LIMIT 20) n) d
		WHERE o.tenant_id = $1 AND o.id = ANY(coco_uuids($2)) AND d.numbers IS NOT NULL`, tid, ids)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var id string
		var numbers []string
		if err := rows.Scan(&id, &numbers); err != nil {
			rows.Close()
			return nil, err
		}
		out[id] = Flags{DuplicateOf: numbers}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	rows, err = tx.Query(ctx, `SELECT DISTINCT ON (o.id) o.id::text, c.blocked, c.blocked_reason, c.refused_orders
		FROM orders o CROSS JOIN LATERAL `+phoneCustomers+` c
		WHERE o.tenant_id = $1 AND o.id = ANY(coco_uuids($2)) ORDER BY o.id, c.blocked DESC`, tid, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var c customers.Customer
		if err := rows.Scan(&id, &c.Blocked, &c.BlockedReason, &c.RefusedOrders); err != nil {
			return nil, err
		}
		f := out[id]
		f.Blocked = customers.BlockedText(c)
		out[id] = f
	}
	return out, rows.Err()
}

// blockedPhones are the numbers (main and extra) of the store's blocked customers.
var blockedPhones = `(SELECT unnest(ARRAY[` + digits("c.phone") + `, NULLIF(` + digits("c.alt_phone") + `, '')]) AS p
	FROM customers c WHERE c.tenant_id = $1 AND c.tier = 'blocked')`
