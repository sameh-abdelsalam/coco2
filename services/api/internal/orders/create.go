package orders

import (
	"math"
	"math/bits"
	"strings"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/platform/money"
)

// CreateRequest is a new order: from the dashboard's create-order page, a store checkout, or an
// exchange or resend. A dashboard order says only what was chosen; CreateFromDashboard has the
// server price it (Pricer) before saving, so the amounts below are always the server's.
type CreateRequest struct {
	// Channel is "store" for a store checkout (set by the server, never read from JSON); empty is
	// an order typed in the dashboard.
	Channel     string `json:"-"`
	Source      string `json:"source"`
	SourceLabel string `json:"sourceLabel"`
	SourceColor string `json:"sourceColor"`
	// Attribution is the visit's ad details (store orders; set by the server from the cart).
	Attribution *OrderAttribution `json:"-"`

	CustomerName        string `json:"customerName"`
	CustomerPhone       string `json:"customerPhone"`
	CustomerAltPhone    string `json:"customerAltPhone"`
	CustomerGovernorate string `json:"customerGovernorate"`
	CustomerArea        string `json:"customerArea"`
	CustomerAddress     string `json:"customerAddress"`
	CustomerHasWhatsApp *bool  `json:"customerHasWhatsApp"`

	Items []OrderItem `json:"items"`
	Notes string      `json:"notes"`

	Total        money.Piasters `json:"total"`
	ShippingFee  money.Piasters `json:"shippingFee"`
	PreviousDue  money.Piasters `json:"previousDue"`
	DiscountCode string         `json:"discountCode"`
	// ShippingManual: the merchant typed ShippingFee instead of the shipping method's price.
	ShippingManual bool `json:"shippingManual"`
	// AddCarried: collect what the customer owes from earlier returns with this order.
	AddCarried bool `json:"addCarried"`
	// ItemPricesManual: the lines carry the merchant's own piece prices (an imported file);
	// otherwise every line takes its catalog price.
	ItemPricesManual bool `json:"itemPricesManual"`

	Carrier      string `json:"carrier"`
	CarrierLabel string `json:"carrierLabel"`
	// Pricing is how the server made the total (set by the server, never read from JSON).
	Pricing *OrderPricing `json:"-"`
	// StartConfirmed: the merchant already confirmed with the customer by phone.
	StartConfirmed bool `json:"startConfirmed"`

	PaymentPlan    string         `json:"paymentPlan"` // cod | wallet | deposit
	PaymentChannel string         `json:"paymentChannel"`
	DepositAmount  money.Piasters `json:"depositAmount"`
	// Suspect: reasons the store's checkout already found; the order is held for review (review.go).
	Suspect []string `json:"-"`
	// Check is where the buyer stands with the picture check (captcha): "" the store page has none.
	Check BuyerCheck `json:"-"`
	// CartID is the store cart the order came from, for the check's signals (signals.go).
	CartID uuid.UUID `json:"-"`
	// Numbers taken beforehand (TakeNumbers); empty: taken with the order.
	Numbers Numbers `json:"-"`
	// Transfer is set for wallet and deposit plans: the wallet used, and whether the money has
	// already arrived (then Reference is the transaction number).
	Transfer *TransferInput `json:"transfer"`
}

// TransferInput is the transfer of a new order: the wallet used, whether the money already arrived
// (then Reference is the transaction number), and the number it came from when known.
type TransferInput struct {
	Channel     string `json:"channel"`
	Arrived     bool   `json:"arrived"`
	Reference   string `json:"reference"`
	SenderPhone string `json:"senderPhone"`
}

// FieldErrors maps a form field to its message, the same keys the create page uses.
type FieldErrors map[string]string

// ProductsSubtotal is the price of the products before discounts and fees. Only read after
// Validate passed, which refuses amounts that do not fit in money.Piasters.
func (r CreateRequest) ProductsSubtotal() money.Piasters {
	var s money.Piasters
	for _, it := range r.Items {
		s += it.UnitPrice * money.Piasters(it.Quantity)
	}
	return s
}

// productsTotalFits is the lines' subtotal when every amount fits in money.Piasters. A quantity or
// price no real order carries would silently wrap every amount of the order (the total, the code
// discount, the ledger), so Validate refuses it as a products problem.
// ProductsTotalFits is productsTotalFits for the pricing quote, which sums the same lines.
func ProductsTotalFits(items []OrderItem) (money.Piasters, bool) { return productsTotalFits(items) }

func productsTotalFits(items []OrderItem) (money.Piasters, bool) {
	var sum uint64
	for _, it := range items {
		if it.Quantity < 1 || it.UnitPrice < 0 {
			return 0, false
		}
		hi, lo := bits.Mul64(uint64(it.UnitPrice), uint64(it.Quantity))
		if hi != 0 {
			return 0, false
		}
		next, carry := bits.Add64(sum, lo, 0)
		if carry != 0 || next > math.MaxInt64 {
			return 0, false
		}
		sum = next
	}
	return money.Piasters(sum), true
}

