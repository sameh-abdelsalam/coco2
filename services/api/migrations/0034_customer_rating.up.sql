-- Customer delivery rating (owner, 2026-11-29). The one place the rating and the tier are
-- decided: the customers list and its tabs, the order engine (confirmation, process), the store
-- checkout and cart recovery all read customer_rating(). It is computed live from the orders, never
-- stored, so it cannot drift.
--
-- Counted orders: the customer's finished orders (delivered, returned, exchanged, refused) of the
-- last rateWindowMonths months, at most the newest rateWindowOrders of them. A returned or exchanged
-- order counts as delivered (the customer received it) and only raises the return rate.
--   rate = delivered / (delivered + refused) * 100
-- Tiers, first match wins:
--   blocked   blocked by hand, or refusals >= autoBlockRefusals (0 turns the automatic block off)
--   new       no counted order
--   critical  rate < 50, or refusals in the last 30 days >= criticalRefusals30d
--   trusted   delivered >= minDeliveredForTrusted and rate >= trustedRate
--   good      rate >= 75
--   risky     otherwise (50 to 74)
-- Settings (defaults when not saved): confirmation.trustedRate 90, orderFlow.autoBlockRefusals 3,
-- minDeliveredForTrusted 3, criticalRefusals30d 2, rateWindowOrders 10, rateWindowMonths 12.

CREATE OR REPLACE FUNCTION customer_rating(p_tenant UUID, p_phone TEXT, p_blocked BOOLEAN)
RETURNS TABLE (delivered INT, refused INT, returned INT, refused_30d INT, rate INT, return_rate INT, tier TEXT)
LANGUAGE sql STABLE AS $$
WITH cfg AS (
    SELECT
        COALESCE((s.confirmation->>'trustedRate')::numeric::int, 90) AS trusted_rate,
        COALESCE((s.order_flow->>'autoBlockRefusals')::numeric::int, 3) AS auto_block,
        COALESCE((s.order_flow->>'minDeliveredForTrusted')::numeric::int, 3) AS min_delivered,
        COALESCE((s.order_flow->>'criticalRefusals30d')::numeric::int, 2) AS critical_30d,
        GREATEST(COALESCE((s.order_flow->>'rateWindowOrders')::numeric::int, 10), 1) AS window_orders,
        GREATEST(COALESCE((s.order_flow->>'rateWindowMonths')::numeric::int, 12), 1) AS window_months
    FROM (SELECT 1) one LEFT JOIN store_settings s ON s.tenant_id = p_tenant
),
counted AS (
    SELECT o.delivery_status AS st, o.created_at
    FROM orders o, cfg
    WHERE o.tenant_id = p_tenant
      AND regexp_replace(o.customer_phone, '[^0-9]', '', 'g') = p_phone
      AND o.delivery_status IN ('delivered', 'partial_return', 'full_return', 'exchanged', 'delivery_refused')
      AND o.created_at > NOW() - make_interval(months => cfg.window_months)
    ORDER BY o.created_at DESC
    LIMIT (SELECT window_orders FROM cfg)
),
totals AS (
    SELECT
        COUNT(*) FILTER (WHERE st <> 'delivery_refused')::int AS d,
        COUNT(*) FILTER (WHERE st = 'delivery_refused')::int AS r,
        COUNT(*) FILTER (WHERE st IN ('partial_return', 'full_return', 'exchanged'))::int AS ret,
        COUNT(*) FILTER (WHERE st = 'delivery_refused' AND created_at > NOW() - INTERVAL '30 days')::int AS r30
    FROM counted
),
rated AS (
    SELECT t.*, CASE WHEN t.d + t.r = 0 THEN NULL ELSE round(t.d * 100.0 / (t.d + t.r))::int END AS pct
    FROM totals t
)
SELECT r.d, r.r, r.ret, r.r30, r.pct,
    CASE WHEN r.d = 0 THEN 0 ELSE round(r.ret * 100.0 / r.d)::int END,
    CASE
        WHEN COALESCE(p_blocked, false) OR (cfg.auto_block > 0 AND r.r >= cfg.auto_block) THEN 'blocked'
        WHEN r.d + r.r = 0 THEN 'new'
        WHEN r.pct < 50 OR (cfg.critical_30d > 0 AND r.r30 >= cfg.critical_30d) THEN 'critical'
        WHEN r.d >= cfg.min_delivered AND r.pct >= cfg.trusted_rate THEN 'trusted'
        WHEN r.pct >= 75 THEN 'good'
        ELSE 'risky'
    END
FROM rated r, cfg
$$;

-- The tier decided for an order when its confirmation started (shown on the order).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_tier TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_orders_rating
    ON orders (tenant_id, (regexp_replace(customer_phone, '[^0-9]', '', 'g')), created_at DESC)
    WHERE delivery_status IN ('delivered', 'partial_return', 'full_return', 'exchanged', 'delivery_refused');
