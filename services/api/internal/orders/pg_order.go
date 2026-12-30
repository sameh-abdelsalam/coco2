package orders

import (
	"context"
	"errors"
	"time"

	"coco/services/api/internal/catalog"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Reading and writing one order row and its child rows (items, ledger, history).
// Every function runs inside the caller's tenant transaction (db.WithTenantTx).

const orderColumns = `id::text, order_number, order_date, channel, source, source_label, source_color,
	customer_name, customer_phone, customer_alt_phone, customer_city, customer_governorate, customer_area,
	customer_address, customer_has_whatsapp, customer_delivered_orders, customer_refused_orders,
	customer_open_orders, delivery_success_rate, items_count, items_summary, total_piasters,
	shipping_fee_piasters, previous_due_piasters, discount_code, code_discount_piasters, currency,
	payment_method, payment_plan, payment_channel, deposit_amount_piasters, delivery_status,
	COALESCE(confirmed_by, ''), COALESCE(cancelled_by, ''), stock_held, carrier, carrier_label,
	tracking_number, transfer, confirmation, lost, attribution, notes, customer_tier, pricing, customer_platform_tier, refusal_disputed, review, shipping_cost_piasters`

func scanOrder(row pgx.Row) (FullOrder, error) {
	var o FullOrder
	var hasWhatsApp bool
	err := row.Scan(&o.ID, &o.OrderNumber, &o.Date, &o.Channel, &o.Source, &o.SourceLabel, &o.SourceColor,
		&o.CustomerName, &o.CustomerPhone, &o.CustomerAltPhone, &o.CustomerCity, &o.CustomerGovernorate, &o.CustomerArea,
		&o.CustomerAddress, &hasWhatsApp, &o.CustomerDeliveredOrders, &o.CustomerRefusedOrders,
		&o.CustomerOpenOrders, &o.DeliverySuccessRate, &o.ItemsCount, &o.ItemsSummary, &o.Total,
		&o.ShippingFee, &o.PreviousDue, &o.DiscountCode, &o.CodeDiscount, &o.Currency,
		&o.PaymentMethod, &o.PaymentPlan, &o.PaymentChannel, &o.DepositAmount, &o.DeliveryStatus,
		&o.ConfirmedBy, &o.CancelledBy, &o.StockHeld, &o.Carrier, &o.CarrierLabel,
		&o.TrackingNumber, &o.Transfer, &o.Confirmation, &o.Lost, &o.Attribution, &o.Notes, &o.CustomerTier, &o.Pricing, &o.CustomerPlatformTier, &o.RefusalDisputed, &o.Review, &o.ShippingCost)
	o.CustomerHasWhatsApp = &hasWhatsApp
	return o, err
}

// loadChildren fills items, ledger and history for the given orders (one query each).
func loadChildren(ctx context.Context, tx pgx.Tx, tid uuid.UUID, list []FullOrder) error {
	if len(list) == 0 {
		return nil
	}
	ids := make([]string, len(list))
	byID := make(map[string]*FullOrder, len(list))
	for i := range list {
		ids[i] = list[i].ID
		byID[list[i].ID] = &list[i]
	}
	rows, err := tx.Query(ctx, `SELECT order_id::text, name, variant, quantity, unit_price_piasters, image, COALESCE(variant_id::text, '')
		FROM order_items WHERE tenant_id = $1 AND order_id = ANY(coco_uuids($2)) ORDER BY order_id, position`, tid, ids)
	if err != nil {
		return err
	}
	for rows.Next() {
		var oid string
		var it OrderItem
		if err := rows.Scan(&oid, &it.Name, &it.Variant, &it.Quantity, &it.UnitPrice, &it.Image, &it.VariantID); err != nil {
			rows.Close()
			return err
		}
		if o := byID[oid]; o != nil {
			o.Items = append(o.Items, it)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err // a read cut halfway is never an order with fewer pieces
	}

	rows, err = tx.Query(ctx, `SELECT order_id::text, id::text, at, kind, amount_piasters, fee_piasters, channel,
		reference, actor_by, note FROM order_money_ledger WHERE tenant_id = $1 AND order_id = ANY(coco_uuids($2)) ORDER BY at, id`, tid, ids)
	if err != nil {
		return err
	}
	for rows.Next() {
		var oid string
		var at time.Time
		var e MoneyEntry
		if err := rows.Scan(&oid, &e.ID, &at, &e.Kind, &e.Amount, &e.Fee, &e.Channel, &e.Reference, &e.By, &e.Note); err != nil {
			rows.Close()
			return err
		}
		e.At = at.UTC().Format(time.RFC3339Nano)
		if o := byID[oid]; o != nil {
			o.Ledger = append(o.Ledger, e)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	rows, err = tx.Query(ctx, `SELECT order_id::text, at, kind, text FROM order_history
		WHERE tenant_id = $1 AND order_id = ANY(coco_uuids($2)) ORDER BY at, id`, tid, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var oid string
		var at time.Time
		var ev OrderEvent
		if err := rows.Scan(&oid, &at, &ev.Kind, &ev.Text); err != nil {
			return err
		}
		ev.At = at.UTC().Format(time.RFC3339Nano)
		if o := byID[oid]; o != nil {
			o.History = append(o.History, ev)
		}
	}
	return rows.Err()
}

// loadOrder reads one full order; lock takes a row lock so a change cannot race another one.
func loadOrder(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string, lock bool) (FullOrder, error) {
	q := `SELECT ` + orderColumns + ` FROM orders WHERE tenant_id = $1 AND id = coco_uuid($2)`
	if lock {
		q += ` FOR UPDATE`
	}
	o, err := scanOrder(tx.QueryRow(ctx, q, tid, id))
	if err != nil {
		return FullOrder{}, mapErr(err)
	}
	list := []FullOrder{o}
	if err := loadChildren(ctx, tx, tid, list); err != nil {
		return FullOrder{}, err
	}
	return list[0], nil
}

func nullIfEmpty(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func hasWhatsAppValue(o FullOrder) bool {
	return o.CustomerHasWhatsApp == nil || *o.CustomerHasWhatsApp
}

// insertOrder writes a new order row with its derived fields and returns its id.
func insertOrder(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o FullOrder, d derivedRow) (string, error) {
	var id string
	err := tx.QueryRow(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, channel, source, source_label,
		source_color, customer_name, customer_phone, customer_alt_phone, customer_city, customer_governorate,
		customer_area, customer_address, customer_has_whatsapp, customer_delivered_orders, customer_refused_orders,
		customer_open_orders, delivery_success_rate, items_count, items_summary, total_piasters, shipping_fee_piasters,
		previous_due_piasters, discount_code, code_discount_piasters, currency, payment_method, payment_plan,
		payment_channel, deposit_amount_piasters, delivery_status, confirmed_by, cancelled_by, stock_held, carrier,
		carrier_label, tracking_number, transfer, confirmation, lost, attribution, notes,
		status_view, payment_status, paid_amount_piasters, needs_action_reason, waits_for_transfer, pricing, customer_tier, customer_platform_tier)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,
		$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41,$42,$43,$44,$45,$46,$47,$48,$49,$50,$51)
		RETURNING id::text`,
		tid, o.OrderNumber, o.Date, o.Channel, o.Source, o.SourceLabel,
		o.SourceColor, o.CustomerName, o.CustomerPhone, o.CustomerAltPhone, o.CustomerCity, o.CustomerGovernorate,
		o.CustomerArea, o.CustomerAddress, hasWhatsAppValue(o), o.CustomerDeliveredOrders, o.CustomerRefusedOrders,
		o.CustomerOpenOrders, o.DeliverySuccessRate, o.ItemsCount, o.ItemsSummary, o.Total, o.ShippingFee,
		o.PreviousDue, o.DiscountCode, o.CodeDiscount, o.Currency, o.PaymentMethod, PaymentPlanOf(o),
		o.PaymentChannel, o.DepositAmount, o.DeliveryStatus, nullIfEmpty(o.ConfirmedBy), nullIfEmpty(o.CancelledBy),
		o.StockHeld, o.Carrier, o.CarrierLabel, o.TrackingNumber, o.Transfer, o.Confirmation, o.Lost, o.Attribution, o.Notes,
		d.StatusView, d.PaymentStatus, d.PaidAmount, d.NeedsActionReason, d.WaitsForTransfer, o.Pricing, o.CustomerTier, o.CustomerPlatformTier,
	).Scan(&id)
	return id, err
}

// updateOrder rewrites every stored field of an existing order and its derived fields.
// Items, ledger and history are written separately (replaceItems, appendLedger, appendHistory).
func updateOrder(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o FullOrder, d derivedRow) error {
	_, err := tx.Exec(ctx, `UPDATE orders SET channel=$3, source=$4, source_label=$5, source_color=$6,
		customer_name=$7, customer_phone=$8, customer_alt_phone=$9, customer_city=$10, customer_governorate=$11,
		customer_area=$12, customer_address=$13, customer_has_whatsapp=$14, delivery_success_rate=$15,
		items_count=$16, items_summary=$17, total_piasters=$18, shipping_fee_piasters=$19, previous_due_piasters=$20,
		discount_code=$21, code_discount_piasters=$22, payment_method=$23, payment_plan=$24, payment_channel=$25,
		deposit_amount_piasters=$26, delivery_status=$27, confirmed_by=$28, cancelled_by=$29, stock_held=$30,
		carrier=$31, carrier_label=$32, tracking_number=$33, transfer=$34, confirmation=$35, lost=$36,
		attribution=$37, notes=$38, status_view=$39, payment_status=$40, paid_amount_piasters=$41,
		needs_action_reason=$42, waits_for_transfer=$43, pricing=$44, customer_tier=$45, customer_platform_tier=$46,
		customer_delivered_orders=$47, customer_refused_orders=$48, customer_open_orders=$49, review=$50
		WHERE tenant_id = $1 AND id = coco_uuid($2)`,
		tid, o.ID, o.Channel, o.Source, o.SourceLabel, o.SourceColor,
		o.CustomerName, o.CustomerPhone, o.CustomerAltPhone, o.CustomerCity, o.CustomerGovernorate,
		o.CustomerArea, o.CustomerAddress, hasWhatsAppValue(o), o.DeliverySuccessRate,
		o.ItemsCount, o.ItemsSummary, o.Total, o.ShippingFee, o.PreviousDue,
		o.DiscountCode, o.CodeDiscount, o.PaymentMethod, PaymentPlanOf(o), o.PaymentChannel,
		o.DepositAmount, o.DeliveryStatus, nullIfEmpty(o.ConfirmedBy), nullIfEmpty(o.CancelledBy), o.StockHeld,
		o.Carrier, o.CarrierLabel, o.TrackingNumber, o.Transfer, o.Confirmation, o.Lost,
		o.Attribution, o.Notes, d.StatusView, d.PaymentStatus, d.PaidAmount,
		d.NeedsActionReason, d.WaitsForTransfer, o.Pricing, o.CustomerTier, o.CustomerPlatformTier,
		o.CustomerDeliveredOrders, o.CustomerRefusedOrders, o.CustomerOpenOrders, o.Review)
	return err
}

func replaceItems(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, items []OrderItem) error {
	// Each line keeps the variant it was made for: the one it had (an edit sends lines without it),
	// else the variant its name matches now (audit A40). It also keeps its cost at the time of sale
	// (migration 0057); a new line takes the variant's cost now.
	kept := map[string]string{}
	keptCost := map[string]*int64{}
	rows, err := tx.Query(ctx, `SELECT name, variant, COALESCE(variant_id::text, ''), unit_cost_piasters FROM order_items WHERE tenant_id = $1 AND order_id = $2::uuid`, tid, orderID)
	if err != nil {
		return err
	}
	for rows.Next() {
		var n, v, id string
		var cost *int64
		if err := rows.Scan(&n, &v, &id, &cost); err != nil {
			rows.Close()
			return err
		}
		kept[n+"|"+v] = id
		keptCost[n+"|"+v] = cost
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range items {
		if items[i].VariantID == "" {
			items[i].VariantID = kept[items[i].Name+"|"+items[i].Variant]
		}
		if items[i].VariantID == "" {
			id, err := catalog.VariantIDInTx(ctx, tx, tid, items[i].Name, items[i].Variant)
			if err != nil {
				return err
			}
			items[i].VariantID = id
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM order_items WHERE tenant_id = $1 AND order_id = coco_uuid($2)`, tid, orderID); err != nil {
		return err
	}
	for i, it := range items {
		if _, err := tx.Exec(ctx, `INSERT INTO order_items (tenant_id, order_id, name, variant, quantity, unit_price_piasters, image, position, variant_id, unit_cost_piasters)
			VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, NULLIF($9, '')::uuid,
				COALESCE($10::bigint, (SELECT cost_price_piasters FROM product_variants WHERE tenant_id = $1 AND id = NULLIF($9, '')::uuid)))`,
			tid, orderID, it.Name, it.Variant, it.Quantity, it.UnitPrice, it.Image, i, it.VariantID, keptCost[it.Name+"|"+it.Variant]); err != nil {
			return err
		}
	}
	return nil
}

// appendLedger adds money lines; a line without a valid time gets now. A line the database's
// unique index refuses (one transfer reference on one order of a store, migration 0051) becomes
// the refusal the checks already give, so a race past them answers like the checked case.
func appendLedger(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, entries []MoneyEntry, now time.Time) error {
	for _, e := range entries {
		if _, err := tx.Exec(ctx, `INSERT INTO order_money_ledger (tenant_id, order_id, at, kind, amount_piasters,
			fee_piasters, channel, reference, actor_by, note) VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10)`,
			tid, orderID, timeOr(e.At, now), e.Kind, e.Amount, e.Fee, e.Channel, e.Reference, e.By, e.Note); err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == "uq_ledger_transfer_reference" {
				return errTransferRefUsed
			}
			return err
		}
	}
	return nil
}

// appendHistory adds activity lines; a line without a valid time gets now.
func appendHistory(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, events []OrderEvent, now time.Time) error {
	for _, ev := range events {
		if _, err := tx.Exec(ctx, `INSERT INTO order_history (tenant_id, order_id, at, kind, text)
			VALUES ($1, $2::uuid, $3, $4, $5)`, tid, orderID, timeOr(ev.At, now), ev.Kind, ev.Text); err != nil {
			return err
		}
	}
	return nil
}

func timeOr(s string, fallback time.Time) time.Time {
	if t, err := time.Parse(time.RFC3339Nano, s); err == nil {
		return t
	}
	return fallback
}
