package orders

import "coco/services/api/internal/platform/money"

type OrderItem struct {
	Name      string         `json:"name"`
	Variant   string         `json:"variant,omitempty"`
	Quantity  int            `json:"quantity"`
	UnitPrice money.Piasters `json:"unitPrice"`
	Image     string         `json:"image,omitempty"`
	// VariantID is the catalog variant the line was made for (stock moves by it, audit A40);
	// kept on the server only.
	VariantID string `json:"-"`
}

type OrderEvent struct {
	At   string `json:"at"`
	Kind string `json:"kind"`
	Text string `json:"text"`
}

type MoneyEntry struct {
	ID        string         `json:"id"`
	At        string         `json:"at"`
	Kind      string         `json:"kind"` // transfer | credit | cod_collected | refund | remittance | compensation | charge
	Amount    money.Piasters `json:"amount"`
	Fee       money.Piasters `json:"fee,omitempty"`
	Channel   string         `json:"channel,omitempty"`
	Reference string         `json:"reference,omitempty"`
	By        string         `json:"by,omitempty"`
	Note      string         `json:"note,omitempty"`
}

type TransferCheck struct {
	State      string         `json:"state"` // awaiting | checking | matched | failed
	Amount     money.Piasters `json:"amount"`
	Channel    string         `json:"channel"`
	Deadline   string         `json:"deadline"`
	Reference  string         `json:"reference,omitempty"`
	FailReason string         `json:"failReason,omitempty"`
	RemindedAt string         `json:"remindedAt,omitempty"`
	// SenderPhone is the number the customer says the money came from (2026-12-02); used in matching.
	SenderPhone string `json:"senderPhone,omitempty"`
	// StartedAt, TimeoutMinutes and RemindAfter (minutes, 0: no reminder) are the method's rules when
	// the transfer started (PrepaySettings), kept so a later settings change never moves it.
	StartedAt      string `json:"startedAt,omitempty"`
	TimeoutMinutes int    `json:"timeoutMinutes,omitempty"`
	RemindAfter    int    `json:"remindAfter,omitempty"`
}

type ConfirmationCheck struct {
	State        string `json:"state"`   // manual | sending | waiting_reply | no_reply | change_requested | declined | send_failed | call_needed | confirm_blocked | confirmed
	Channel      string `json:"channel"` // whatsapp | phone | trusted | manual
	SentAt       string `json:"sentAt,omitempty"`
	CustomerNote string `json:"customerNote,omitempty"`
	Reminders    int    `json:"reminders,omitempty"` // confirm reminders sent (wa_messages.confirmReminder)
	// Why is the line written when the confirmation stopped on the merchant (ActionNeedOf's problem);
	// Fix names what to do about a message that did not reach the customer (sendFixes).
	Why string `json:"why,omitempty"`
	Fix string `json:"fix,omitempty"`
	// AutoOff: the store did not send the message by itself when the order came (automatic sending off).
	AutoOff bool `json:"autoOff,omitempty"`
}

type LostRecord struct {
	Kind          string          `json:"kind"`   // lost | damaged
	Bearer        string          `json:"bearer"` // carrier | store | split
	CarrierAmount *money.Piasters `json:"carrierAmount,omitempty"`
	GoodsCost     money.Piasters  `json:"goodsCost"`
	ShippingCost  money.Piasters  `json:"shippingCost"`
	Resolution    string          `json:"resolution,omitempty"` // resend | refund
	ResendOrderID string          `json:"resendOrderId,omitempty"`
}

type OrderAttribution struct {
	Source      string `json:"source,omitempty"`
	Medium      string `json:"medium,omitempty"`
	Campaign    string `json:"campaign,omitempty"`
	Content     string `json:"content,omitempty"`
	Term        string `json:"term,omitempty"`
	ClickID     string `json:"clickId,omitempty"`
	LandingPage string `json:"landingPage,omitempty"`
}

