package orders

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/events"
)

// Suspect orders (owner 2026-12-25, page «الطلبات المشكوك فيها»). Doubt never refuses an order: a
// store order the check doubts is saved with its number and only held (shown status under_review),
// so no message goes out and nothing counts it until the merchant decides or releaseAt passes.

// Review is why and until when an order is held, and what was decided.
type Review struct {
	State   string   `json:"state"` // waiting | released | fake | duplicate
	Kind    string   `json:"kind"`  // duplicate | suspect
	Reasons []string `json:"reasons"`
	// DuplicateOf is the first order (id and number) when Kind is duplicate.
	DuplicateOf       string `json:"duplicateOf,omitempty"`
	DuplicateOfNumber string `json:"duplicateOfNumber,omitempty"`
	// ReleaseAt: the order goes on by itself then; empty waits for the merchant.
	ReleaseAt string `json:"releaseAt,omitempty"`
	// Flood: held in a wave of orders (flood.go), so it rings no bell of its own.
	Flood bool `json:"flood,omitempty"`

	stays bool // never goes on by itself: a script's orders wait for the merchant
}

// ErrTooManyTries refuses a store order past the checkout's limits that cannot be held instead: the
// store turned the review off, or the order waits for a transfer.
var ErrTooManyTries = errors.New("too many checkout tries")

// ErrCheckNeeded asks the buyer for the picture check before a doubted order is saved.
var ErrCheckNeeded = errors.New("buyer check needed")

// BuyerCheck is where the buyer stands with the picture check at the order button.
type BuyerCheck string

const (
	CheckAsk     BuyerCheck = "ask"     // the page can show it
	CheckPassed  BuyerCheck = "passed"  // solved
	CheckSkipped BuyerCheck = "skipped" // failed, closed or could not see it: the order is held
)

const (
	reviewWaiting   = "waiting"
	reviewReleased  = "released"
	reviewFake      = "fake"
	reviewDuplicate = "duplicate"

	// UnderReview is the shown status of a held order.
	UnderReview = "under_review"
)

// Held says the order waits in «الطلبات المشكوك فيها».
func Held(o FullOrder) bool {
	return o.Review != nil && o.Review.State == reviewWaiting && o.DeliveryStatus == "new"
}

// screen holds a new store order that looks like a duplicate, one the checkout already found suspect
// (its reasons), or one with enough weak signals. It never holds a number with a good record, an
// order paid in advance or one made in the dashboard, and a failure in the check itself lets the
// order through. A page with the picture check asks the buyer first: solving it lifts the weak signals
// only, a strong one still holds the order.
func screen(s *step, suspect []string, check BuyerCheck, cart uuid.UUID) error {
	o := &s.order
	rs := s.settings.Review
	if s.actor.Member || o.Channel != "store" || goodRecord(*o) {
		return nil
	}
	if !rs.On || PaymentPlanOf(*o) != "cod" {
		if len(suspect) > 0 {
			return ErrTooManyTries
		}
		return nil
	}
	sp, err := s.tx.Begin(s.ctx)
	if err != nil {
		return err
	}
	found, err := suspicion(s, sp, suspect, cart)
	if err != nil {
		slog.Error("orders: review check failed, the order goes on", "order", o.OrderNumber, "error", err)
		return sp.Rollback(s.ctx)
	}
	if err := sp.Commit(s.ctx); err != nil {
		return err
	}
	if found != nil && found.Kind == "suspect" {
		switch check {
		case CheckAsk:
			return ErrCheckNeeded
		case CheckPassed:
			if !found.stays {
				return nil
			}
			found.Reasons = append(found.Reasons, "أتم العميل خطوة التحقق بالصورة")
		}
	}
	if found != nil {
		s.hold(*found)
		if found.Flood {
			return tellFlood(s)
		}
	}
	return nil
}

