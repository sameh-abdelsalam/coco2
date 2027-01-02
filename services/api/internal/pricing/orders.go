package pricing

import (
	"context"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/returns"
)

// OrderPricer prices orders typed in the dashboard (orders.Pricer). It reads everything inside the
// caller's transaction, so the order is priced and saved from the same data.
type OrderPricer struct {
	loc *time.Location
	now func() time.Time
}

// NewOrderPricer returns the dashboard order pricer; dates (a code's validity) are Cairo dates.
func NewOrderPricer() *OrderPricer {
	loc := egypt.Cairo
	return &OrderPricer{loc: loc, now: time.Now}
}

// OrderQuote is a dashboard order priced by the server: its money, the lines at their catalog
// prices, what the customer owes from earlier returns (added only when asked), and the names saved
// with the order.
type OrderQuote struct {
	Totals Totals             `json:"totals"`
	Items  []orders.OrderItem `json:"items"`
	Owed   money.Piasters     `json:"owed"`
	// OwedOrders are the order numbers of the earlier cases the owed amount comes from.
	OwedOrders []string `json:"owedOrders"`
	// DepositSuggested is the store rule's deposit for this total (shown beside a typed one).
	DepositSuggested money.Piasters     `json:"depositSuggested"`
	Carrier          string             `json:"carrier"`
	CarrierLabel     string             `json:"carrierLabel"`
	PaymentChannel   string             `json:"paymentChannel"`
	Errors           orders.FieldErrors `json:"errors"`
}

// ItemPricesInTx gives each line its catalog price; a line equal to one in kept keeps its saved
// price (an edit never reprices what the customer already agreed to).
func (p *OrderPricer) ItemPricesInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, items, kept []orders.OrderItem) ([]orders.OrderItem, orders.FieldErrors, error) {
	errs := orders.FieldErrors{}
	saved := map[string]orders.OrderItem{}
	for _, it := range kept {
		saved[it.Name+"|"+it.Variant] = it
	}
	out := make([]orders.OrderItem, len(items))
	for i, it := range items {
		out[i] = it
		if old, ok := saved[it.Name+"|"+it.Variant]; ok {
			out[i].UnitPrice, out[i].VariantID = old.UnitPrice, old.VariantID
			continue
		}
		id, price, ok, err := catalog.VariantPriceInTx(ctx, tx, tid, it.Name, it.Variant)
		if err != nil {
			return nil, nil, err
		}
		if !ok {
			errs["products"] = "المنتج «" + strings.TrimSpace(it.Name+" "+it.Variant) + "» غير موجود في المنتجات. احذفه واختره من القائمة من جديد."
			continue
		}
		out[i].UnitPrice, out[i].VariantID = price, id
	}
	return out, errs, nil
}

