package orders

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/platform/money"
)

// UpdateRequest edits an order's details from the edit page (CreateOrderPage with editId).
// Statuses, money lines, payment plan and carrier are not changed here; they move only through
// order steps. The total is recomputed the way the edit page does it.
type UpdateRequest struct {
	CustomerName        string         `json:"customerName"`
	CustomerPhone       string         `json:"customerPhone"`
	CustomerAltPhone    string         `json:"customerAltPhone"`
	CustomerGovernorate string         `json:"customerGovernorate"`
	CustomerArea        string         `json:"customerArea"`
	CustomerAddress     string         `json:"customerAddress"`
	CustomerHasWhatsApp *bool          `json:"customerHasWhatsApp"`
	Items               []OrderItem    `json:"items"`
	Notes               string         `json:"notes"`
	ShippingFee         money.Piasters `json:"shippingFee"`
	// Source fields apply only to manual orders; a store order keeps its ad source.
	Source      string `json:"source"`
	SourceLabel string `json:"sourceLabel"`
	SourceColor string `json:"sourceColor"`
}

func (r UpdateRequest) validate() FieldErrors {
	c := CreateRequest{CustomerName: r.CustomerName, CustomerPhone: r.CustomerPhone, CustomerAltPhone: r.CustomerAltPhone,
		CustomerGovernorate: r.CustomerGovernorate, CustomerAddress: r.CustomerAddress, Items: r.Items,
		Carrier: "kept", PaymentPlan: "cod", ShippingFee: r.ShippingFee}
	return c.Validate()
}

func stockItems(items []OrderItem) []catalog.StockItem {
	out := make([]catalog.StockItem, len(items))
	for i, it := range items {
		out[i] = catalog.StockItem{Name: it.Name, Variant: it.Variant, Quantity: it.Quantity, VariantID: it.VariantID}
	}
	return out
}

func sameItems(a, b []OrderItem) bool {
	ja, _ := json.Marshal(a)
	jb, _ := json.Marshal(b)
	return string(ja) == string(jb)
}

