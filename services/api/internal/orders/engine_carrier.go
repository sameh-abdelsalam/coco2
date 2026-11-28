package orders

import "strings"

// Side steps that do not move the order's status (plan PLAN_shipping_production_2026-11-28):
// assigning the shipment to a company or courier before shipping, and recording a printed
// waybill. They are not in ActionRules (no status button); each checks when it is allowed.
var sideSteps = map[string]struct {
	allowed func(FullOrder) string
	run     func(*step, ActionInput) error
}{
	"assign_carrier": {allowed: func(o FullOrder) string {
		switch o.DeliveryStatus {
		case "new", "confirmed", "processing":
			return ""
		}
		return "لا يمكن تغيير شركة الشحن أو المندوب بعد تسليم الطلب للشحن."
	}, run: stepAssignCarrier},
	"label_printed": {allowed: func(o FullOrder) string {
		switch o.DeliveryStatus {
		case "cancelled_before_ship":
			return "الطلب ملغي."
		}
		if strings.TrimSpace(o.Carrier) == "" {
			return "اختر شركة الشحن أو المندوب أولًا."
		}
		return ""
	}, run: stepLabelPrinted},
}

func stepAssignCarrier(s *step, in ActionInput) error {
	id, label := strings.TrimSpace(in.Carrier), strings.TrimSpace(in.CarrierLabel)
	if id == "" || label == "" || len([]rune(label)) > 120 || len(id) > 160 {
		return refuse("اختر شركة الشحن أو المندوب.")
	}
	if s.order.Carrier == id && s.order.CarrierLabel == label {
		return nil
	}
	s.order.Carrier, s.order.CarrierLabel = id, label
	s.log("carrier", "أُسند الطلب إلى "+label)
	return nil
}

func stepLabelPrinted(s *step, _ ActionInput) error {
	s.log("label", "طُبعت بوليصة الشحن مع "+s.order.CarrierLabel)
	return nil
}