// QuoteInTx prices a dashboard order from what the merchant chose. Errors use the create page's
// fields and words (use-order-payment.ts).
func (p *OrderPricer) QuoteInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, req orders.CreateRequest) (OrderQuote, error) {
	q := OrderQuote{Errors: orders.FieldErrors{}, OwedOrders: []string{}}
	items, errs, err := p.ItemPricesInTx(ctx, tx, tid, req.Items, nil)
	if err != nil {
		return q, err
	}
	q.Items, q.Errors = items, errs
	// An imported file may carry its own piece prices (the merchant's); the product must still exist.
	if req.ItemPricesManual {
		for i := range q.Items {
			if req.Items[i].UnitPrice >= 0 {
				q.Items[i].UnitPrice = req.Items[i].UnitPrice
			}
		}
	}
	// The quote sums the same lines the save validates: a quantity or typed price no real order
	// carries must be refused here too, not wrap into a wrong total on the create page.
	products, fits := orders.ProductsTotalFits(items)
	if !fits {
		products = 0
		if q.Errors["products"] == "" {
			q.Errors["products"] = "راجع المنتجات: الكمية واحد على الأقل والسعر صحيح."
		}
	}
	// An unknown plan is refused, never silently priced as cash on delivery.
	switch req.PaymentPlan {
	case "", "cod", "wallet", "deposit":
	default:
		q.Errors["method"] = "اختر طريقة الدفع."
	}

	apps, err := integrations.ListInTx(ctx, tx, tid)
	if err != nil {
		return q, err
	}
	in := Input{Products: products, Plan: req.PaymentPlan, Governorate: req.CustomerGovernorate, Area: req.CustomerArea,
		Today: p.now().In(p.loc).Format("2006-01-02")}

	// The shipping method the merchant picked, or the one that serves the governorate.
	carrierID := req.Carrier
	if carrierID == "" {
		if m := integrations.ServingMethod(apps, req.CustomerGovernorate); m != nil {
			carrierID = m.ID
		}
	}
	in.Carrier = activeApp(apps, "shipping", carrierID)
	if in.Carrier == nil {
		if activeApp(apps, "shipping", "") == nil {
			q.Errors["carrier"] = "أضف شركة شحن من «شركات الشحن» في الإعدادات أولًا، ثم اخترها هنا."
		} else {
			q.Errors["carrier"] = "لا توجد جهة شحن تشحن إلى هذه المحافظة. اخترها هنا أو فعّل المحافظة في «شركات الشحن»."
		}
	} else {
		q.Carrier, q.CarrierLabel = in.Carrier.ID, in.Carrier.Name
	}

	// Cash on delivery, or the wallet the transfer goes to.
	in.COD = activeApp(apps, "payment", CODMethod)
	q.PaymentChannel = "كاش"
	if in.COD != nil {
		q.PaymentChannel = in.COD.Name
	}
	if req.PaymentPlan == "wallet" || req.PaymentPlan == "deposit" {
		method := ""
		if req.Transfer != nil {
			method = req.Transfer.Channel
		}
		in.Payment = activeApp(apps, "payment", method)
		if in.Payment == nil || in.Payment.ID == CODMethod {
			in.Payment = nil
			q.Errors["method"] = "طريقة الدفع هذه غير متاحة."
		} else {
			q.PaymentChannel = in.Payment.Name
		}
	}

	if req.ShippingManual {
		fee := req.ShippingFee
		in.ShippingOverride = &fee
	}
	if req.PaymentPlan == "deposit" {
		in.DepositOverride = req.DepositAmount
	}

	if code := discounts.NormalizeCode(req.DiscountCode); code != "" {
		d, ok, err := discounts.FindInTx(ctx, tx, tid, code)
		if err != nil {
			return q, err
		}
		if ok {
			in.Discount = &d
		} else {
			q.Errors["coupon"] = "الكوبون " + code + " غير موجود."
		}
	}

	if strings.TrimSpace(req.CustomerPhone) != "" {
		cases, err := returns.CarriedInTx(ctx, tx, tid, req.CustomerPhone)
		if err != nil {
			return q, err
		}
		for _, c := range cases {
			// Carried forward means the customer owes: a positive balance is the store owing
			// the customer and must never be added to the new order as a debt.
			if owed := -c.CustomerBalance(); owed > 0 {
				q.Owed += owed
				q.OwedOrders = append(q.OwedOrders, c.OrderNumber)
			}
		}
		if req.AddCarried {
			in.Carried = q.Owed
		}
	}

	t, problems := Price(in)
	q.Totals = t
	if in.Payment != nil {
		rules := orders.PrepayOf(in.Payment.Settings.Prepay)
		q.DepositSuggested = rules.PayNow(rules.DashboardPart(), t.Total, t.Shipping)
	}
	if problems.Coupon != "" {
		q.Errors["coupon"] = problems.Coupon
	}
	if problems.OverLimit != nil {
		q.Errors["method"] = "هذه الطريقة متاحة للطلبات حتى " + problems.OverLimit.Format() + " فقط."
	}
	if problems.NoShippingPrice && in.Carrier != nil {
		q.Errors["shipping"] = "لا يوجد سعر شحن لهذه المحافظة عند " + in.Carrier.Name + ". اكتب السعر هنا، أو أضفه من «شركات الشحن» في الإعدادات."
	}
	if problems.DepositMissing {
		q.Errors["deposit"] = "اكتب مبلغ الدفع الجزئي."
	}
	if problems.DepositTooHigh {
		q.Errors["deposit"] = "الدفع الجزئي أقل من إجمالي الطلب. اختر «تحويل المبلغ كاملًا» إذا كان سيحوّل الكل."
	}
	return q, nil
}

// ApplyInTx prices the request and writes the server's amounts into it (orders.Pricer).
func (p *OrderPricer) ApplyInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, req *orders.CreateRequest) (orders.FieldErrors, error) {
	q, err := p.QuoteInTx(ctx, tx, tid, *req)
	if err != nil {
		return nil, err
	}
	t := q.Totals
	req.Items = q.Items
	req.ShippingFee = t.Shipping
	req.PreviousDue = t.Carried
	req.Total = t.Total
	req.PaymentPlan = t.Plan
	req.Pricing = OrderPricingOf(t)
	req.PaymentChannel = q.PaymentChannel
	req.Carrier, req.CarrierLabel = q.Carrier, q.CarrierLabel
	req.DepositAmount = 0
	if t.Plan == "deposit" {
		req.DepositAmount = t.PayNow
	}
	if t.Plan == CODMethod {
		req.Transfer = nil
	}
	if t.CodeDiscount == 0 {
		req.DiscountCode = ""
	} else {
		req.DiscountCode = discounts.NormalizeCode(req.DiscountCode)
	}
	return q.Errors, nil
}

// activeApp is the installed and enabled app of a kind with that id; an empty id is any such app.
func activeApp(apps []integrations.Integration, kind, id string) *integrations.Integration {
	for i := range apps {
		if a := &apps[i]; a.Kind == kind && a.Installed && a.Enabled && (id == "" || a.ID == id) {
			return a
		}
	}
	return nil
}

// OrderPricingOf is what an order keeps of its totals: every amount its total was made from.
func OrderPricingOf(t Totals) *orders.OrderPricing {
	return &orders.OrderPricing{
		Products:        t.Products,
		CodeDiscount:    t.CodeDiscount,
		CodePercent:     t.CodePercent,
		PrepaidDiscount: t.PrepaidDiscount,
		Shipping:        t.Shipping,
		FreeShipping:    t.FreeShipping,
		CodFee:          t.CodFee,
		ExtraFee:        t.ExtraFee,
		Carried:         t.Carried,
		Total:           t.Total,
	}
}