type FullOrder struct {
	ID                      string      `json:"id"`
	OrderNumber             string      `json:"orderNumber"`
	Date                    string      `json:"date"`
	Channel                 string      `json:"channel,omitempty"` // store | manual
	Source                  string      `json:"source"`
	SourceLabel             string      `json:"sourceLabel"`
	SourceColor             string      `json:"sourceColor"`
	CustomerName            string      `json:"customerName"`
	CustomerPhone           string      `json:"customerPhone"`
	CustomerCity            string      `json:"customerCity"`
	CustomerAltPhone        string      `json:"customerAltPhone,omitempty"`
	CustomerGovernorate     string      `json:"customerGovernorate,omitempty"`
	CustomerArea            string      `json:"customerArea,omitempty"`
	CustomerAddress         string      `json:"customerAddress,omitempty"`
	CustomerDeliveredOrders *int        `json:"customerDeliveredOrders,omitempty"`
	CustomerRefusedOrders   *int        `json:"customerRefusedOrders,omitempty"`
	CustomerOpenOrders      *int        `json:"customerOpenOrders,omitempty"`
	Items                   []OrderItem `json:"items,omitempty"`
	DeliverySuccessRate     int         `json:"deliverySuccessRate"`
	// The customer's tier when the confirmation started (customer_rating, migration 0034).
	CustomerTier string `json:"customerTier,omitempty"`
	// The platform tier at the same moment (platform_rating, migration 0089).
	CustomerPlatformTier string `json:"customerPlatformTier,omitempty"`
	// The merchant marked this refusal as the courier's mistake: it leaves the platform rating.
	RefusalDisputed     bool               `json:"refusalDisputed,omitempty"`
	ItemsCount          int                `json:"itemsCount"`
	ItemsSummary        string             `json:"itemsSummary"`
	Total               money.Piasters     `json:"total"`
	Currency            string             `json:"currency"`
	PaymentMethod       string             `json:"paymentMethod"` // online | cod
	PaymentStatus       string             `json:"paymentStatus"`
	PaymentStatusLabel  string             `json:"paymentStatusLabel"`
	DeliveryStatus      string             `json:"deliveryStatus"`
	DeliveryStatusLabel string             `json:"deliveryStatusLabel"`
	StatusView          string             `json:"statusView,omitempty"`
	PaymentPlan         string             `json:"paymentPlan,omitempty"` // cod | wallet | deposit
	DepositAmount       money.Piasters     `json:"depositAmount,omitempty"`
	Transfer            *TransferCheck     `json:"transfer,omitempty"`
	Ledger              []MoneyEntry       `json:"ledger,omitempty"`
	PreviousDue         money.Piasters     `json:"previousDue,omitempty"`
	DiscountCode        string             `json:"discountCode,omitempty"`
	CodeDiscount        money.Piasters     `json:"codeDiscount,omitempty"`
	ConfirmedBy         string             `json:"confirmedBy,omitempty"` // manual | auto
	CancelledBy         string             `json:"cancelledBy,omitempty"` // manual | auto
	Lost                *LostRecord        `json:"lost,omitempty"`
	Confirmation        *ConfirmationCheck `json:"confirmation,omitempty"`
	StockHeld           bool               `json:"stockHeld,omitempty"`
	Carrier             string             `json:"carrier"`
	PaymentChannel      string             `json:"paymentChannel,omitempty"`
	PaidAmount          money.Piasters     `json:"paidAmount,omitempty"`
	ShippingFee         money.Piasters     `json:"shippingFee,omitempty"`
	// ShippingCost is what the trip costs the store, kept at shipping; nil: not shipped, or no price was set. Read only.
	ShippingCost        *money.Piasters   `json:"shippingCost,omitempty"`
	CustomerHasWhatsApp *bool             `json:"customerHasWhatsApp,omitempty"`
	Notes               string            `json:"notes,omitempty"`
	CarrierLabel        string            `json:"carrierLabel"`
	TrackingNumber      string            `json:"trackingNumber"`
	Attribution         *OrderAttribution `json:"attribution,omitempty"`
	History             []OrderEvent      `json:"history,omitempty"`
	// Pricing is how the total was made; nil on orders saved before 2026-12-02.
	Pricing *OrderPricing `json:"pricing,omitempty"`
	// Review is set on an order that was held as suspect (review.go).
	Review *Review `json:"review,omitempty"`
}

// OrderPricing keeps every amount the order's total was made from (owner, 2026-12-01: the order
// page shows each one). Products, shipping, code discount and the carried amount are also kept in
// their own columns; this adds what was lost before.
type OrderPricing struct {
	Products     money.Piasters `json:"products"`
	CodeDiscount money.Piasters `json:"codeDiscount,omitempty"`
	// CodePercent is the percent a percent code gave (10 = 10%), so an edit counts it on the new products.
	CodePercent     money.Piasters `json:"codePercent,omitempty"`
	PrepaidDiscount money.Piasters `json:"prepaidDiscount,omitempty"`
	Shipping        money.Piasters `json:"shipping"`
	FreeShipping    bool           `json:"freeShipping,omitempty"`
	CodFee          money.Piasters `json:"codFee,omitempty"`
	ExtraFee        money.Piasters `json:"extraFee,omitempty"`
	Carried         money.Piasters `json:"carried,omitempty"`
	Total           money.Piasters `json:"total"`
}

type MoneySummaryResult struct {
	Plan            string         `json:"plan"`
	Transferred     money.Piasters `json:"transferred"`
	Collected       money.Piasters `json:"collected"`
	Refunded        money.Piasters `json:"refunded"`
	Net             money.Piasters `json:"net"`
	PrepaidRequired money.Piasters `json:"prepaidRequired"`
	PrepaidMissing  money.Piasters `json:"prepaidMissing"`
	DueOnDelivery   money.Piasters `json:"dueOnDelivery"`
	HeldByCarrier   money.Piasters `json:"heldByCarrier"`
	RemittedNet     money.Piasters `json:"remittedNet"`
	RemittanceFees  money.Piasters `json:"remittanceFees"`
	Compensation    money.Piasters `json:"compensation"`
	Charges         money.Piasters `json:"charges"`
}
