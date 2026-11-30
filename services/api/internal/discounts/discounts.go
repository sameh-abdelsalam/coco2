package discounts

import (
	"errors"
	"fmt"
	"regexp"
	"time"

	"koko/services/api/internal/platform/money"
)

var (
	ErrNotFound   = errors.New("كود الخصم غير موجود.")
	ErrCodeExists = errors.New("يوجد كود خصم بنفس الاسم.")
)

var codeRe = regexp.MustCompile(`^[A-Z0-9]+(-[A-Z0-9]+)*$`)

// Discount mirrors the dashboard Discount type. Value is a percent (10 = 10%) or a fixed amount in pounds;
// both are kept in hundredths (money.Piasters), so a percent like 12.5 stays exact too.
type Discount struct {
	ID          string          `json:"id"`
	Number      string          `json:"number"` // unified numbering (migration 0021)
	Code        string          `json:"code"`
	Type        string          `json:"type"` // percent | fixed
	Value       money.Piasters  `json:"value"`
	MinSubtotal *money.Piasters `json:"minSubtotal,omitempty"`
	MaxUses     *int            `json:"maxUses,omitempty"`
	Used        int             `json:"used"`
	Active      bool            `json:"active"`
	StartsAt    string          `json:"startsAt,omitempty"`
	EndsAt      string          `json:"endsAt,omitempty"`
}

var stateLabels = map[string]string{
	"active":    "نشط",
	"scheduled": "مجدول",
	"expired":   "منتهي",
	"used_up":   "استُنفد",
	"stopped":   "موقوف",
}

// StateOf matches discountState in the dashboard; today is yyyy-mm-dd.
func StateOf(d Discount, today string) string {
	if !d.Active {
		return "stopped"
	}
	if d.StartsAt != "" && d.StartsAt > today {
		return "scheduled"
	}
	if d.EndsAt != "" && d.EndsAt < today {
		return "expired"
	}
	if d.MaxUses != nil && d.Used >= *d.MaxUses {
		return "used_up"
	}
	return "active"
}

// Amount is what the code takes off the products subtotal, never more than the subtotal.
func Amount(d Discount, subtotal money.Piasters) money.Piasters {
	off := d.Value
	if d.Type == "percent" {
		off = subtotal.Percent(int64(d.Value))
	}
	return min(off, subtotal)
}

// BlockedReason explains why the code cannot be used on this subtotal, or returns "".
func BlockedReason(d Discount, subtotal money.Piasters, today string) string {
	st := StateOf(d, today)
	if st != "active" {
		return fmt.Sprintf("الكوبون %s %s.", d.Code, stateLabels[st])
	}
	if d.MinSubtotal != nil && subtotal < *d.MinSubtotal {
		return fmt.Sprintf("الكوبون %s للطلبات من %s ج.م فأكثر.", d.Code, formatEGP(*d.MinSubtotal))
	}
	return ""
}

func formatEGP(p money.Piasters) string {
	if p%100 == 0 {
		return fmt.Sprintf("%d", p/100)
	}
	return fmt.Sprintf("%.2f", p.EGP())
}

// Validate returns one message per field, the same texts as the create discount page.
// used is how many times the saved code was already used (0 for a new code).
func Validate(d Discount, used int) map[string]string {
	errs := map[string]string{}
	if !codeRe.MatchString(NormalizeCode(d.Code)) {
		errs["code"] = "الكود يجب أن يكون حروفًا إنجليزية وأرقامًا فقط بدون مسافات."
	}
	if d.Type != "percent" && d.Type != "fixed" {
		errs["type"] = "اختر نوع الخصم."
	}
	switch {
	case d.Value <= 0 && d.Type == "percent":
		errs["value"] = "اكتب نسبة الخصم."
	case d.Value <= 0:
		errs["value"] = "اكتب مبلغ الخصم."
	case d.Type == "percent" && d.Value > 100*100:
		errs["value"] = "نسبة الخصم لا تزيد على 100%."
	}
	if d.MaxUses != nil && *d.MaxUses < used {
		errs["maxUses"] = fmt.Sprintf("استُخدم الكود %d مرة، فلا يمكن أن يقل الحد الأقصى عن ذلك.", used)
	}
	return errs
}

// cairo is the day start and end dates are counted in (days are Cairo days).
var cairo = func() *time.Location {
	if loc, err := time.LoadLocation("Africa/Cairo"); err == nil {
		return loc
	}
	return time.FixedZone("EET", 2*60*60)
}()

// Today is the Cairo date (yyyy-mm-dd) start and end dates are compared against, the same day
// the dashboard shows (discounts-store.ts), so the two never disagree after midnight.
func Today() string { return time.Now().In(cairo).Format("2006-01-02") }
