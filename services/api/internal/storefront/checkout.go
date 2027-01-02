package storefront

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/ads"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/events"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/pricing"
)

// CheckoutInput is what the customer types at checkout. Governorate, area, payment and plan may
// also have been set on the cart before; what is sent here wins.
type CheckoutInput struct {
	Name        string  `json:"customerName"`
	Phone       string  `json:"customerPhone"`
	AltPhone    string  `json:"customerAltPhone"`
	Governorate *string `json:"governorate"`
	Area        *string `json:"area"`
	Address     string  `json:"address"`
	// Suspect: why the visitor's own tries look like a script; the order is held, never refused.
	Suspect []string `json:"-"`
	// Check: "ask" from a page that can show the picture check, "skipped" when the buyer did not
	// finish it (check.go). The page never says "passed": the server knows.
	Check   orders.BuyerCheck `json:"check"`
	Notes   string            `json:"notes"`
	Payment *string           `json:"payment"`
	Plan    *string           `json:"plan"`
}

// OrderResult is what the store shows after ordering: the number, the money, and what the customer
// does next (wait for the WhatsApp confirmation, or transfer an amount to one of the accounts).
type OrderResult struct {
	OrderNumber   string         `json:"orderNumber"`
	Total         money.Piasters `json:"total"`
	PayNow        money.Piasters `json:"payNow"`
	PayOnDelivery money.Piasters `json:"payOnDelivery"`
	Payment       string         `json:"payment"`
	Accounts      []string       `json:"accounts,omitempty"`
	TransferBy    string         `json:"transferBy,omitempty"`
	PayURL        string         `json:"payUrl,omitempty"` // the order's pay page, for a transfer
	Next          string         `json:"next"`             // confirmation | transfer
	// PurchaseLater: the store page does not count the purchase for ads now; the server does later.
	PurchaseLater bool `json:"purchaseLater,omitempty"`
}

// CheckoutError carries the field messages that stop an order.
type CheckoutError struct{ Fields FieldErrors }

func (e *CheckoutError) Error() string { return "checkout refused" }

// ErrStoreClosed is a checkout while the merchant turned the store off.
var ErrStoreClosed = errors.New("store closed")