// suspicion is why the order should be held, nil when nothing is wrong with it.
func suspicion(s *step, tx pgx.Tx, suspect []string, cart uuid.UUID) (*Review, error) {
	// A script's tries and a wave wait for the merchant, whatever else is found.
	strong, flood := suspect, false
	if s.settings.Review.Flood && len(suspect) == 0 {
		var err error
		if flood, err = inFlood(s, tx); err != nil {
			return nil, err
		}
		if flood {
			strong = []string{"وصل ضمن موجة طلبات غير معتادة من أرقام جديدة"}
		}
	}
	if s.settings.Review.Duplicates {
		first, err := sameOrder(s.ctx, tx, s.tid, s.order)
		if err != nil {
			return nil, err
		}
		if first != nil {
			reason := "نفس الرقم ونفس المنتجات في الطلب %s خلال 24 ساعة"
			if first.otherQuantity {
				reason = "نفس الرقم ونفس المنتجات لكن بكمية مختلفة عن الطلب %s خلال 24 ساعة"
			}
			return &Review{Kind: "duplicate", DuplicateOf: first.id, DuplicateOfNumber: first.number,
				Reasons: append([]string{fmt.Sprintf(reason, first.number)}, strong...), Flood: flood, stays: len(strong) > 0}, nil
		}
	}
	if len(strong) > 0 {
		return &Review{Kind: "suspect", Reasons: strong, Flood: flood, stays: true}, nil
	}
	weak, err := weakSignals(s, tx, cart)
	if err != nil || len(weak) < weakNeeded {
		return nil, err
	}
	return &Review{Kind: "suspect", Reasons: weak}, nil
}

func goodRecord(o FullOrder) bool {
	return o.CustomerTier == customers.TierTrusted || o.CustomerTier == customers.TierGood ||
		o.CustomerPlatformTier == customers.PlatformTrusted || o.CustomerPlatformTier == customers.PlatformGood
}

// hold keeps the order out of the normal flow until the merchant decides or its time ends.
func (s *step) hold(r Review) {
	r.State = reviewWaiting
	if !r.stays {
		r.ReleaseAt = s.now.Add(time.Duration(s.settings.Review.HoldHours) * time.Hour).UTC().Format(time.RFC3339)
	}
	s.order.Review = &r
	s.note("message", "الطلب قيد المراجعة: "+strings.Join(r.Reasons, "، "))
}

type earlierOrder struct {
	id, number    string
	otherQuantity bool
}

