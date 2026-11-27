package storefront

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/catalog"
	"koko/services/api/internal/db"
	"koko/services/api/internal/discounts"
	"koko/services/api/internal/integrations"
	"koko/services/api/internal/platform/money"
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
	ID          string      `json:"id"`
	Items       []CartLine  `json:"items"`
	Governorate string      `json:"governorate"`
	Area        string      `json:"area"`
	Payment     string      `json:"payment"`
	Plan        string      `json:"plan"`
	Coupon      string      `json:"coupon"`
	Totals      Totals      `json:"totals"`
	Problems    FieldErrors `json:"problems"`
	OrderNumber string      `json:"orderNumber,omitempty"`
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
}

const maxCartLines = 50
const maxLineQuantity = 99

type cartRow struct {
	ID                                             uuid.UUID
	Items                                          []CartItem
	Governorate, Area, Payment, Plan, Coupon, Name string
	Phone, OrderNumber                             string
}

// ErrInvalidCart is a patch with too many lines or a quantity out of range.
var ErrInvalidCart = errors.New("invalid cart")

func cleanItems(in []CartItem) ([]CartItem, error) {
	if len(in) > maxCartLines {
		return nil, ErrInvalidCart
	}
	out := []CartItem{}
	for _, it := range in {
		if it.Quantity == 0 {
			continue
		}
		if it.Quantity < 0 || it.Quantity > maxLineQuantity || strings.TrimSpace(it.ProductID) == "" {
			return nil, ErrInvalidCart
		}
		out = append(out, CartItem{ProductID: strings.TrimSpace(it.ProductID), VariantID: strings.TrimSpace(it.VariantID), Quantity: it.Quantity})
	}
	return out, nil
}

func loadCart(ctx context.Context, tx pgx.Tx, tid, id uuid.UUID, lock bool) (cartRow, error) {
	q := `SELECT id, items, governorate, area, payment_method, plan, coupon, customer_name, customer_phone, order_number
		FROM storefront_carts WHERE tenant_id = $1 AND id = $2`
	if lock {
		q += ` FOR UPDATE`
	}
	var c cartRow
	var raw []byte
	err := tx.QueryRow(ctx, q, tid, id).Scan(&c.ID, &raw, &c.Governorate, &c.Area, &c.Payment, &c.Plan, &c.Coupon, &c.Name, &c.Phone, &c.OrderNumber)
	if errors.Is(err, pgx.ErrNoRows) {
		return cartRow{}, ErrNotFound
	}
	if err != nil {
		return cartRow{}, err
	}
	_ = json.Unmarshal(raw, &c.Items)
	return c, nil
}

// resolve prices the cart's lines from the catalog. A line whose product or variant is gone or
// hidden is dropped and reported; a line above the stock is kept and reported.
func resolve(items []CartItem, products []catalog.Product, categories []catalog.Category) ([]Line, []CartLine, FieldErrors) {
	lines, view := []Line{}, []CartLine{}
	problems := FieldErrors{}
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
		if v.Stock < it.Quantity {
			problems["products"] = "الكمية المطلوبة من بعض المنتجات أكبر من المتاح."
		}
		image := v.Image
		if image == "" {
			image = publicProduct(p).Image
		}
		lines = append(lines, Line{Product: p, Variant: v, Quantity: it.Quantity})
		variantName := ""
		if p.HasVariants != nil && *p.HasVariants {
			variantName = v.Name
		}
		view = append(view, CartLine{ProductID: p.ID, VariantID: v.ID, Name: p.Name, VariantName: variantName, Image: image, Quantity: it.Quantity,
			UnitPrice: v.Price, LineTotal: v.Price * money.Piasters(it.Quantity), Availability: availability(v.Stock)})
	}
	return lines, view, problems
}

// priceCart turns a stored cart into what the store shows: lines, totals and problems.
func (s *Service) priceCart(ctx context.Context, tid uuid.UUID, c cartRow) (Cart, []Line, *integrations.Integration, *integrations.Integration, error) {
	products, categories, err := s.catalogData(ctx, tid)
	if err != nil {
		return Cart{}, nil, nil, nil, err
	}
	apps, err := s.integrations.List(ctx, tid, "")
	if err != nil {
		return Cart{}, nil, nil, nil, err
	}
	st, err := s.settings.Get(ctx, tid)
	if err != nil {
		return Cart{}, nil, nil, nil, err
	}
	lines, view, problems := resolve(c.Items, products, categories)
	carrier := storeCarrier(apps)
	var payment *integrations.Integration
	if c.Payment != "" {
		if payment = paymentApp(apps, c.Payment); payment == nil {
			problems["payment"] = "طريقة الدفع هذه غير متاحة."
		}
	}
	in := PriceInput{Lines: lines, Carrier: carrier, Payment: payment, Plan: c.Plan, Governorate: c.Governorate, Area: c.Area,
		Deposit: depositRule(st.OrderFlow), Today: s.today()}
	if code := discounts.NormalizeCode(c.Coupon); code != "" {
		if d, ok := s.discounts.FindByCode(ctx, tid, code); ok {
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
		Coupon: c.Coupon, Totals: totals, Problems: problems, OrderNumber: c.OrderNumber}
	return cart, lines, carrier, payment, nil
}

// CreateCart starts a cart, optionally with lines.
func (s *Service) CreateCart(ctx context.Context, tid uuid.UUID, patch CartPatch) (Cart, error) {
	var id uuid.UUID
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `INSERT INTO storefront_carts (tenant_id) VALUES ($1) RETURNING id`, tid).Scan(&id)
	})
	if err != nil {
		return Cart{}, err
	}
	return s.UpdateCart(ctx, tid, id, patch)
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

// ErrCartOrdered is a change to a cart that already became an order.
var ErrCartOrdered = errors.New("cart already ordered")

// UpdateCart applies a patch and returns the cart priced again.
func (s *Service) UpdateCart(ctx context.Context, tid, id uuid.UUID, p CartPatch) (Cart, error) {
	var c cartRow
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		if c, err = loadCart(ctx, tx, tid, id, true); err != nil {
			return err
		}
		if c.OrderNumber != "" {
			return ErrCartOrdered
		}
		if p.Items != nil {
			if c.Items, err = cleanItems(*p.Items); err != nil {
				return err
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
		set(&c.Coupon, p.Coupon, 40)
		set(&c.Name, p.Name, 120)
		set(&c.Phone, p.Phone, 20)
		items, _ := json.Marshal(c.Items)
		_, err = tx.Exec(ctx, `UPDATE storefront_carts SET items = $3, governorate = $4, area = $5, payment_method = $6, plan = $7,
			coupon = $8, customer_name = $9, customer_phone = $10, updated_at = NOW() WHERE tenant_id = $1 AND id = $2`,
			tid, id, items, c.Governorate, c.Area, c.Payment, c.Plan, c.Coupon, c.Name, c.Phone)
		return err
	})
	if err != nil {
		return Cart{}, err
	}
	cart, _, _, _, err := s.priceCart(ctx, tid, c)
	return cart, err
}
