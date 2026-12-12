package customers

import (
	"errors"
	"fmt"
	"strings"

	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/money"
)

// PhoneError is the one wrong-number message, identical to PHONE_ERROR in the dashboard (src/lib/phone.ts).
const PhoneError = egypt.PhoneError

var (
	ErrNotFound    = errors.New("العميل غير موجود.")
	ErrPhoneExists = errors.New("رقم الموبايل مسجّل لعميل آخر بالفعل.")
)

// NormalizePhone is the one stored form of a customer's mobile: English digits, with a +20 or
// 0020 prefix dropped, so the same number typed either way is one customer (a customer who writes
// +2010... was refused before, and a number saved with the prefix never matched its local form).
// IsEgyptMobile accepts that same typed form.
func NormalizePhone(p string) string { return egypt.SignInPhone(p) }

func IsEgyptMobile(p string) bool { return egypt.IsMobile(egypt.SignInPhone(p)) }

// Customer mirrors the dashboard Customer type field by field.
type Customer struct {
	ID              string `json:"id"`
	Number          string `json:"number"` // unified numbering (migration 0021)
	Name            string `json:"name"`
	Phone           string `json:"phone"`
	AltPhone        string `json:"altPhone,omitempty"`
	HasWhatsApp     bool   `json:"hasWhatsApp"`
	Governorate     string `json:"governorate"`
	Address         string `json:"address"`
	DeliveredOrders int    `json:"deliveredOrders"`
	RefusedOrders   int    `json:"refusedOrders"`
	ReturnedOrders  int    `json:"returnedOrders,omitempty"`
	OpenOrders      int    `json:"openOrders"`
	Notes           string `json:"notes,omitempty"`
	// Blocked by the merchant: the store refuses new orders from this number (migration 0030).
	Blocked       bool   `json:"blocked,omitempty"`
	BlockedReason string `json:"blockedReason,omitempty"`
	// Read-only totals of the customer's orders (same phone), filled by the list (2026-11-29), so
	// the customers page needs no copy of every order.
	OrdersCount   int            `json:"ordersCount"`
	TotalSpent    money.Piasters `json:"totalSpent"`
	LastOrderDate string         `json:"lastOrderDate,omitempty"`
	// The delivery rating and tier (customer_rating, migration 0034), read with the customer.
	Rating *Rating `json:"rating,omitempty"`
	// How the number did on the whole platform (platform_rating, migration 0089): counts and a tier only.
	Platform *PlatformRating `json:"platform,omitempty"`
}

// BlockedMessage is what the store shows a blocked number at checkout (neutral, in the store's name).
const BlockedMessage = "لا يمكن إتمام الطلب من هذا الرقم. تواصل مع المتجر لإتمام طلبك."

// BlockedText is why a customer is blocked, in one line for the dashboard. Same text as
// blockedText in src/lib/customers-store.ts.
func BlockedText(c Customer) string {
	if !c.Blocked {
		return fmt.Sprintf("عميل محظور تلقائيًا بعد رفض %d طلبات", c.RefusedOrders)
	}
	if r := strings.TrimSpace(c.BlockedReason); r != "" {
		return "عميل محظور: " + r
	}
	return "عميل محظور"
}

// Validate returns one message per field for the create and edit forms.
func Validate(c Customer) map[string]string {
	errs := map[string]string{}
	if strings.TrimSpace(c.Name) == "" {
		errs["name"] = "اكتب اسم العميل."
	}
	if !IsEgyptMobile(c.Phone) {
		errs["phone"] = PhoneError
	}
	if c.AltPhone != "" && !IsEgyptMobile(c.AltPhone) {
		errs["altPhone"] = PhoneError
	}
	if strings.TrimSpace(c.Governorate) == "" {
		errs["governorate"] = "اختر المحافظة."
	}
	return errs
}
