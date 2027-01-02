package storefront

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/pricing"
)

// CartItem is what a store sends for a line: which product, which variant, how many.
type CartItem struct {
	ProductID string `json:"productId"`
	VariantID string `json:"variantId,omitempty"`
	Quantity  int    `json:"quantity"`
}

// CartLine is a line as the store shows it, priced from the catalog now.
type CartLine struct {
	ProductID    string         `json:"productId"`
	VariantID    string         `json:"variantId"`
	Name         string         `json:"name"`
	VariantName  string         `json:"variantName,omitempty"`
	Image        string         `json:"image,omitempty"`
	Quantity     int            `json:"quantity"`
	UnitPrice    money.Piasters `json:"unitPrice"`
	LineTotal    money.Piasters `json:"lineTotal"`
	Availability string         `json:"availability"`
}

// Cart is the cart as the store shows it. Problems explain anything that would stop the order
// (a sold-out product, a wrong code, a governorate without shipping), keyed by checkout field.
type Cart struct {
	ID          string     `json:"id"`
	Items       []CartLine `json:"items"`
	Governorate string     `json:"governorate"`
	Area        string     `json:"area"`
	Payment     string     `json:"payment"`
	Plan        string     `json:"plan"`
	Coupon      string     `json:"coupon"`
	Totals      Totals     `json:"totals"`
	// PayOptions: the ways to pay ahead this cart gets with its payment method, priced.
	PayOptions  []pricing.PayOption `json:"payOptions,omitempty"`
	Problems    FieldErrors         `json:"problems"`
	OrderNumber string              `json:"orderNumber,omitempty"`
	// The customer's details typed so far, so a reopened cart fills the checkout form again.
	CustomerName  string `json:"customerName,omitempty"`
	CustomerPhone string `json:"customerPhone,omitempty"`
	Step          string `json:"step"`
}

// CartPatch changes a cart; a missing field is kept as it was.
type CartPatch struct {
	Items       *[]CartItem `json:"items"`
	Governorate *string     `json:"governorate"`
	Area        *string     `json:"area"`
	Payment     *string     `json:"payment"`
	Plan        *string     `json:"plan"`
	Coupon      *string     `json:"coupon"`
	Name        *string     `json:"customerName"`
	Phone       *string     `json:"customerPhone"`
	// Step is how far the customer got: cart, details, shipping or payment (it never goes back).
	Step *string `json:"step"`
	// Attribution is the visit's source; an ad visit replaces an earlier one (last ad click wins).
	Attribution *Attribution `json:"attribution"`
}

// checkoutSteps in order; a cart keeps the furthest one.
var checkoutSteps = map[string]int{"cart": 0, "details": 1, "shipping": 2, "payment": 3}

const maxCartLines = 50
const maxLineQuantity = 99

type cartRow struct {
	ID                                             uuid.UUID
	Items                                          []CartItem
	Governorate, Area, Payment, Plan, Coupon, Name string
	Phone, OrderNumber                             string
	Step                                           string
	Attribution                                    Attribution
}

// ErrInvalidCart is a patch with too many lines or a quantity out of range.
var ErrInvalidCart = errors.New("invalid cart")

func cleanItems(in []CartItem) ([]CartItem, error) {
	if len(in) > maxCartLines {
		return nil, ErrInvalidCart
	}
	out := []CartItem{}
	at := map[string]int{}
	for _, it := range in {
		if it.Quantity == 0 {
			continue
		}
		if it.Quantity < 0 || it.Quantity > maxLineQuantity || strings.TrimSpace(it.ProductID) == "" {
			return nil, ErrInvalidCart
		}
		line := CartItem{ProductID: strings.TrimSpace(it.ProductID), VariantID: strings.TrimSpace(it.VariantID), Quantity: it.Quantity}
		// The same product and variant twice is one line: split lines must not dodge the
		// per-line cap (50 lines of 99 of one variant) or the stock check.
		key := line.ProductID + "\x00" + line.VariantID
		if i, seen := at[key]; seen {
			out[i].Quantity += line.Quantity
			if out[i].Quantity > maxLineQuantity {
				return nil, ErrInvalidCart
			}
			continue
		}
		at[key] = len(out)
		out = append(out, line)
	}
	return out, nil
}

func loadCart(ctx context.Context, tx pgx.Tx, tid, id uuid.UUID, lock bool) (cartRow, error) {
	q := `SELECT id, items, governorate, area, payment_method, plan, coupon, customer_name, customer_phone, order_number, step, attribution
		FROM storefront_carts WHERE tenant_id = $1 AND id = $2`
	if lock {
		q += ` FOR UPDATE`
	}
	var c cartRow
	var raw, attr []byte
	err := tx.QueryRow(ctx, q, tid, id).Scan(&c.ID, &raw, &c.Governorate, &c.Area, &c.Payment, &c.Plan, &c.Coupon, &c.Name, &c.Phone, &c.OrderNumber, &c.Step, &attr)
	if errors.Is(err, pgx.ErrNoRows) {
		return cartRow{}, ErrNotFound
	}
	if err != nil {
		return cartRow{}, err
	}
	_ = json.Unmarshal(raw, &c.Items)
	_ = json.Unmarshal(attr, &c.Attribution)
	return c, nil
}

