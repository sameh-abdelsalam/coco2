package returns

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/orders"
)

// Reading and writing cases inside the caller's tenant transaction.

// ErrNotFound is returned when a case does not exist for this store.
var ErrNotFound = errors.New("هذه الحالة غير موجودة. ربما حُذفت.")

const caseColumns = `id::text, type, COALESCE(order_id::text, ''), order_number, customer_name, customer_phone, governorate,
	fault_by, reason, shipping_cost_piasters, customer_share_piasters, paid_by_customer_piasters, status, money_status,
	case_date, notes, surcharge_piasters, return_tracking, carried_to_order, received,
	COALESCE(exchange_order_id::text, ''), exchange_order_number, number, charged_carrier, charged_piasters`

func scanCase(row pgx.Row) (ReturnCase, error) {
	var c ReturnCase
	err := row.Scan(&c.ID, &c.Type, &c.OrderID, &c.OrderNumber, &c.CustomerName, &c.CustomerPhone, &c.Governorate,
		&c.FaultBy, &c.Reason, &c.ShippingCost, &c.CustomerShare, &c.PaidByCustomer, &c.Status, &c.MoneyStatus,
		&c.Date, &c.Notes, &c.Surcharge, &c.ReturnTracking, &c.CarriedToOrder, &c.Received,
		&c.ExchangeOrderID, &c.ExchangeOrderNumber, &c.Number, &c.ChargedCarrier, &c.Charged)
	if errors.Is(err, pgx.ErrNoRows) {
		return c, ErrNotFound
	}
	return c, err
}

func loadItems(ctx context.Context, tx pgx.Tx, tid uuid.UUID, list []ReturnCase) error {
	if len(list) == 0 {
		return nil
	}
	ids := make([]string, len(list))
	byID := map[string]*ReturnCase{}
	for i := range list {
		ids[i] = list[i].ID
		byID[list[i].ID] = &list[i]
		list[i].Items = []ReturnItem{}
	}
	rows, err := tx.Query(ctx, `SELECT return_case_id::text, name, variant, quantity, unit_price_piasters, condition
		FROM return_items WHERE tenant_id = $1 AND return_case_id = ANY(coco_uuids($2)) ORDER BY return_case_id, position`, tid, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var cid string
		var it ReturnItem
		if err := rows.Scan(&cid, &it.Name, &it.Variant, &it.Quantity, &it.UnitPrice, &it.Condition); err != nil {
			return err
		}
		byID[cid].Items = append(byID[cid].Items, it)
	}
	return rows.Err()
}

func queryCases(ctx context.Context, tx pgx.Tx, tid uuid.UUID, where string, args ...any) ([]ReturnCase, error) {
	return queryCasesTail(ctx, tx, tid, where+" ORDER BY created_at DESC", args...)
}

