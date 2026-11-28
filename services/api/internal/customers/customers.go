package customers

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"strings"

	"koko/services/api/internal/platform/money"
)

// PhoneError is the one wrong-number message, identical to PHONE_ERROR in the dashboard (src/lib/phone.ts).
const PhoneError = "رقم الهاتف غير صحيح.\nرقم الهاتف المصري 11 رقمًا ويبدأ بأحد الأرقام 010 أو 011 أو 012 أو 015."

var egyptMobileRe = regexp.MustCompile(`^01[0125]\d{8}$`)

var (
	ErrNotFound    = errors.New("العميل غير موجود.")
	ErrPhoneExists = errors.New("رقم الموبايل مسجّل لعميل آخر بالفعل.")
)

// NormalizePhone keeps digits only and turns Arabic-Indic digits into Latin ones, like phoneDigits in the dashboard.
func NormalizePhone(p string) string {
	var b strings.Builder
	for _, r := range p {
		switch {
		case r >= '0' && r <= '9':
			b.WriteRune(r)
		case r >= '٠' && r <= '٩':
			b.WriteRune('0' + (r - '٠'))
		}
	}
	return b.String()
}

// IsEgyptMobile reports an 11-digit number starting with 010, 011, 012 or 015.
func IsEgyptMobile(p string) bool {
	return egyptMobileRe.MatchString(NormalizePhone(p))
}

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
}

// DeliveryRateOf is the delivery rate in percent; a customer without history counts as 100%.
func DeliveryRateOf(c Customer) int {
	done := c.DeliveredOrders + c.RefusedOrders
	if done == 0 {
		return 100
	}
	return int(math.Round(float64(c.DeliveredOrders) / float64(done) * 100))
}

// BlockedMessage is what the store shows a blocked number at checkout (neutral, in the store's name).
const BlockedMessage = "لا يمكن إتمام الطلب من هذا الرقم. تواصل مع المتجر لإتمام طلبك."

// IsBlocked reports a number the store refuses: blocked by hand, or refused at least
// autoBlockRefusals orders (0 turns the automatic block off). Same rule as isCustomerBlocked in
// the dashboard (src/lib/customers-store.ts).
func IsBlocked(c Customer, autoBlockRefusals int) bool {
	return c.Blocked || (autoBlockRefusals > 0 && c.RefusedOrders >= autoBlockRefusals)
}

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
