package orders

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/notify"
)

// noticeKinds maps a status the order moved to into the bell's kind. Only changes that happen
// without a team member (the customer on WhatsApp, the carrier, a matched transfer, the system)
// become notifications: a member already knows what they did.
var noticeKinds = map[string]string{
	"confirmed_manual": notify.KindOrderConfirmed, // the customer's WhatsApp reply
	"confirmed_auto":   notify.KindOrderConfirmed,
	"cancelled_manual": notify.KindOrderCancelled,
	"cancelled_auto":   notify.KindOrderCancelled,
	"action_needed":    notify.KindOrderFailed,
	"delivered":        notify.KindOrderDelivered,
	"delivery_refused": notify.KindOrderReturned,
	"full_return":      notify.KindOrderReturned,
	"partial_return":   notify.KindOrderReturned,
	"lost":             notify.KindOrderFailed,
}

// orderNotices adds the bell notifications for one saved step. Only a real change makes one (a carrier
// sending the same status twice changes nothing), so a status that comes back later is told again.
// why is what the order waits for, or this step's line in the activity log.
func orderNotices(ctx context.Context, tx pgx.Tx, tid uuid.UUID, actor Actor, created bool, before, after FullOrder, why string) error {
	// A new order is announced by its own notice (store_order), never again as a status change.
	if actor.Member || created {
		return nil
	}
	link := "/orders/" + after.ID
	body := after.CustomerName
	if kind, ok := noticeKinds[after.StatusView]; ok && after.StatusView != before.StatusView {
		title := StatusViewLabels[after.StatusView] + ": " + after.OrderNumber
		text := body
		if why != "" {
			text += ": " + why
		}
		if err := notify.AddInTx(ctx, tx, tid, kind, title, text, link, ""); err != nil {
			return err
		}
	}
	if after.PaymentStatus == "paid" && before.PaymentStatus != "paid" {
		return notify.AddInTx(ctx, tx, tid, notify.KindOrderPaid, "تم سداد الطلب: "+after.OrderNumber, body, link, "")
	}
	return nil
}
