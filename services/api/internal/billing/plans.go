package billing

import (
	"context"
	"errors"
	"math"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// The three subscription plans (owner 2026-12-10): every feature in every plan; a longer plan gets
// gift months, a lower price per month and a locked price on renewal. Prices are set in the platform
// panel (platform_settings price_3m, price_6m, subscription_price for 9 months); these are the defaults.
type planDef struct {
	ID         string
	Paid, Gift int // months paid for, months added free
	Default    int // EGP
	Locks      bool
}

var plans = []planDef{
	{ID: "3m", Paid: 3, Default: 3900},
	{ID: "6m", Paid: 6, Gift: 1, Default: 7500, Locks: true},
	{ID: "9m", Paid: 9, Gift: 3, Default: 10000, Locks: true},
}

// TrialDays is the free week every new store starts with (owner 2026-12-10), all features open.
const TrialDays = 7

var errNoPlan = errors.New("billing: unknown plan")

func planByID(id string) (planDef, bool) {
	for _, p := range plans {
		if p.ID == id {
			return p, true
		}
	}
	return planDef{}, false
}

// PlanView is one plan as the subscription page shows it.
type PlanView struct {
	ID         string `json:"id"`
	PaidMonths int    `json:"paidMonths"`
	GiftMonths int    `json:"giftMonths"`
	Months     int    `json:"months"`
	Price      int    `json:"price"`
	PerMonth   int    `json:"perMonth"`
	// Saving is against buying the same months on the 3-month plan, in EGP.
	Saving int `json:"saving"`
	// Locked: the store renews this plan at the price it paid before, lower than today's.
	Locked bool `json:"locked"`
	// LocksPrice: buying it keeps this price on every renewal of the same plan.
	LocksPrice bool `json:"locksPrice"`
}

// Prices are today's plan prices: the platform panel's, else the defaults (9 months: the server's).
func (s *Store) Prices(ctx context.Context) (map[string]int, error) {
	var p3, p6, p9 int
	err := s.pool.QueryRow(ctx, `SELECT COALESCE((SELECT price_3m FROM platform_settings), $1),
		COALESCE((SELECT price_6m FROM platform_settings), $2), COALESCE((SELECT subscription_price FROM platform_settings), $3)`,
		plans[0].Default, plans[1].Default, s.price).Scan(&p3, &p6, &p9)
	return map[string]int{"3m": p3, "6m": p6, "9m": p9}, err
}

// SetPrices stores the plan prices set in the platform panel.
func (s *Store) SetPrices(ctx context.Context, p map[string]int) error {
	for _, id := range []string{"3m", "6m", "9m"} {
		if p[id] < 1 || p[id] > 1_000_000 {
			return errNoPlan
		}
	}
	_, err := s.pool.Exec(ctx, `INSERT INTO platform_settings (id, price_3m, price_6m, subscription_price) VALUES (TRUE, $1, $2, $3)
		ON CONFLICT (id) DO UPDATE SET price_3m = $1, price_6m = $2, subscription_price = $3`, p["3m"], p["6m"], p["9m"])
	return err
}

// planViews prices every plan for one store, inside its tenant transaction: a plan it paid for
// before, whose plan locks the price, renews at that older price while it is lower. A payment
// refunded in full locks nothing: its months were taken back with its money.
func planViews(ctx context.Context, tx pgx.Tx, tid uuid.UUID, prices map[string]int) ([]PlanView, error) {
	locked := map[string]int{}
	rows, err := tx.Query(ctx, `SELECT DISTINCT ON (plan) plan, amount_piasters / 100 FROM subscription_payments
		WHERE tenant_id = $1 AND status = 'paid' AND method <> 'platform' AND amount_piasters > 0 AND refunded_piasters < amount_piasters ORDER BY plan, paid_at DESC, created_at DESC`, tid)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var plan string
		var amount int
		if err := rows.Scan(&plan, &amount); err != nil {
			rows.Close()
			return nil, err
		}
		locked[plan] = amount
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	base := float64(prices["3m"]) / float64(plans[0].Paid)
	out := make([]PlanView, 0, len(plans))
	for _, p := range plans {
		v := PlanView{ID: p.ID, PaidMonths: p.Paid, GiftMonths: p.Gift, Months: p.Paid + p.Gift, Price: prices[p.ID], LocksPrice: p.Locks}
		if old, ok := locked[p.ID]; ok && p.Locks && old > 0 && old < v.Price {
			v.Price, v.Locked = old, true
		}
		v.PerMonth = int(math.Round(float64(v.Price) / float64(v.Months)))
		if s := int(math.Round(base*float64(v.Months))) - v.Price; s > 0 {
			v.Saving = s
		}
		out = append(out, v)
	}
	return out, nil
}
