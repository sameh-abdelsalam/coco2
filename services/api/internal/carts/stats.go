package carts

import (
	"context"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/money"
)

// Count is one row of a breakdown: a name, how many carts, how many came back, and their value.
type Count struct {
	Key       string         `json:"key"`
	Carts     int            `json:"carts"`
	Recovered int            `json:"recovered"`
	Value     money.Piasters `json:"value"`
}

// Stats is the abandoned carts report for a period: totals, the amount the recovery messages
// brought back, and where customers leave (checkout step, products, source, campaign, governorate).
type Stats struct {
	From            string         `json:"from"`
	To              string         `json:"to"`
	Abandoned       int            `json:"abandoned"`
	RecoveredWA     int            `json:"recoveredWhatsapp"`
	RecoveredSelf   int            `json:"recoveredSelf"`
	RecoveryRate    float64        `json:"recoveryRate"` // % of carts that became orders
	AbandonedValue  money.Piasters `json:"abandonedValue"`
	RecoveredValue  money.Piasters `json:"recoveredValue"`      // every recovered order
	RecoveredByMsgs money.Piasters `json:"recoveredByMessages"` // orders that came back after a message
	MessagesSent    int            `json:"messagesSent"`
	// Cart values by state, and carts still waiting that stopped at the shipping step (2026-11-29,
	// the dashboard's summary card).
	StillAbandonedValue money.Piasters `json:"stillAbandonedValue"`
	RecoveredWAValue    money.Piasters `json:"recoveredWhatsappValue"`
	RecoveredSelfValue  money.Piasters `json:"recoveredSelfValue"`
	StopAtShipping      int            `json:"stopAtShipping"`
	BySteps             []Count        `json:"bySteps"`
	ByProducts          []Count        `json:"byProducts"`
	BySources           []Count        `json:"bySources"`
	ByCampaigns         []Count        `json:"byCampaigns"`
	ByGovernorates      []Count        `json:"byGovernorates"`
}

// Stats reads the report for carts registered between from and to (inclusive dates).
func (s *Store) Stats(ctx context.Context, tid uuid.UUID, from, to time.Time) (Stats, error) {
	out := Stats{From: from.Format("2006-01-02"), To: to.Format("2006-01-02")}
	end := to.AddDate(0, 0, 1)
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT COUNT(*),
				COUNT(*) FILTER (WHERE status = 'recovered_whatsapp'), COUNT(*) FILTER (WHERE status = 'recovered_self'),
				COALESCE(SUM(value), 0)::bigint, COALESCE(SUM(recovered_total), 0)::bigint,
				COALESCE(SUM(recovered_total) FILTER (WHERE status = 'recovered_whatsapp'), 0)::bigint, COALESCE(SUM(messages_sent), 0)::bigint,
				COALESCE(SUM(value) FILTER (WHERE status = 'abandoned'), 0)::bigint, COALESCE(SUM(value) FILTER (WHERE status = 'recovered_whatsapp'), 0)::bigint,
				COALESCE(SUM(value) FILTER (WHERE status = 'recovered_self'), 0)::bigint, COUNT(*) FILTER (WHERE status = 'abandoned' AND step = 'shipping')
			FROM abandoned_carts WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3`, tid, from, end).
			Scan(&out.Abandoned, &out.RecoveredWA, &out.RecoveredSelf, &out.AbandonedValue, &out.RecoveredValue, &out.RecoveredByMsgs, &out.MessagesSent,
				&out.StillAbandonedValue, &out.RecoveredWAValue, &out.RecoveredSelfValue, &out.StopAtShipping); err != nil {
			return err
		}
		if out.Abandoned > 0 {
			out.RecoveryRate = float64(out.RecoveredWA+out.RecoveredSelf) * 100 / float64(out.Abandoned)
		}
		breakdown := func(expr string, dst *[]Count) error {
			rows, err := tx.Query(ctx, `SELECT `+expr+` AS k, COUNT(*), COUNT(*) FILTER (WHERE status <> 'abandoned'), COALESCE(SUM(value), 0)::bigint
				FROM abandoned_carts WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3
				GROUP BY k ORDER BY 2 DESC LIMIT 10`, tid, from, end)
			if err != nil {
				return err
			}
			defer rows.Close()
			*dst = []Count{}
			for rows.Next() {
				var c Count
				if err := rows.Scan(&c.Key, &c.Carts, &c.Recovered, &c.Value); err != nil {
					return err
				}
				*dst = append(*dst, c)
			}
			return rows.Err()
		}
		if err := breakdown(`step`, &out.BySteps); err != nil {
			return err
		}
		if err := breakdown(`COALESCE(NULLIF(source, ''), 'direct')`, &out.BySources); err != nil {
			return err
		}
		if err := breakdown(`COALESCE(NULLIF(attribution->>'campaign', ''), '-')`, &out.ByCampaigns); err != nil {
			return err
		}
		if err := breakdown(`COALESCE(NULLIF(governorate, ''), '-')`, &out.ByGovernorates); err != nil {
			return err
		}
		// Products: one row per product name in the carts' items.
		rows, err := tx.Query(ctx, `SELECT i->>'name' AS k, COUNT(DISTINCT a.id), COUNT(DISTINCT a.id) FILTER (WHERE a.status <> 'abandoned'),
				COALESCE(SUM(ROUND((i->>'unitPrice')::numeric * 100 * (i->>'quantity')::numeric)), 0)::bigint
			FROM abandoned_carts a, jsonb_array_elements(a.items) i
			WHERE a.tenant_id = $1 AND a.created_at >= $2 AND a.created_at < $3
			GROUP BY k ORDER BY 2 DESC LIMIT 10`, tid, from, end)
		if err != nil {
			return err
		}
		defer rows.Close()
		out.ByProducts = []Count{}
		for rows.Next() {
			var c Count
			if err := rows.Scan(&c.Key, &c.Carts, &c.Recovered, &c.Value); err != nil {
				return err
			}
			out.ByProducts = append(out.ByProducts, c)
		}
		return rows.Err()
	})
	return out, err
}

// Stats serves GET /admin/carts/stats?from=YYYY-MM-DD&to=YYYY-MM-DD (default: the last 30 days).
func (h *Handler) Stats(w http.ResponseWriter, r *http.Request) {
	// Cairo days (as every report): a cart left after midnight in Egypt counts on that day.
	now := time.Now().In(egypt.Cairo)
	to := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, egypt.Cairo)
	from := to.AddDate(0, 0, -29)
	if v, err := time.ParseInLocation("2006-01-02", r.URL.Query().Get("from"), egypt.Cairo); err == nil {
		from = v
	}
	if v, err := time.ParseInLocation("2006-01-02", r.URL.Query().Get("to"), egypt.Cairo); err == nil {
		to = v
	}
	if to.Before(from) || from.AddDate(0, 0, 366).Before(to) {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "اختر فترة صحيحة.", nil)
		return
	}
	st, err := h.store.Stats(r.Context(), auth.TenantID(r), from, to)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": st})
}
