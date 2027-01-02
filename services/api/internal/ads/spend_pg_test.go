package ads

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/testdb"
)

func cairo(s string) time.Time {
	v, _ := time.ParseInLocation("2006-01-02", s, egypt.Cairo)
	return v
}

// A month's typed spend counts only for its days inside the period; the current month's covers its
// days so far.
func TestMonthShare(t *testing.T) {
	for name, c := range map[string]struct {
		month, start, end, now string
		days, of               int
	}{
		"whole month":    {"2026-11", "2026-11-01", "2026-12-01", "2027-01-10", 30, 30},
		"last week":      {"2026-11", "2026-11-24", "2026-12-01", "2027-01-10", 7, 30},
		"outside":        {"2026-10", "2026-11-01", "2026-12-01", "2027-01-10", 0, 31},
		"month so far":   {"2027-01", "2027-01-01", "2027-01-11", "2027-01-10", 10, 10},
		"week of so far": {"2027-01", "2027-01-04", "2027-01-11", "2027-01-10", 7, 10},
		"its last day":   {"2026-12", "2026-12-25", "2027-01-01", "2026-12-31", 7, 31},
	} {
		if days, of := monthShare(c.month, cairo(c.start), cairo(c.end), cairo(c.now)); days != c.days || of != c.of {
			t.Errorf("%s: %d of %d, want %d of %d", name, days, of, c.days, c.of)
		}
	}
}

// Meta's own figures replace the typed Meta spend, day by day; the other platforms keep theirs.
func TestSpendBetween(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "sp-"+suffix, "المالك", "", "sp-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	read := func() (map[string]CampaignSpend, bool) {
		out := map[string]CampaignSpend{}
		var partial bool
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			list, p, err := SpendBetween(ctx, tx, tid, cairo("2026-11-24"), cairo("2026-12-01"), cairo("2027-01-10"))
			partial = p
			for _, c := range list {
				out[c.Platform+"|"+c.Campaign] = c
			}
			return err
		}); err != nil {
			t.Fatal(err)
		}
		return out, partial
	}
	exec := func(sql string) {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error { _, err := tx.Exec(ctx, sql, tid); return err }); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO ad_spend (tenant_id, month, platform, campaign, amount) VALUES ($1, '2026-11', 'meta', 'عيد', 300000), ($1, '2026-11', 'tiktok', '', 60000)`)
	if got, partial := read(); got["meta|عيد"].Amount != 70000 || got["tiktok|"].Amount != 14000 || !partial {
		t.Fatalf("typed: %+v %v", got, partial)
	}
	exec(`INSERT INTO meta_ad_links (tenant_id, sealed_token, ad_account_id, currency) VALUES ($1, '\x00', 'act_1', 'EGP')`)
	exec(`INSERT INTO ad_spend_daily (tenant_id, day, campaign_id, campaign_name, spend_minor, currency, impressions, clicks) VALUES
		($1, '2026-11-23', 'c1', 'شتاء', 9000, 'EGP', 1, 1), ($1, '2026-11-24', 'c1', 'شتاء', 5000, 'EGP', 10, 2),
		($1, '2026-11-30', 'c1', 'شتاء', 2000, 'EGP', 5, 1), ($1, '2026-12-01', 'c1', 'شتاء', 8000, 'EGP', 1, 1)`)
	got, _ := read()
	if c := got["meta|شتاء"]; c.Amount != 7000 || c.Clicks != 3 || !c.FromMeta || len(got) != 2 || got["tiktok|"].Amount != 14000 {
		t.Fatalf("from Meta: %+v", got)
	}
}