// resolve prices the cart's lines from the catalog. A line whose product or variant is gone or
// hidden is dropped and reported; a line above the stock is kept and reported.
func resolve(items []CartItem, products []catalog.Product, categories []catalog.Category) ([]Line, []CartLine, FieldErrors) {
	lines, view := []Line{}, []CartLine{}
	problems := FieldErrors{}
	wanted := map[string]int{} // variant id -> pieces across every line naming it
	for _, it := range items {
		p, ok := findProduct(products, categories, it.ProductID)
		if !ok || len(p.Variants) == 0 {
			problems["products"] = "بعض المنتجات لم تعد متاحة وحُذفت من السلة."
			continue
		}
		v := p.Variants[0]
		if it.VariantID != "" {
			found := false
			for _, pv := range p.Variants {
				if pv.ID == it.VariantID {
					v, found = pv, true
				}
			}
			if !found {
				problems["products"] = "بعض المنتجات لم تعد متاحة وحُذفت من السلة."
				continue
			}
		}
		variantName := ""
		if p.HasVariants != nil && *p.HasVariants {
			variantName = v.Name
		}
		wanted[v.ID] += it.Quantity
		// The same variant named two ways (product id and number, variant id given and
		// left out) is still one variant: its lines together keep the per-line cap that
		// cleanItems holds for identical lines.
		if wanted[v.ID] > maxLineQuantity {
			problems["products"] = "الكمية من منتج واحد لا تزيد على 99 قطعة."
		}
		if v.Stock < wanted[v.ID] {
			problems["products"] = shortText(p.Name, variantName, v.Stock)
		}
		image := v.Image
		if image == "" {
			image = publicProduct(p).Image
		}
		lines = append(lines, Line{Product: p, Variant: v, Quantity: it.Quantity})
		view = append(view, CartLine{ProductID: p.ID, VariantID: v.ID, Name: p.Name, VariantName: variantName, Image: image, Quantity: it.Quantity,
			UnitPrice: v.Price, LineTotal: v.Price * money.Piasters(it.Quantity), Availability: availability(v.Stock)})
	}
	return lines, view, problems
}

// shortText tells the customer which product to change and to how many, so nobody guesses.
func shortText(product, variant string, stock int) string {
	if variant != "" {
		product += " (" + variant + ")"
	}
	if stock <= 0 {
		return "نفد «" + product + "». احذفه من السلة لإتمام الطلب."
	}
	// The exact number only when few are left (the page says so already): a large cart must not
	// read out the store's stock.
	if stock > catalog.LowStockLimit {
		return "الكمية المطلوبة من «" + product + "» غير متاحة. قلل الكمية لإتمام الطلب."
	}
	return fmt.Sprintf("المتاح من «%s» %d فقط. قلل الكمية لإتمام الطلب.", product, stock)
}

// priceCart turns a stored cart into what the store shows: lines, totals and problems.
func (s *Service) priceCart(ctx context.Context, tid uuid.UUID, c cartRow) (Cart, []Line, *integrations.Integration, *integrations.Integration, error) {
	products, categories, err := s.cartCatalog(ctx, tid, c.Items) // prices and stock must be current
	if err != nil {
		return Cart{}, nil, nil, nil, err
	}
	apps, err := s.storeApps(ctx, tid)
	if err != nil {
		return Cart{}, nil, nil, nil, err
	}
	lines, view, problems := resolve(c.Items, products, categories)
	carrier := storeCarrier(apps, c.Governorate)
	var payment *integrations.Integration
	if c.Payment != "" {
		if payment = paymentApp(apps, c.Payment); payment == nil {
			problems["payment"] = "طريقة الدفع هذه غير متاحة."
		}
	}
	in := PriceInput{Lines: lines, Carrier: carrier, Payment: payment, Plan: c.Plan, Governorate: c.Governorate, Area: c.Area,
		COD: paymentApp(apps, CODMethod), Today: s.today()}
	if code := discounts.NormalizeCode(c.Coupon); code != "" {
		d, ok, err := s.discounts.FindByCode(ctx, tid, code)
		if err != nil {
			return Cart{}, nil, nil, nil, err
		}
		if ok {
			in.Discount = &d
		} else {
			problems["coupon"] = "كود الخصم غير صحيح."
		}
	}
	totals, errs := Price(in)
	for k, v := range errs {
		problems[k] = v
	}
	cart := Cart{ID: c.ID.String(), Items: view, Governorate: c.Governorate, Area: c.Area, Payment: c.Payment, Plan: c.Plan,
		Coupon: c.Coupon, Totals: totals, PayOptions: pricing.Options(in.pricing()), Problems: problems, OrderNumber: c.OrderNumber,
		CustomerName: c.Name, CustomerPhone: c.Phone, Step: c.Step}
	return cart, lines, carrier, payment, nil
}

