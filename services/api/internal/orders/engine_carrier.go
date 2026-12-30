package orders

import (
	"context"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/platform/money"
)

// Side steps that do not move the order's status (owner, 2026-11-28):
// assigning the shipment to a company or courier before shipping, writing its tracking number once
// it is out, and recording a printed waybill. They are not in ActionRules (no status button); each checks when it is allowed.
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
	"set_tracking": {allowed: func(o FullOrder) string {
		if o.DeliveryStatus == "shipped" {
			return ""
		}
		return "رقم التتبع يُكتب للطلب الذي خرج للشحن فقط."
	}, run: stepSetTracking},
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

func stepSetTracking(s *step, in ActionInput) error {
	t := strings.TrimSpace(in.TrackingNumber)
	if t == "" || t == "-" || len([]rune(t)) > 100 {
		return refuse("اكتب رقم التتبع كما أعطته شركة الشحن.")
	}
	if s.order.TrackingNumber == t {
		return nil
	}
	// A shipment made through the company's own system has its number from the company: another one
	// typed over it would hide the company's delivery from the order (DeliveredByCarrier).
	var live string
	err := s.tx.QueryRow(s.ctx, `SELECT tracking_number FROM carrier_shipments WHERE tenant_id = $1 AND order_id = coco_uuid($2)
		AND status NOT IN ('cancelled', 'returned', 'lost_or_damaged') ORDER BY created_at DESC LIMIT 1`, s.tid, s.order.ID).Scan(&live)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if err == nil && live != t {
		return refuse("رقم التتبع لهذا الطلب من شركة الشحن: %s", live)
	}
	s.order.TrackingNumber = t
	s.log("carrier", "رقم التتبع "+t)
	return nil
}

func stepLabelPrinted(s *step, _ ActionInput) error {
	s.log("label", "طُبعت بوليصة الشحن مع "+s.order.CarrierLabel)
	return nil
}

// DeliveredByCarrier records the delivery a linked shipping company reported, in its transaction. Only
// when nothing is left to decide: the order is out with this very shipment, and the company says it
// collected exactly what was due (or nothing was due). Anything else waits for a person.
func (s *Store) DeliveredByCarrier(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id, tracking string, collected *money.Piasters) error {
	st, err := s.beginStep(ctx, tx, tid, id, Actor{})
	if errors.Is(err, ErrNotFound) {
		return nil // deleted since
	}
	if err != nil {
		return err
	}
	st.actor.Name = st.order.CarrierLabel
	due := MoneySummary(st.order).DueOnDelivery
	if st.order.TrackingNumber != tracking || CheckAction(WithDerived(st.order), "deliver", st.rules) != "" ||
		(due > 0 && (collected == nil || *collected != due)) {
		return nil
	}
	if err := stepDeliver(st, ActionInput{}); err != nil {
		return err
	}
	_, err = s.finishStep(st)
	return err
}
