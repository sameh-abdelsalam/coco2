DROP INDEX IF EXISTS idx_orders_sweep_due;
DROP INDEX IF EXISTS idx_orders_rating;
DROP INDEX IF EXISTS idx_customers_alt_phone_digits;
DROP INDEX IF EXISTS idx_customers_phone_digits;
DROP INDEX IF EXISTS idx_orders_alt_phone_digits;
DROP INDEX IF EXISTS idx_orders_phone_digits;

-- The functions as they were (0034, 0047), before the columns go.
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

CREATE OR REPLACE FUNCTION koko_refresh_customer_tier(p_tenant UUID, p_digits TEXT) RETURNS void
LANGUAGE sql AS $$
    UPDATE customers c SET tier = koko_customer_tier(c.tenant_id, c.phone, c.blocked)
     WHERE c.tenant_id = p_tenant AND regexp_replace(c.phone, '[^0-9]', '', 'g') = p_digits
       AND c.tier IS DISTINCT FROM koko_customer_tier(c.tenant_id, c.phone, c.blocked)
$$;

DROP INDEX IF EXISTS idx_return_cases_carried;
ALTER TABLE return_cases DROP COLUMN IF EXISTS customer_phone_digits;
ALTER TABLE customers DROP COLUMN IF EXISTS alt_phone_digits, DROP COLUMN IF EXISTS phone_digits;
ALTER TABLE orders DROP COLUMN IF EXISTS sweep_due, DROP COLUMN IF EXISTS customer_alt_phone_digits,
    DROP COLUMN IF EXISTS customer_phone_digits;
CREATE INDEX IF NOT EXISTS idx_orders_phone_digits
    ON orders (tenant_id, regexp_replace(customer_phone, '[^0-9]', '', 'g'), created_at);
CREATE INDEX IF NOT EXISTS idx_orders_alt_phone_digits
    ON orders (tenant_id, regexp_replace(customer_alt_phone, '[^0-9]', '', 'g')) WHERE customer_alt_phone <> '';
CREATE INDEX IF NOT EXISTS idx_customers_phone_digits
    ON customers (tenant_id, regexp_replace(phone, '[^0-9]', '', 'g'));
CREATE INDEX IF NOT EXISTS idx_customers_alt_phone_digits
    ON customers (tenant_id, regexp_replace(alt_phone, '[^0-9]', '', 'g')) WHERE alt_phone <> '';
CREATE INDEX IF NOT EXISTS idx_orders_rating
    ON orders (tenant_id, (regexp_replace(customer_phone, '[^0-9]', '', 'g')), created_at DESC)
    WHERE delivery_status IN ('delivered', 'partial_return', 'full_return', 'exchanged', 'delivery_refused');