// ErrCartOrdered is a change to a cart that already became an order.
var ErrCartOrdered = errors.New("cart already ordered")

// applyCartPatch loads the cart locked, refuses one that already became an order, applies the
// patch (a missing field is kept as it was) and saves it. CreateCart and UpdateCart share it.
func applyCartPatch(ctx context.Context, tx pgx.Tx, tid, id uuid.UUID, p CartPatch) (cartRow, error) {
	c, err := loadCart(ctx, tx, tid, id, true)
	if err != nil {
		return cartRow{}, err
	}
	if c.OrderNumber != "" {
		return cartRow{}, ErrCartOrdered
	}
	if p.Items != nil {
		if c.Items, err = cleanItems(*p.Items); err != nil {
			return cartRow{}, err
		}
	}
	set := func(dst *string, v *string, maxLen int) {
		if v != nil {
			t := strings.TrimSpace(*v)
			if len([]rune(t)) > maxLen {
				t = string([]rune(t)[:maxLen])
			}
			*dst = t
		}
	}
	set(&c.Governorate, p.Governorate, 60)
	set(&c.Area, p.Area, 80)
	set(&c.Payment, p.Payment, 60)
	set(&c.Plan, p.Plan, 20)
	set(&c.Coupon, p.Coupon, 64)
	set(&c.Name, p.Name, 120)
	if p.Phone != nil {
		c.Phone = canonicalMobile(*p.Phone)
	}
	if p.Step != nil {
		if rank, ok := checkoutSteps[*p.Step]; ok && rank > checkoutSteps[c.Step] {
			c.Step = *p.Step
		}
	}
	if p.Attribution != nil {
		if a := p.Attribution.Clean(); a.FromAd() || (c.Attribution.Empty() && !a.Empty()) {
			c.Attribution = a
		}
	}
	items, _ := json.Marshal(c.Items)
	attr, _ := json.Marshal(c.Attribution)
	if _, err := tx.Exec(ctx, `UPDATE storefront_carts SET items = $3, governorate = $4, area = $5, payment_method = $6, plan = $7,
		coupon = $8, customer_name = $9, customer_phone = $10, step = $11, attribution = $12::jsonb, updated_at = NOW()
		WHERE tenant_id = $1 AND id = $2`,
		tid, id, items, c.Governorate, c.Area, c.Payment, c.Plan, c.Coupon, c.Name, c.Phone, c.Step, string(attr)); err != nil {
		return cartRow{}, err
	}
	return c, nil
}

// CreateCart starts a cart, optionally with lines. The insert and the patch are one transaction:
// a rejected patch (too many lines, a quantity out of range) leaves no cart row behind.
func (s *Service) CreateCart(ctx context.Context, tid uuid.UUID, patch CartPatch) (Cart, error) {
	var c cartRow
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var id uuid.UUID
		if err := tx.QueryRow(ctx, `INSERT INTO storefront_carts (tenant_id) VALUES ($1) RETURNING id`, tid).Scan(&id); err != nil {
			return err
		}
		var err error
		c, err = applyCartPatch(ctx, tx, tid, id, patch)
		return err
	})
	if err != nil {
		return Cart{}, err
	}
	cart, _, _, _, err := s.priceCart(ctx, tid, c)
	return cart, err
}

// GetCart returns a cart as the store shows it.
func (s *Service) GetCart(ctx context.Context, tid, id uuid.UUID) (Cart, error) {
	var c cartRow
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		c, err = loadCart(ctx, tx, tid, id, false)
		return err
	})
	if err != nil {
		return Cart{}, err
	}
	cart, _, _, _, err := s.priceCart(ctx, tid, c)
	return cart, err
}

// UpdateCart applies a patch and returns the cart priced again.
func (s *Service) UpdateCart(ctx context.Context, tid, id uuid.UUID, p CartPatch) (Cart, error) {
	var c cartRow
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		c, err = applyCartPatch(ctx, tx, tid, id, p)
		return err
	})
	if err != nil {
		return Cart{}, err
	}
	cart, _, _, _, err := s.priceCart(ctx, tid, c)
	return cart, err
}

// RestoreCart finds the cart a recovery link points to (its private token) and returns it, so the
// store reopens the same items and checkout details. A cart that became an order is returned too
// (OrderNumber set), so the store can say the order is already placed.
func (s *Service) RestoreCart(ctx context.Context, tid uuid.UUID, token string) (Cart, error) {
	token = strings.TrimSpace(token)
	if len(token) < 16 || len(token) > 64 {
		return Cart{}, ErrNotFound
	}
	var id uuid.UUID
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `UPDATE storefront_carts SET visits = visits + 1 WHERE tenant_id = $1 AND recovery_token = $2 RETURNING id`, tid, token).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		return err
	})
	if err != nil {
		return Cart{}, err
	}
	return s.GetCart(ctx, tid, id)
}