// Checkout turns a cart into an order through the order engine, in one transaction with the cart
// locked, so a double click never makes two orders: checking out an ordered cart again returns
// the same order.
func (s *Service) Checkout(ctx context.Context, tid, cartID uuid.UUID, in CheckoutInput) (OrderResult, error) {
	cfg, err := s.Config(ctx, tid)
	if err != nil {
		return OrderResult{}, err
	}
	if !cfg.Store.Active {
		return OrderResult{}, ErrStoreClosed
	}
	pick := func(c *cartRow) {
		set := func(dst *string, v *string) {
			if v != nil {
				*dst = strings.TrimSpace(*v)
			}
		}
		set(&c.Governorate, in.Governorate)
		set(&c.Area, in.Area)
		set(&c.Payment, in.Payment)
		set(&c.Plan, in.Plan)
		if c.Payment == "" {
			c.Payment = CODMethod
		}
	}
	// The cart is priced before the order's transaction opens: pricing reads the catalog, the apps
	// and the code each with its own connection, and doing that while the transaction held one made
	// 16 checkouts at once take every connection and stop the whole API (load test 2026-12-08). The
	// transaction then checks, under the cart's lock, that the cart is still what was priced.
	var priced cartRow
	if err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		priced, err = loadCart(ctx, tx, tid, cartID, false)
		return err
	}); err != nil {
		return OrderResult{}, err
	}
	pick(&priced)
	var (
		cart             Cart
		lines            []Line
		carrier, payment *integrations.Integration
	)
	if priced.OrderNumber == "" {
		if cart, lines, carrier, payment, err = s.priceCart(ctx, tid, priced); err != nil {
			return OrderResult{}, err
		}
	}
	var (
		result  OrderResult
		refused string // the blocked number
		taken   orders.Numbers
		saved   bool // the order was written to its end: only the commit was left
	)
	if priced.OrderNumber == "" && len(lines) > 0 && carrier != nil && len(cart.Problems) == 0 {
		if taken, err = s.orders.TakeNumbers(ctx, tid, canonicalMobile(in.Phone)); err != nil {
			return OrderResult{}, err
		}
	}
	err = db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		saved = false
		c, err := loadCart(ctx, tx, tid, cartID, true)
		if err != nil {
			return err
		}
		if c.OrderNumber != "" {
			result, err = s.resultOf(ctx, tx, tid, c.OrderNumber, cfg)
			return err
		}
		pick(&c)
		if !samePricing(c, priced) {
			return ErrCartChanged
		}
		problems := cart.Problems
		if len(lines) == 0 {
			problems["products"] = "السلة فارغة."
		}
		if carrier == nil && problems["governorate"] == "" {
			problems["governorate"] = "لا يتوفر الشحن إلى هذه المحافظة."
		}
		if c.Governorate == "" {
			problems["governorate"] = "اختر المحافظة."
		}
		// The customer's details, trimmed once: the order, the merchant's bell and the cart row
		// all carry the same value.
		name, phone, altPhone := strings.TrimSpace(in.Name), canonicalMobile(in.Phone), canonicalMobile(in.AltPhone)
		if refused, err = s.customerBlocked(ctx, tx, tid, phone, altPhone); err != nil {
			return err
		} else if refused != "" {
			problems["phone"] = customers.BlockedMessage
		}
		if len(problems) > 0 {
			return &CheckoutError{Fields: problems}
		}
		req := orders.CreateRequest{
			Channel:             "store",
			CustomerName:        name,
			CustomerPhone:       phone,
			CustomerAltPhone:    altPhone,
			CustomerGovernorate: c.Governorate,
			CustomerArea:        c.Area,
			CustomerAddress:     in.Address,
			Notes:               in.Notes,
			Total:               cart.Totals.Total,
			ShippingFee:         cart.Totals.Shipping,
			Pricing:             pricing.OrderPricingOf(cart.Totals),
			DiscountCode:        "",
			Carrier:             carrier.ID,
			CarrierLabel:        carrier.Name,
			PaymentPlan:         CODMethod,
			Suspect:             in.Suspect,
			Check:               in.Check,
			CartID:              cartID,
			Numbers:             taken,
			PaymentChannel:      "كاش",
		}
		if src, label, detail := c.Attribution.OrderSource(); detail != nil {
			req.Source, req.SourceLabel, req.Attribution = src, label, detail
		}
		if cart.Totals.CodeDiscount > 0 {
			req.DiscountCode = discounts.NormalizeCode(c.Coupon)
		}
		for _, l := range lines {
			variant := ""
			if l.Product.HasVariants != nil && *l.Product.HasVariants {
				variant = l.Variant.Name
			}
			image := l.Variant.Image
			if image == "" {
				image = publicProduct(l.Product).Image
			}
			req.Items = append(req.Items, orders.OrderItem{Name: l.Product.Name, Variant: variant, VariantID: l.Variant.ID, Quantity: l.Quantity, UnitPrice: l.Variant.Price, Image: image})
		}
		if payment != nil && payment.ID != CODMethod {
			req.PaymentPlan = "wallet"
			if cart.Totals.PayNow < cart.Totals.Total {
				req.PaymentPlan = "deposit"
				req.DepositAmount = cart.Totals.PayNow
			}
			req.PaymentChannel = payment.Name
			req.Transfer = &orders.TransferInput{Channel: payment.ID}
		}
		view, err := s.orders.CreateInTx(ctx, tx, tid, req, "المتجر")
		var ve *orders.ValidationError
		if errors.As(err, &ve) {
			return &CheckoutError{Fields: FieldErrors(ve.Fields)}
		}
		if err != nil {
			return err
		}
		// The bell tells the merchant about every order from the store.
		title, link := "طلب جديد من المتجر: ", "/orders/"+view.ID
		if orders.Held(view.FullOrder) {
			title, link = "طلب قيد المراجعة: ", "/suspect-orders"
		}
		if view.Review == nil || !view.Review.Flood { // a wave rings once, for all of it
			if err := notify.AddInTx(ctx, tx, tid, notify.KindStoreOrder, title+view.OrderNumber,
				name+"، "+cart.Totals.Total.Format(), link, "order:"+view.ID+":created"); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE storefront_carts SET order_id = $3, order_number = $4, governorate = $5, area = $6,
			payment_method = $7, plan = $8, customer_name = $9, customer_phone = $10, step = 'payment', updated_at = NOW() WHERE tenant_id = $1 AND id = $2`,
			tid, cartID, view.ID, view.OrderNumber, c.Governorate, c.Area, c.Payment, c.Plan, name, phone); err != nil {
			return err
		}
		if n, err := recoverCarts(ctx, tx, tid, time.Now(), cartID); err != nil {
			return err
		} else if n > 0 {
			if err := events.Notify(ctx, tx, tid, "carts.changed", nil); err != nil {
				return err
			}
		}
		result = resultFrom(view.FullOrder, cfg.Payments)
		if result.PurchaseLater, err = purchaseLater(ctx, tx, tid, view.FullOrder); err != nil {
			return err
		}
		result.PayURL, err = payURLOf(ctx, tx, tid, view.ID, result)
		saved = err == nil
		return err
	})
	if !saved && taken.Order != "" { // refused, or sent twice: a lost commit keeps its numbers
		s.orders.ReturnNumbers(context.WithoutCancel(ctx), tid, taken)
	}
	if refused != "" {
		s.recordRefused(ctx, tid, refused, in, lines, cart.Totals.Total, orders.RefusedBlocked)
	}
	return result, err
}

// resultOf rebuilds the answer for an order already placed from this cart (a retried checkout).
func (s *Service) resultOf(ctx context.Context, tx pgx.Tx, tid uuid.UUID, number string, cfg Config) (OrderResult, error) {
	var id string
	if err := tx.QueryRow(ctx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND order_number = $2`, tid, number).Scan(&id); err != nil {
		return OrderResult{}, err
	}
	// ViewInTx, not the locking GetInTx: the retry only reads the order to answer again, and a
	// locked read would block the order's steps for nothing (audit A29's rule).
	view, err := s.orders.ViewInTx(ctx, tx, tid, id)
	if err != nil {
		return OrderResult{}, err
	}
	r := resultFrom(view.FullOrder, cfg.Payments)
	if r.PurchaseLater, err = purchaseLater(ctx, tx, tid, view.FullOrder); err != nil {
		return r, err
	}
	r.PayURL, err = payURLOf(ctx, tx, tid, id, r)
	return r, err
}

