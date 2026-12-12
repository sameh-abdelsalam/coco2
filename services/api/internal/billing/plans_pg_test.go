package billing

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// Plans show per month and saving; 6 and 9 months renew at the lower price paid before, 3 months does not.
func TestPlanViewsLockPrice(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "store-"+suffix, "المالك", "", "owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	prices := map[string]int{"3m": 3900, "6m": 7500, "9m": 10000}
	var views []PlanView
	err = db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		for _, p := range []struct {
			plan   string
			amount int
		}{{"3m", 3000}, {"9m", 9000}} {
			if _, err := tx.Exec(ctx, `INSERT INTO subscription_payments (tenant_id, amount_piasters, method, mobile, plan, months, status, paid_at)
				VALUES ($1, $2, 'card', '01000000000', $3, 3, 'paid', NOW())`, u.TenantID, p.amount*100, p.plan); err != nil {
				return err
			}
		}
		views, err = planViews(ctx, tx, u.TenantID, prices)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]PlanView{
		"3m": {Price: 3900, Months: 3, PerMonth: 1300},
		"6m": {Price: 7500, Months: 7, PerMonth: 1071, Saving: 1600},
		"9m": {Price: 9000, Months: 12, PerMonth: 750, Saving: 6600, Locked: true},
	}
	for _, v := range views {
		w := want[v.ID]
		if v.Price != w.Price || v.Months != w.Months || v.PerMonth != w.PerMonth || v.Saving != w.Saving || v.Locked != w.Locked {
			t.Errorf("%s: %+v", v.ID, v)
		}
	}
}

// A fully refunded payment does not lock its old lower price for the next renewal.
func TestPlanViewsRefundedDoesNotLock(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "refund-"+suffix, "المالك", "", "refund-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	prices := map[string]int{"3m": 3900, "6m": 7500, "9m": 10000}
	var views []PlanView
	err = db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO subscription_payments (tenant_id, amount_piasters, refunded_piasters, method, mobile, plan, months, status, paid_at)
			VALUES ($1, 900000, 900000, 'card', '01000000000', '9m', 12, 'paid', NOW())`, u.TenantID); err != nil {
			return err
		}
		views, err = planViews(ctx, tx, u.TenantID, prices)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, v := range views {
		if v.ID == "9m" && (v.Price != 10000 || v.Locked) {
			t.Fatalf("refunded payment locked the price: %+v", v)
		}
	}
}