// sameOrder finds the customer's first standing order within a day of this one with the same products.
func sameOrder(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o FullOrder) (*earlierOrder, error) {
	rows, err := tx.Query(ctx, `SELECT o2.id::text, o2.order_number,
			ARRAY(SELECT i.name || '|' || i.variant || '|' || SUM(i.quantity) FROM order_items i WHERE i.tenant_id = $1 AND i.order_id = o2.id GROUP BY i.name, i.variant)
		FROM orders o2 WHERE o2.tenant_id = $1 AND o2.customer_phone_digits IN ($2, '2' || $2) AND o2.id <> $3::uuid
			AND o2.created_at BETWEEN (SELECT created_at FROM orders WHERE tenant_id = $1 AND id = $3::uuid) - INTERVAL '1 day'
				AND (SELECT created_at FROM orders WHERE tenant_id = $1 AND id = $3::uuid) + INTERVAL '1 day'
			AND o2.delivery_status <> 'cancelled_before_ship' ORDER BY o2.created_at LIMIT 20`,
		tid, customers.NormalizePhone(o.CustomerPhone), o.ID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	want := itemKeys(o.Items)
	var found *earlierOrder
	for rows.Next() {
		var e earlierOrder
		var keys []string
		if err := rows.Scan(&e.id, &e.number, &keys); err != nil {
			return nil, err
		}
		slices.Sort(keys)
		if found == nil && slices.Equal(products(keys), products(want)) {
			e.otherQuantity = !slices.Equal(keys, want)
			found = &e
		}
	}
	return found, rows.Err()
}

// itemKeys is each product of an order with its quantity: "name|variant|quantity", sorted.
func itemKeys(items []OrderItem) []string {
	count := map[string]int{}
	for _, it := range items {
		count[it.Name+"|"+it.Variant] += it.Quantity
	}
	keys := make([]string, 0, len(count))
	for k, n := range count {
		keys = append(keys, fmt.Sprintf("%s|%d", k, n))
	}
	slices.Sort(keys)
	return keys
}

// products drops the quantities of itemKeys.
func products(keys []string) []string {
	out := make([]string, 0, len(keys))
	for _, k := range keys {
		out = append(out, k[:strings.LastIndexByte(k, '|')])
	}
	slices.Sort(out)
	return out
}

// stepRelease: the order is real, so its normal confirmation starts now.
func stepRelease(s *step, _ ActionInput) error {
	s.endReview(reviewReleased)
	s.log("delivery", "انتهت مراجعة الطلب، وبدأ تأكيده")
	return startConfirmation(s)
}

// stepMarkFake cancels a held order that is not real; Block also blocks the customer.
func stepMarkFake(s *step, in ActionInput) error {
	if err := s.dropHeld(reviewFake, "طلب وهمي"); err != nil || !in.Block {
		return err
	}
	phone := customers.NormalizePhone(s.order.CustomerPhone)
	tag, err := s.tx.Exec(s.ctx, `UPDATE customers SET blocked = true, blocked_reason = 'طلب وهمي' WHERE tenant_id = $1 AND `+samePhone, s.tid, phone)
	if err == nil && tag.RowsAffected() == 0 { // deleted while the order was held
		_, err = s.tx.Exec(s.ctx, `INSERT INTO customers (tenant_id, name, phone, governorate, blocked, blocked_reason) VALUES ($1, $2, $3, $4, true, 'طلب وهمي')`,
			s.tid, s.order.CustomerName, phone, s.order.CustomerGovernorate)
	}
	if err != nil {
		return err
	}
	s.log("delivery", "حُظر رقم العميل")
	return events.Notify(s.ctx, s.tx, s.tid, "customers.changed", nil)
}

// stepDropDuplicate cancels the second copy of an order the customer placed twice, only while the
// first one still stands: the customer is never left with no order.
func stepDropDuplicate(s *step, _ ActionInput) error {
	var stands bool
	if err := s.tx.QueryRow(s.ctx, `SELECT EXISTS (SELECT 1 FROM orders WHERE tenant_id = $1 AND id = coco_uuid($2)
		AND delivery_status <> 'cancelled_before_ship')`, s.tid, s.order.Review.DuplicateOf).Scan(&stands); err != nil {
		return err
	}
	if !stands { // another copy may still stand for the customer
		other, err := sameOrder(s.ctx, s.tx, s.tid, s.order)
		if err != nil {
			return err
		}
		stands = other != nil
	}
	if !stands {
		return refuse("الطلب الأول أُلغي أو حُذف، فهذا هو الطلب الوحيد للعميل.")
	}
	return s.dropHeld(reviewDuplicate, "طلب مكرر")
}

// dropHeld cancels a held order and gives its discount code its use back.
func (s *step) dropHeld(state, reason string) error {
	if err := stepCancel(s, ActionInput{Reason: reason}); err != nil {
		return err
	}
	s.endReview(state)
	// Its cart was neither abandoned nor recovered.
	if _, err := s.tx.Exec(s.ctx, `DELETE FROM abandoned_carts a USING storefront_carts c WHERE a.tenant_id = $1 AND c.tenant_id = $1
		AND a.cart_id = c.id AND c.order_id = coco_uuid($2)`, s.tid, s.order.ID); err != nil {
		return err
	}
	return discounts.CountUseInTx(s.ctx, s.tx, s.tid, s.order.DiscountCode, -1)
}

func (s *step) endReview(state string) {
	r := *s.order.Review
	r.State, r.ReleaseAt = state, ""
	s.order.Review = &r
}

// reopenReview: a dropped order opened again is a real order from now on.
func (s *step) reopenReview() error {
	if r := s.order.Review; r == nil || (r.State != reviewFake && r.State != reviewDuplicate) {
		return nil
	}
	s.endReview(reviewReleased)
	return discounts.CountUseInTx(s.ctx, s.tx, s.tid, s.order.DiscountCode, 1)
}

// releaseDue lets the held orders nobody touched go on, once their time ends.
func (s *Store) releaseDue(ctx context.Context, tx pgx.Tx, tid uuid.UUID, now time.Time) error {
	ids, err := orderIDs(ctx, tx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND sweep_due AND delivery_status = 'new'
		AND review->>'state' = 'waiting' AND NULLIF(review->>'releaseAt', '')::timestamptz <= $2 ORDER BY created_at LIMIT 100`, tid, now)
	if err != nil {
		return err
	}
	for _, id := range ids {
		st, err := s.beginStep(ctx, tx, tid, id, Actor{Name: "تلقائيًا"})
		if errors.Is(err, ErrNotFound) {
			continue
		}
		if err != nil {
			return err
		}
		if !Held(st.order) {
			continue // the merchant decided between the search and the lock
		}
		if err := stepRelease(st, ActionInput{}); err != nil {
			return err
		}
		if _, err := s.finishStep(st); err != nil {
			return err
		}
	}
	return nil
}

// readReviewCounts fills the counters of the suspect orders page's tabs.
func readReviewCounts(ctx context.Context, tx pgx.Tx, tid uuid.UUID, out TabCounts) error {
	var waiting, duplicate, done int
	err := tx.QueryRow(ctx, `SELECT COUNT(*), COUNT(*) FILTER (WHERE review->>'kind' = 'duplicate'),
			(SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND review IS NOT NULL AND review->>'state' <> 'waiting')
		FROM orders WHERE tenant_id = $1 AND status_view = 'under_review'`, tid).Scan(&waiting, &duplicate, &done)
	out["waiting"], out["duplicate"], out["done"] = waiting, duplicate, done
	return err
}