// Update saves the edit: details, products (not after shipping; held stock is swapped) and the total.
func (s *Store) Update(ctx context.Context, tid uuid.UUID, id string, req UpdateRequest, actor string) (OrderView, error) {
	errs := req.validate()
	var v OrderView
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		o, err := loadOrder(ctx, tx, tid, id, true)
		if err != nil {
			return err
		}
		// A new or changed line takes its catalog price; unchanged lines keep the price saved with them.
		if s.pricer == nil {
			return ErrNoPricer
		}
		priced, priceErrs, err := s.pricer.ItemPricesInTx(ctx, tx, tid, req.Items, o.Items)
		if err != nil {
			return err
		}
		for k, msg := range priceErrs {
			errs[k] = msg
		}
		req.Items = priced
		if _, fits := productsTotalFits(req.Items); !fits && errs["products"] == "" {
			errs["products"] = "راجع المنتجات: الكمية واحد على الأقل والسعر صحيح."
		}
		itemsChanged := !sameItems(o.Items, req.Items)
		if itemsChanged && IsShipped(o) {
			errs["products"] = "خرج الطلب للشحن، فلا يمكن تغيير منتجاته. سجّل مرتجعًا أو استبدالًا بدلًا من ذلك."
		}
		// After shipping (or cancellation) the money and the customer's number are history:
		// changing the total rewrites what was collected, and changing the number cuts the
		// order from its customer, its replies and its transfer. Name, address and notes may
		// still be corrected for the courier.
		if IsShipped(o) || o.DeliveryStatus == "cancelled_before_ship" {
			if req.ShippingFee != o.ShippingFee {
				errs["shippingFee"] = "خرج الطلب للشحن أو أُلغي، فلا يمكن تغيير رسوم شحنه أو إجماليه."
			}
			if customers.NormalizePhone(req.CustomerPhone) != customers.NormalizePhone(o.CustomerPhone) {
				errs["phone"] = "خرج الطلب للشحن أو أُلغي، فلا يمكن تغيير رقم العميل."
			}
		}
		if itemsChanged && o.StockHeld && errs["products"] == "" {
			// The old pieces go back first, so the new ones are checked against the full stock.
			if err := catalog.ReleaseInTx(ctx, tx, tid, stockItems(o.Items), catalog.StockRef{Reference: o.OrderNumber, By: actor}); err != nil {
				return err
			}
			short, err := catalog.ShortagesInTx(ctx, tx, tid, stockItems(req.Items))
			if err != nil {
				return err
			}
			if len(short) > 0 {
				errs["products"] = "المخزون لا يكفي: " + strings.Join(short, "، ")
			} else if err := catalog.HoldInTx(ctx, tx, tid, stockItems(req.Items), catalog.StockRef{Reference: o.OrderNumber, By: actor}); err != nil {
				return err
			}
		}
		if len(errs) > 0 {
			return &ValidationError{Fields: errs} // rolls back the stock swap too
		}

		oldPhone := o.CustomerPhone
		o.CustomerName = strings.TrimSpace(req.CustomerName)
		o.CustomerPhone = customers.NormalizePhone(req.CustomerPhone)
		o.CustomerAltPhone = customers.NormalizePhone(req.CustomerAltPhone)
		o.CustomerCity, o.CustomerGovernorate = req.CustomerGovernorate, req.CustomerGovernorate
		o.CustomerArea = req.CustomerArea
		o.CustomerAddress = strings.TrimSpace(req.CustomerAddress)
		o.CustomerHasWhatsApp = req.CustomerHasWhatsApp
		o.Notes = strings.TrimSpace(req.Notes)
		o.ShippingFee = req.ShippingFee
		if o.Channel != "store" && req.Source != "" {
			o.Source, o.SourceLabel, o.SourceColor = req.Source, req.SourceLabel, req.SourceColor
		}
		o.Items = req.Items
		o.ItemsCount, o.ItemsSummary = 0, ""
		names := make([]string, 0, len(req.Items))
		var products money.Piasters
		for _, it := range req.Items {
			o.ItemsCount += it.Quantity
			names = append(names, it.Name)
			products += it.UnitPrice * money.Piasters(it.Quantity)
		}
		o.ItemsSummary = strings.Join(names, " + ")
		frozen := IsShipped(o) || o.DeliveryStatus == "cancelled_before_ship"
		// A percent code is counted again on the new products, at the percent the customer got (owner,
		// 2026-12-25); a fixed code keeps its amount.
		if p := o.Pricing; p != nil && p.CodePercent > 0 && itemsChanged && !frozen {
			o.CodeDiscount = products.Percent(int64(p.CodePercent))
		}
		// The other saved discounts and fees stay as agreed (the cash on delivery fee, the payment fee, the
		// transfer discount: before 2026-12-02 an edit dropped them from the total), no new ones,
		// and the earlier due stays.
		var prepaidDiscount, codFee, extraFee money.Piasters
		if p := o.Pricing; p != nil {
			prepaidDiscount, codFee, extraFee = p.PrepaidDiscount, p.CodFee, p.ExtraFee
		}
		newTotal := max(products-o.CodeDiscount-prepaidDiscount+o.ShippingFee+codFee+extraFee, 0) + o.PreviousDue
		if frozen {
			// Items and shipping are frozen here, and the total is history: a short collection
			// lowered it on delivery, and recomputing from the pieces would raise it back.
			newTotal = o.Total
		}
		// An edit never drops the total below what the customer already paid: the excess would
		// sit in the ledger with no refund due on a live order. Cancel and refund, or keep it.
		// An order already paid above its total may still have its address or notes corrected.
		if net := MoneySummary(o).Net; newTotal < net && newTotal < o.Total {
			return &ValidationError{Fields: FieldErrors{"total": "الإجمالي الجديد أقل مما دفعه العميل (" + net.Format() + ")، فلا يمكن حفظ التعديل."}}
		}
		o.Total = newTotal
		// The amount the customer was told to transfer follows the new total.
		if o.Transfer != nil && o.Transfer.State != "matched" {
			if missing := MoneySummary(o).PrepaidMissing; missing > 0 {
				t := *o.Transfer
				t.Amount = missing
				o.Transfer = &t
			}
		}
		if o.Pricing != nil {
			p := *o.Pricing
			p.Products, p.CodeDiscount, p.Shipping, p.FreeShipping, p.Total = products, o.CodeDiscount, o.ShippingFee, p.FreeShipping && o.ShippingFee == 0, o.Total
			o.Pricing = &p
		}

		// A corrected number is a different customer record: the open order moves to it, its
		// rating is taken again, and a confirmation sent to the old number no longer counts.
		if customers.NormalizePhone(oldPhone) != o.CustomerPhone {
			if o.DeliveryStatus == "new" || o.DeliveryStatus == "confirmed" || o.DeliveryStatus == "processing" {
				if err := closeCustomerOrder(ctx, tx, tid, oldPhone); err != nil {
					return err
				}
				if err := fillCustomerRecord(ctx, tx, tid, &o); err != nil {
					return err
				}
				if err := saveOrderCustomer(ctx, tx, tid, o, ""); err != nil {
					return err
				}
			}
			if o.DeliveryStatus == "new" && o.Confirmation != nil && o.Confirmation.State != "manual" {
				o.Confirmation = &ConfirmationCheck{State: "manual", CustomerNote: o.Confirmation.CustomerNote}
			}
		}

		rc, err := s.ruleContext(ctx, tx, tid, []string{o.ID})
		if err != nil {
			return err
		}
		o, d := derive(o, rc)
		if err := updateOrder(ctx, tx, tid, o, d); err != nil {
			return err
		}
		if itemsChanged {
			if err := replaceItems(ctx, tx, tid, o.ID, o.Items); err != nil {
				return err
			}
		}
		now := s.now()
		line := OrderEvent{Kind: "edit", Text: fmt.Sprintf("تم تعديل بيانات الطلب (%s)", actor)}
		if err := appendHistory(ctx, tx, tid, o.ID, []OrderEvent{line}, now); err != nil {
			return err
		}
		if err := announce(ctx, tx, tid, "order.updated", o, d, line.Text); err != nil {
			return err
		}
		saved, err := loadOrder(ctx, tx, tid, o.ID, false)
		if err != nil {
			return err
		}
		v = viewOf(saved, rc)
		return nil
	})
	return v, err
}

