package orders

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/customers"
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

// digits keeps the digits of a phone column, so stored numbers compare like NormalizePhone.
func digits(col string) string { return fmt.Sprintf(`regexp_replace(%s, '[^0-9]', '', 'g')`, col) }

// autoBlockSQL is the store's orderFlow.autoBlockRefusals (0 when not set: automatic block off).
const autoBlockSQL = `COALESCE((SELECT (order_flow->>'autoBlockRefusals')::int FROM store_settings WHERE tenant_id = $1), 0)`

// duplicateJoin joins o2 = the other counted orders of the same mobile within a day of o.
var duplicateJoin = fmt.Sprintf(`o2.tenant_id = o.tenant_id AND o2.id <> o.id
	AND o2.delivery_status <> 'cancelled_before_ship' AND o.delivery_status <> 'cancelled_before_ship'
	AND %s = %s AND o2.created_at BETWEEN o.created_at - interval '1 day' AND o.created_at + interval '1 day'`,
	digits("o2.customer_phone"), digits("o.customer_phone"))

// blockedJoin joins c = a blocked customer that has either number of o.
var blockedJoin = fmt.Sprintf(`c.tenant_id = o.tenant_id
	AND (c.blocked OR (%[1]s > 0 AND c.refused_orders >= %[1]s))
	AND (%[2]s IN (%[4]s, NULLIF(%[5]s, '')) OR (c.alt_phone <> '' AND %[3]s IN (%[4]s, NULLIF(%[5]s, ''))))`,
	autoBlockSQL, digits("c.phone"), digits("c.alt_phone"), digits("o.customer_phone"), digits("o.customer_alt_phone"))

// Conditions of the list filters (customer status), on the orders table aliased as o.
var (
	isDuplicateSQL = `EXISTS (SELECT 1 FROM orders o2 WHERE ` + duplicateJoin + `)`
	isBlockedSQL   = `EXISTS (SELECT 1 FROM customers c WHERE ` + blockedJoin + `)`
)

// loadFlags returns the flags of the given orders that have one, by order id.
func loadFlags(ctx context.Context, tx pgx.Tx, tid uuid.UUID, ids []string) (map[string]Flags, error) {
	out := map[string]Flags{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := tx.Query(ctx, `SELECT o.id::text, array_agg(o2.order_number ORDER BY o2.created_at)
		FROM orders o JOIN orders o2 ON `+duplicateJoin+`
		WHERE o.tenant_id = $1 AND o.id::text = ANY($2) GROUP BY o.id`, tid, ids)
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
		FROM orders o JOIN customers c ON `+blockedJoin+`
		WHERE o.tenant_id = $1 AND o.id::text = ANY($2) ORDER BY o.id, c.blocked DESC`, tid, ids)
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