// Validate checks the request with the create page's messages (CreateOrderPage and
// use-order-payment.ts). The discount code is checked against the database when saving.
func (r CreateRequest) Validate() FieldErrors {
	e := FieldErrors{}
	if !customers.IsEgyptMobile(r.CustomerPhone) {
		e["phone"] = customers.PhoneError
	}
	if r.CustomerAltPhone != "" && !customers.IsEgyptMobile(r.CustomerAltPhone) {
		e["altPhone"] = customers.PhoneError
	}
	if strings.TrimSpace(r.CustomerName) == "" {
		e["name"] = "اكتب اسم العميل."
	}
	if r.CustomerGovernorate == "" {
		e["governorate"] = "اختر المحافظة."
	}
	if strings.TrimSpace(r.CustomerAddress) == "" {
		e["address"] = "اكتب العنوان بالتفصيل."
	}
	if len(r.Items) == 0 {
		e["products"] = "أضف منتجًا واحدًا على الأقل."
	}
	for _, it := range r.Items {
		if strings.TrimSpace(it.Name) == "" || it.Quantity < 1 || it.UnitPrice < 0 {
			e["products"] = "راجع المنتجات: الكمية واحد على الأقل والسعر صحيح."
		}
	}
	if _, ok := productsTotalFits(r.Items); !ok {
		e["products"] = "راجع المنتجات: الكمية واحد على الأقل والسعر صحيح."
	}
	if r.Carrier == "" {
		e["carrier"] = "ثبّت طريقة شحن من إدارة الشحن أولًا، ثم اخترها هنا."
	}
	if r.Total < 0 || r.ShippingFee < 0 || r.PreviousDue < 0 {
		e["total"] = "المبالغ لا تكون بالسالب."
	}
	switch r.PaymentPlan {
	case "cod":
	case "wallet", "deposit":
		if r.Transfer == nil || r.Transfer.Channel == "" {
			e["method"] = "اختر طريقة التحويل."
		} else if r.Transfer.Arrived && cleanReference(r.Transfer.Reference) == "" {
			e["reference"] = "اكتب رقم العملية كما يظهر في رسالة التحويل."
		}
		if r.PaymentPlan == "deposit" {
			if r.DepositAmount <= 0 {
				e["deposit"] = "اكتب مبلغ الدفع الجزئي."
			} else if r.DepositAmount >= r.Total {
				e["deposit"] = "الدفع الجزئي أقل من إجمالي الطلب. اختر «تحويل المبلغ كاملًا» إذا كان سيحوّل الكل."
			}
		}
	default:
		e["method"] = "اختر طريقة الدفع."
	}
	return e
}

// newOrder builds the order to save from a valid request (number, date and id come from the store).
func (r CreateRequest) newOrder(codeDiscount money.Piasters, prepay PrepaySettings, now time.Time) FullOrder {
	itemsCount := 0
	names := make([]string, 0, len(r.Items))
	for _, it := range r.Items {
		itemsCount += it.Quantity
		names = append(names, it.Name)
	}
	plan := r.PaymentPlan
	method := "cod"
	if plan == "wallet" {
		method = "online"
	}
	source, label, color := r.Source, r.SourceLabel, r.SourceColor
	if source == "" {
		source, label = "direct", "بدون إعلان"
	}
	channel := "manual"
	if r.Channel == "store" {
		channel = "store"
	}
	o := FullOrder{
		Channel:             channel,
		Source:              source,
		SourceLabel:         label,
		SourceColor:         color,
		CustomerName:        strings.TrimSpace(r.CustomerName),
		CustomerPhone:       customers.NormalizePhone(r.CustomerPhone), // Arabic digits converted: ratings and matching read digits
		CustomerAltPhone:    customers.NormalizePhone(r.CustomerAltPhone),
		CustomerCity:        r.CustomerGovernorate,
		CustomerGovernorate: r.CustomerGovernorate,
		CustomerArea:        r.CustomerArea,
		CustomerAddress:     strings.TrimSpace(r.CustomerAddress),
		CustomerHasWhatsApp: r.CustomerHasWhatsApp,
		DeliverySuccessRate: 100,
		Items:               r.Items,
		ItemsCount:          itemsCount,
		ItemsSummary:        strings.Join(names, " + "),
		Total:               r.Total,
		Currency:            money.Currency,
		PaymentMethod:       method,
		PaymentPlan:         plan,
		PaymentChannel:      r.PaymentChannel,
		ShippingFee:         r.ShippingFee,
		PreviousDue:         r.PreviousDue,
		CodeDiscount:        codeDiscount,
		DeliveryStatus:      "new",
		Carrier:             r.Carrier,
		CarrierLabel:        r.CarrierLabel,
		TrackingNumber:      "-",
		Notes:               strings.TrimSpace(r.Notes),
		Attribution:         r.Attribution,
		Pricing:             r.Pricing,
	}
	if codeDiscount > 0 {
		o.DiscountCode = r.DiscountCode
	}
	if plan == "deposit" {
		o.DepositAmount = min(r.DepositAmount, r.Total)
	}
	if plan != "cod" && r.Transfer != nil {
		required := MoneySummary(o).PrepaidRequired
		state := "awaiting"
		if r.Transfer.Arrived {
			state = "matched"
		}
		o.Transfer = startTransfer(prepay, now, r.Transfer.Channel, required)
		o.Transfer.State, o.Transfer.Reference = state, cleanReference(r.Transfer.Reference)
		o.Transfer.SenderPhone = strings.TrimSpace(r.Transfer.SenderPhone)
		if r.Transfer.Arrived {
			o.Ledger = []MoneyEntry{{Kind: "transfer", Amount: required, Channel: r.Transfer.Channel,
				Reference: cleanReference(r.Transfer.Reference), By: "إدخال يدوي"}}
		}
	}
	return o
}
