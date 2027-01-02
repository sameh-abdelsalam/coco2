package integrations

import (
	"strings"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/money"
)

// The server checks every saved payment or shipping setting (2026-12-01 review): before, only the
// billing mode was checked, so a negative price, a discount above 100% or a wrong courier number
// from any client went straight into the prices of every order.

var (
	appKinds    = map[string]bool{"payment": true, "shipping": true}
	costRules   = map[string]bool{"store": true, "customer_full": true, "customer_half": true, "customer_fixed": true}
	pickupModes = map[string]bool{"none": true, "per_visit": true, "per_shipment": true}
)

// ValidKind reports whether an app kind is one CoCo Orders has.
func ValidKind(kind string) bool { return appKinds[kind] }

func negative(p *money.Piasters) bool { return p != nil && *p < 0 }

func pricesInvalid(p ShippingPrices) bool {
	return negative(p.Price) || negative(p.Cost) || negative(p.ReturnPrice) || negative(p.ExchangePrice)
}

func policyInvalid(p CostPolicy) bool {
	return (p.Rule != "" && !costRules[p.Rule]) || p.FixedAmount < 0
}

// latinDigits stores the numbers customers and couriers are reached or paid on in English digits,
// however they were typed.
func (s *IntegrationSettings) latinDigits() {
	for i := range s.Accounts {
		s.Accounts[i] = egypt.LatinDigits(s.Accounts[i])
	}
	for i := range s.HiddenAccounts {
		s.HiddenAccounts[i] = egypt.LatinDigits(s.HiddenAccounts[i])
	}
	for i := range s.Couriers {
		s.Couriers[i].Phone = egypt.LatinDigits(s.Couriers[i].Phone)
	}
	s.ContactPhone = egypt.LatinDigits(s.ContactPhone)
}

// Validate checks the settings of one app and returns one message per field (the same keys the
// settings pages show their errors under).
func (s IntegrationSettings) Validate() map[string]string {
	errs := map[string]string{}
	if len([]rune(s.ShownName)) > 40 {
		errs["shownName"] = "الاسم 40 حرفًا على الأكثر."
	}
	if s.ExtraFee < 0 || negative(s.MaxOrderValue) {
		errs["extraFee"] = "المبالغ لا تكون أقل من صفر."
	}
	if len(s.Accounts) > 10 {
		errs["accounts"] = "عشرة أرقام أو حسابات على الأكثر."
	}
	for _, a := range s.Accounts {
		if len([]rune(strings.TrimSpace(a))) > 80 {
			errs["accounts"] = "طريقة التحويل 80 حرفًا على الأكثر."
		}
	}
	if len(s.Couriers) > 200 {
		errs["couriers"] = "200 مندوب على الأكثر."
	}
	for _, c := range s.Couriers {
		name := strings.TrimSpace(c.Name)
		if name == "" || len([]rune(name)) > 80 {
			errs["couriers"] = "اكتب اسم كل مندوب."
		} else if c.Phone != "" && !customers.IsEgyptMobile(c.Phone) {
			errs["couriers"] = "رقم المندوب " + name + " غير صحيح."
		}
	}
	if f := s.Fees; f != nil {
		if (f.PickupMode != "" && !pickupModes[f.PickupMode]) || f.PickupFee < 0 {
			errs["pickupFee"] = "راجع رسوم استلام الشحنات."
		}
		if f.CollectionPercent < 0 || f.CollectionPercent > 100 || f.CollectionFixed < 0 {
			errs["collectionFees"] = "نسبة التحصيل تكون من 0 إلى 100، والمبلغ لا يكون أقل من صفر."
		}
	}
	if p := s.Policies; p != nil {
		if negative(p.FreeShippingFrom) {
			errs["policies"] = "المبالغ لا تكون أقل من صفر."
		}
		if policyInvalid(p.Refusal) || policyInvalid(p.Returns) || policyInvalid(p.Exchange) || (p.StoreFault != nil && policyInvalid(*p.StoreFault)) {
			errs["policies"] = "راجع من يدفع رفض الاستلام والمرتجع والاستبدال."
		}
	}
	for gov, r := range s.Rates {
		if pricesInvalid(r.ShippingPrices) {
			errs["rate:"+gov] = "الأسعار لا تكون أقل من صفر."
		}
		for _, a := range r.Areas {
			if pricesInvalid(a.ShippingPrices) {
				errs["rate:"+gov] = "أسعار المناطق لا تكون أقل من صفر."
			}
		}
	}
	if s.Billing != nil {
		for k, v := range s.Billing.Validate() {
			errs[k] = v
		}
	}
	if s.Prepay != nil {
		for k, v := range s.Prepay.Validate() {
			errs[k] = v
		}
	}
	return errs
}