// queryCasesTail reads cases matching a condition followed by its own order and limit.
func queryCasesTail(ctx context.Context, tx pgx.Tx, tid uuid.UUID, whereAndTail string, args ...any) ([]ReturnCase, error) {
	rows, err := tx.Query(ctx, `SELECT `+caseColumns+` FROM return_cases WHERE `+whereAndTail, args...)
	if err != nil {
		return nil, err
	}
	list := []ReturnCase{}
	for rows.Next() {
		c, err := scanCase(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		list = append(list, c)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return list, loadItems(ctx, tx, tid, list)
}

func loadCase(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string) (ReturnCase, error) {
	c, err := scanCase(tx.QueryRow(ctx, `SELECT `+caseColumns+` FROM return_cases WHERE tenant_id = $1 AND id = coco_uuid($2) FOR UPDATE`, tid, id))
	if err != nil {
		return c, err
	}
	list := []ReturnCase{c}
	err = loadItems(ctx, tx, tid, list)
	return list[0], err
}

func nullUUID(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func insertCase(ctx context.Context, tx pgx.Tx, tid uuid.UUID, c ReturnCase) (string, error) {
	var id string
	number := "" // given by the database: RF-, RT- or EX- by type (migration 0021)
	err := tx.QueryRow(ctx, `INSERT INTO return_cases (number, tenant_id, type, order_id, order_number, customer_name, customer_phone,
		governorate, fault_by, reason, shipping_cost_piasters, customer_share_piasters, paid_by_customer_piasters,
		surcharge_piasters, status, money_status, case_date, notes, return_tracking, carried_to_order, received,
		exchange_order_id, exchange_order_number)
		VALUES ($23,$1,$2,$3::uuid,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::uuid,$22) RETURNING id::text`,
		tid, c.Type, nullUUID(c.OrderID), c.OrderNumber, c.CustomerName, c.CustomerPhone, c.Governorate, c.FaultBy, c.Reason,
		c.ShippingCost, c.CustomerShare, c.PaidByCustomer, c.Surcharge, c.Status, c.MoneyStatus, c.Date, c.Notes,
		c.ReturnTracking, c.CarriedToOrder, c.Received, nullUUID(c.ExchangeOrderID), c.ExchangeOrderNumber, number).Scan(&id)
	if err != nil {
		return "", err
	}
	return id, replaceItems(ctx, tx, tid, id, c.Items)
}

func updateCase(ctx context.Context, tx pgx.Tx, tid uuid.UUID, c ReturnCase) error {
	_, err := tx.Exec(ctx, `UPDATE return_cases SET type=$3, fault_by=$4, reason=$5, shipping_cost_piasters=$6,
		customer_share_piasters=$7, paid_by_customer_piasters=$8, surcharge_piasters=$9, status=$10, money_status=$11,
		case_date=$12, notes=$13, return_tracking=$14, carried_to_order=$15, received=$16, governorate=$17
		WHERE tenant_id = $1 AND id = coco_uuid($2)`,
		tid, c.ID, c.Type, c.FaultBy, c.Reason, c.ShippingCost, c.CustomerShare, c.PaidByCustomer, c.Surcharge,
		c.Status, c.MoneyStatus, c.Date, c.Notes, c.ReturnTracking, c.CarriedToOrder, c.Received, c.Governorate)
	if err != nil {
		return err
	}
	return replaceItems(ctx, tx, tid, c.ID, c.Items)
}

func replaceItems(ctx context.Context, tx pgx.Tx, tid uuid.UUID, caseID string, items []ReturnItem) error {
	if _, err := tx.Exec(ctx, `DELETE FROM return_items WHERE tenant_id = $1 AND return_case_id = coco_uuid($2)`, tid, caseID); err != nil {
		return err
	}
	for i, it := range items {
		if _, err := tx.Exec(ctx, `INSERT INTO return_items (tenant_id, return_case_id, name, variant, quantity, unit_price_piasters, condition, position)
			VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8)`, tid, caseID, it.Name, it.Variant, it.Quantity, it.UnitPrice, it.Condition, i); err != nil {
			return err
		}
	}
	return nil
}

// OpenCaseMoney reads the listed orders' open cases the orders' refund rules need (set with
// orders.Store.SetReturnCases; only these orders', never the whole store's, audit A24).
func OpenCaseMoney(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderIDs []string) ([]orders.ReturnCaseMoney, error) {
	rows, err := tx.Query(ctx, `SELECT order_id::text, money_status, paid_by_customer_piasters, customer_share_piasters,
		surcharge_piasters FROM return_cases WHERE tenant_id = $1 AND order_id = ANY(coco_uuids($2)) AND money_status = 'refund_pending'`, tid, orderIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []orders.ReturnCaseMoney
	for rows.Next() {
		var c orders.ReturnCaseMoney
		if err := rows.Scan(&c.OrderID, &c.MoneyStatus, &c.PaidByCustomer, &c.CustomerShare, &c.Surcharge); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// returnedQuantities counts pieces of an order already sent back in its return and exchange cases,
// so a piece is never returned twice (same as returnedQuantities).
func returnedQuantities(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID, exceptCaseID string) (map[string]int, int, error) {
	rows, err := tx.Query(ctx, `SELECT i.name, i.variant, i.quantity FROM return_items i JOIN return_cases c ON c.id = i.return_case_id
		WHERE c.tenant_id = $1 AND c.order_id = coco_uuid($2) AND c.type <> 'refusal' AND c.id IS DISTINCT FROM coco_uuid($3)`, tid, orderID, exceptCaseID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	by := map[string]int{}
	total := 0
	for rows.Next() {
		var name, variant string
		var q int
		if err := rows.Scan(&name, &variant, &q); err != nil {
			return nil, 0, err
		}
		by[name+"|"+variant] += q
		total += q
	}
	return by, total, rows.Err()
}