// purchaseLater: a held order is reported to ads once released, when the server can do it for every
// pixel; a store with a browser-only pixel reports it now, or it would never be reported.
func purchaseLater(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o orders.FullOrder) (bool, error) {
	if !orders.Held(o) {
		return false, nil
	}
	cfg, err := ads.LoadConfig(ctx, tx, tid)
	return err == nil && cfg.AllFromServer(), err
}

// payURLOf is the pay page of an order still waiting for its transfer, empty otherwise.
func payURLOf(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, r OrderResult) (string, error) {
	if r.Next != "transfer" {
		return "", nil
	}
	return orders.PayLinkInTx(ctx, tx, tid, orderID)
}

func resultFrom(o orders.FullOrder, methods []PaymentMethod) OrderResult {
	r := OrderResult{OrderNumber: o.OrderNumber, Total: o.Total, PayOnDelivery: o.Total, Payment: o.PaymentChannel, Next: "confirmation"}
	if o.Transfer != nil && o.Transfer.State != "matched" {
		r.PayNow = o.Transfer.Amount
		r.PayOnDelivery = o.Total - o.Transfer.Amount
		r.TransferBy = o.Transfer.Deadline
		r.Next = "transfer"
		for _, m := range methods {
			if m.ID == o.Transfer.Channel {
				r.Accounts = m.Accounts
			}
		}
	}
	return r
}

// customerBlocked reports a customer the store refuses (owner, 2026-11-28: the customer is blocked,
// not one number): any saved customer whose main or extra number is one of the numbers typed at
// checkout, or a typed number, whose tier is "blocked" (customer_rating: blocked by the merchant, or
// refusals reaching orderFlow.autoBlockRefusals).
func (s *Service) customerBlocked(ctx context.Context, tx pgx.Tx, tid uuid.UUID, phones ...string) (string, error) {
	var nums []string
	for _, p := range phones {
		if n := canonicalMobile(p); n != "" {
			nums = append(nums, n)
		}
	}
	if len(nums) == 0 {
		return "", nil
	}
	var blocked string
	err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT CASE WHEN c.phone = ANY($2) THEN c.phone ELSE c.alt_phone END FROM customers c `+customers.RatingSQL+`
		WHERE c.tenant_id = $1 AND (c.phone = ANY($2) OR (c.alt_phone <> '' AND c.alt_phone = ANY($2))) AND r.tier = 'blocked' LIMIT 1), '')`,
		tid, nums).Scan(&blocked)
	if err != nil || blocked != "" {
		return blocked, err
	}
	for _, n := range nums {
		r, err := customers.RateWithPlatform(ctx, tx, tid, n) // the store may block numbers the platform rates risky
		if err != nil {
			return "", err
		}
		if r.Tier == customers.TierBlocked {
			return n, nil
		}
	}
	return "", nil
}

// ErrCartChanged: the cart was edited (another tab) between pricing and placing the order.
var ErrCartChanged = errors.New("cart changed")

// samePricing is true when nothing the price depends on changed.
func samePricing(a, b cartRow) bool {
	return a.Governorate == b.Governorate && a.Area == b.Area && a.Payment == b.Payment && a.Plan == b.Plan &&
		a.Coupon == b.Coupon && slices.Equal(a.Items, b.Items)
}