// Delete removes an order; everything it opened closes with it, like cancel: pieces it holds go
// back to the stock, the pending collection line is dropped and the customer's open-order count
// closes. The caller has passed the manager approval gate.
func (s *Store) Delete(ctx context.Context, tid uuid.UUID, id string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		o, err := loadOrder(ctx, tx, tid, id, true)
		if err != nil {
			return err
		}
		// Only an order still open counts in the customer's open orders and holds a use of its code:
		// delivery, refusal and cancellation already took theirs off, and taking it off again would
		// close another one. The code first, as a new order locks it before the customer.
		open := slices.Contains([]string{"new", "confirmed", "processing", "shipped"}, o.DeliveryStatus)
		if open {
			if err := discounts.CountUseInTx(ctx, tx, tid, o.DiscountCode, -1); err != nil {
				return err
			}
		}
		if o.StockHeld {
			if err := catalog.ReleaseInTx(ctx, tx, tid, stockItems(o.Items), catalog.StockRef{Reference: o.OrderNumber + " (حذف الطلب)"}); err != nil {
				return err
			}
		}
		if err := dropPendingCollection(ctx, tx, tid, o.ID); err != nil {
			return err
		}
		if open {
			if err := closeCustomerOrder(ctx, tx, tid, o.CustomerPhone); err != nil {
				return err
			}
			if err := freeCarriedCases(ctx, tx, tid, o); err != nil {
				return err
			}
		}
		if _, err = tx.Exec(ctx, `DELETE FROM orders WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, id); err != nil {
			return err
		}
		return announce(ctx, tx, tid, "order.deleted", o, derivedRow{}, "")
	})
}
