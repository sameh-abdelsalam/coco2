-- Phone digits kept as plain columns (load test 2026-12-03, quality P01). Row-level security lets
-- PostgreSQL use an index only for comparisons it knows leak nothing; regexp_replace() and ->> are
-- not such, so every comparison on regexp_replace(phone) or transfer->>'state' read the whole store
-- (the customers page of a store with 200,000 orders took 7 s, the worker's sweep 0.75 s per store).
-- A stored generated column is compared with plain "=", which can use its index.

ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS customer_phone_digits TEXT
        GENERATED ALWAYS AS (regexp_replace(customer_phone, '[^0-9]', '', 'g')) STORED,
    ADD COLUMN IF NOT EXISTS customer_alt_phone_digits TEXT
        GENERATED ALWAYS AS (regexp_replace(customer_alt_phone, '[^0-9]', '', 'g')) STORED,
    -- The worker's sweep has something to do for this order (orders/sweep.go).
    ADD COLUMN IF NOT EXISTS sweep_due BOOLEAN
        GENERATED ALWAYS AS (COALESCE(transfer->>'state' IN ('awaiting', 'checking', 'failed'), false)
            OR (delivery_status = 'new' AND COALESCE(confirmation->>'sentAt', '') <> '')) STORED;

ALTER TABLE customers
    ADD COLUMN IF NOT EXISTS phone_digits TEXT
        GENERATED ALWAYS AS (regexp_replace(phone, '[^0-9]', '', 'g')) STORED,
    ADD COLUMN IF NOT EXISTS alt_phone_digits TEXT
        GENERATED ALWAYS AS (regexp_replace(alt_phone, '[^0-9]', '', 'g')) STORED;

-- Earlier cases carried to the customer's next order (orders/exchange.go, returns/store.go).
ALTER TABLE return_cases
    ADD COLUMN IF NOT EXISTS customer_phone_digits TEXT
        GENERATED ALWAYS AS (regexp_replace(customer_phone, '[^0-9]', '', 'g')) STORED;

DROP INDEX IF EXISTS idx_orders_phone_digits;
DROP INDEX IF EXISTS idx_orders_alt_phone_digits;
DROP INDEX IF EXISTS idx_customers_phone_digits;
DROP INDEX IF EXISTS idx_customers_alt_phone_digits;
DROP INDEX IF EXISTS idx_orders_rating;

CREATE INDEX IF NOT EXISTS idx_orders_phone_digits ON orders (tenant_id, customer_phone_digits, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_alt_phone_digits ON orders (tenant_id, customer_alt_phone_digits)
    WHERE customer_alt_phone_digits <> '';
CREATE INDEX IF NOT EXISTS idx_customers_phone_digits ON customers (tenant_id, phone_digits);
CREATE INDEX IF NOT EXISTS idx_customers_alt_phone_digits ON customers (tenant_id, alt_phone_digits)
    WHERE alt_phone_digits <> '';
CREATE INDEX IF NOT EXISTS idx_orders_rating ON orders (tenant_id, customer_phone_digits, created_at DESC)
    WHERE delivery_status IN ('delivered', 'partial_return', 'full_return', 'exchanged', 'delivery_refused');
CREATE INDEX IF NOT EXISTS idx_return_cases_carried ON return_cases (tenant_id, customer_phone_digits)
    WHERE money_status = 'carried_forward' AND carried_to_order = '';
CREATE INDEX IF NOT EXISTS idx_orders_sweep_due ON orders (tenant_id) WHERE sweep_due;

-- customer_rating (0034) reads the column; the rules are unchanged.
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
      AND o.customer_phone_digits = p_phone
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

-- koko_refresh_customer_tier (0047) finds the customers through the column.
CREATE OR REPLACE FUNCTION koko_refresh_customer_tier(p_tenant UUID, p_digits TEXT) RETURNS void
LANGUAGE sql AS $$
    UPDATE customers c SET tier = koko_customer_tier(c.tenant_id, c.phone, c.blocked)
     WHERE c.tenant_id = p_tenant AND c.phone_digits = p_digits
       AND c.tier IS DISTINCT FROM koko_customer_tier(c.tenant_id, c.phone, c.blocked)
$$;
