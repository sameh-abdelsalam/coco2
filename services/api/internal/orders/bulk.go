package orders

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
)

// Bulk steps, same as BulkStatusDialog and BulkShipDialog: each order runs through the engine in
// its own transaction and is checked again right before it changes, so one refused order never
// stops or undoes the others.

// BulkSteps are the simple steps that can run on many orders at once. Steps that need details per
// order (refusal, return, exchange, lost, a lower amount on delivery, refunds, reopening) are never here.
var BulkSteps = map[string]bool{"confirm": true, "send_confirmation": true, "remind_transfer": true, "process": true, "deliver": true, "cancel": true,
	"release": true, "mark_fake": true, "drop_duplicate": true}

// BulkResult lists the orders that changed and the ones left as they were, with why.
type BulkResult struct {
	Succeeded []BulkItem `json:"succeeded"`
	Skipped   []BulkItem `json:"skipped"`
}

// BulkItem is one order of a bulk result.
type BulkItem struct {
	ID          string `json:"id"`
	OrderNumber string `json:"orderNumber"`
	Reason      string `json:"reason,omitempty"`
}

// RunBulk applies one step to many orders. Delivery in bulk is always the full amount due.
func (s *Store) RunBulk(ctx context.Context, tid uuid.UUID, ids []string, action string, in ActionInput, actor Actor) (BulkResult, error) {
	res := BulkResult{Succeeded: []BulkItem{}, Skipped: []BulkItem{}}
	if !BulkSteps[action] {
		return res, &StepError{Message: "هذه الخطوة لا تكون لعدة طلبات معًا."}
	}
	if action == "cancel" && in.Reason == "" {
		return res, &StepError{Message: "اختر سبب الإلغاء."}
	}
	in.Collected = nil   // full amount
	ids = uniqueIDs(ids) // the same order twice must not get two reminders or two messages
	rule, _ := RuleOf(action)
	for _, id := range ids {
		v, err := s.Get(ctx, tid, id)
		if errors.Is(err, ErrNotFound) {
			res.Skipped = append(res.Skipped, BulkItem{ID: id, Reason: ErrNotFound.Error()})
			continue
		}
		if err != nil {
			return res, err
		}
		item := BulkItem{ID: id, OrderNumber: v.OrderNumber}
		if !hasAction(v.Actions, action) {
			item.Reason = fmt.Sprintf("الطلب «%s»، و«%s» غير متاح له.", v.DeliveryStatusLabel, rule.Label)
			res.Skipped = append(res.Skipped, item)
			continue
		}
		if _, err := s.RunAction(ctx, tid, id, action, in, actor); err != nil {
			var se *StepError
			if !errors.As(err, &se) {
				return res, err
			}
			item.Reason = se.Message
			res.Skipped = append(res.Skipped, item)
			continue
		}
		res.Succeeded = append(res.Succeeded, item)
	}
	return res, nil
}

// uniqueIDs keeps the first of each id, in order.
func uniqueIDs(ids []string) []string {
	seen := map[string]bool{}
	out := ids[:0]
	for _, id := range ids {
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}

// RunBulkShip hands many orders to one carrier; only orders being prepared can ship.
func (s *Store) RunBulkShip(ctx context.Context, tid uuid.UUID, ids []string, carrier, carrierLabel string, actor Actor) (BulkResult, error) {
	res := BulkResult{Succeeded: []BulkItem{}, Skipped: []BulkItem{}}
	if carrier == "" {
		return res, &StepError{Message: "اختر شركة الشحن أو المندوب."}
	}
	ids = uniqueIDs(ids)
	for _, id := range ids {
		v, err := s.Get(ctx, tid, id)
		if errors.Is(err, ErrNotFound) {
			res.Skipped = append(res.Skipped, BulkItem{ID: id, Reason: ErrNotFound.Error()})
			continue
		}
		if err != nil {
			return res, err
		}
		item := BulkItem{ID: id, OrderNumber: v.OrderNumber}
		if v.DeliveryStatus != "processing" {
			item.Reason = fmt.Sprintf("الطلب «%s»، والشحن يكون للطلبات «قيد التجهيز».", v.DeliveryStatusLabel)
			res.Skipped = append(res.Skipped, item)
			continue
		}
		_, err = s.RunAction(ctx, tid, id, "ship", ActionInput{Carrier: carrier, CarrierLabel: carrierLabel}, actor)
		var se *StepError
		switch {
		case err == nil:
			res.Succeeded = append(res.Succeeded, item)
		case errors.As(err, &se):
			item.Reason = se.Message
			res.Skipped = append(res.Skipped, item)
		default:
			return res, err
		}
	}
	return res, nil
}

func hasAction(list []AvailableAction, id string) bool {
	for _, a := range list {
		if a.ID == id {
			return true
		}
	}
	return false
}
