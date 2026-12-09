-- The platform-wide customer rating (owner, 2026-12-09). Every store sees, next to its own rating
-- of a customer, how that phone number did with all the stores on the platform: how many shipped
-- orders were received or refused, by how many stores, and the tier that gives. A store never sees
-- another store's name, orders or customers: the ledger below is read only by platform_rating(),
-- which returns counts and a tier.
--
-- phone_outcomes: one row per finished or cancelled order, keyed by the order, with the phone in one
-- Egyptian form (koko_phone_key: +20 / 0020 dropped, so 010..., +2010... and 002010... are one
-- number). Kept by a trigger on orders, so it never drifts. No row-level security on purpose: it is
-- the shared record; the app reads it only through platform_rating().
-- phone_blocks: which stores blocked the number by hand (customers.blocked), and since when.
--
-- A refusal the merchant marks as the courier's mistake (orders.refusal_disputed) stays in the
-- store's own record but leaves the platform rating, so one store or one courier cannot mark a
-- customer as risky for everyone.

CREATE OR REPLACE FUNCTION koko_phone_key(p TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN d LIKE '0020%' THEN '0' || substr(d, 5)
        WHEN d LIKE '20%' AND length(d) = 12 THEN '0' || substr(d, 3)
        ELSE d END
    FROM (SELECT regexp_replace(COALESCE(p, ''), '[^0-9]', '', 'g') AS d) x
$$;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS refusal_disputed BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS phone_outcomes (
    order_id  UUID PRIMARY KEY,
    tenant_id UUID NOT NULL,
    phone     TEXT NOT NULL,
    outcome   TEXT NOT NULL CHECK (outcome IN ('delivered', 'refused', 'cancelled')),
    at        TIMESTAMPTZ NOT NULL,
    disputed  BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_phone_outcomes_phone ON phone_outcomes (phone, at DESC);

CREATE TABLE IF NOT EXISTS phone_blocks (
    tenant_id UUID NOT NULL,
    phone     TEXT NOT NULL,
    at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (phone, tenant_id)
);

CREATE OR REPLACE FUNCTION koko_order_outcome(st TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN st IN ('delivered', 'partial_return', 'full_return', 'exchanged') THEN 'delivered'
        WHEN st = 'delivery_refused' THEN 'refused'
        WHEN st = 'cancelled_before_ship' THEN 'cancelled'
    END
$$;

CREATE OR REPLACE FUNCTION koko_track_outcome() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_outcome TEXT := koko_order_outcome(NEW.delivery_status);
    v_phone   TEXT := koko_phone_key(NEW.customer_phone);
BEGIN
    IF v_outcome IS NULL OR v_phone = '' THEN
        DELETE FROM phone_outcomes WHERE order_id = NEW.id;
    ELSE
        INSERT INTO phone_outcomes (order_id, tenant_id, phone, outcome, at, disputed)
        -- When the outcome happened: now on a status change, the order's date for one saved already finished.
        VALUES (NEW.id, NEW.tenant_id, v_phone, v_outcome, CASE WHEN TG_OP = 'INSERT' THEN NEW.created_at ELSE NOW() END, NEW.refusal_disputed)
        ON CONFLICT (order_id) DO UPDATE SET phone = EXCLUDED.phone, outcome = EXCLUDED.outcome, disputed = EXCLUDED.disputed,
            at = CASE WHEN phone_outcomes.outcome = EXCLUDED.outcome THEN phone_outcomes.at ELSE EXCLUDED.at END;
    END IF;
    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_track_outcome ON orders;
CREATE TRIGGER trg_track_outcome AFTER INSERT OR UPDATE OF delivery_status, customer_phone, refusal_disputed ON orders
    FOR EACH ROW EXECUTE FUNCTION koko_track_outcome();

CREATE OR REPLACE FUNCTION koko_untrack_outcome() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM phone_outcomes WHERE order_id = OLD.id;
    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_untrack_outcome ON orders;
CREATE TRIGGER trg_untrack_outcome AFTER DELETE ON orders FOR EACH ROW EXECUTE FUNCTION koko_untrack_outcome();

CREATE OR REPLACE FUNCTION koko_track_block() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        DELETE FROM phone_blocks WHERE tenant_id = OLD.tenant_id AND phone = koko_phone_key(OLD.phone)
            AND NOT (TG_OP = 'UPDATE' AND NEW.blocked AND koko_phone_key(NEW.phone) = koko_phone_key(OLD.phone));
    END IF;
    IF TG_OP <> 'DELETE' AND NEW.blocked AND koko_phone_key(NEW.phone) <> '' THEN
        INSERT INTO phone_blocks (tenant_id, phone) VALUES (NEW.tenant_id, koko_phone_key(NEW.phone))
        ON CONFLICT (phone, tenant_id) DO NOTHING;
    END IF;
    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_track_block ON customers;
CREATE TRIGGER trg_track_block AFTER INSERT OR UPDATE OF blocked, phone OR DELETE ON customers
    FOR EACH ROW EXECUTE FUNCTION koko_track_block();

-- What is already there.
INSERT INTO phone_outcomes (order_id, tenant_id, phone, outcome, at)
SELECT id, tenant_id, koko_phone_key(customer_phone), koko_order_outcome(delivery_status), updated_at
FROM orders
WHERE koko_order_outcome(delivery_status) IS NOT NULL AND koko_phone_key(customer_phone) <> ''
ON CONFLICT (order_id) DO NOTHING;

-- created_at, not NOW(): customers has no block time, and NOW() would make every old block look
-- like a block in the last 90 days, so old blocks could wrongly turn numbers risky right after deploy.
INSERT INTO phone_blocks (tenant_id, phone, at)
SELECT tenant_id, koko_phone_key(phone), created_at FROM customers WHERE blocked AND koko_phone_key(phone) <> ''
ON CONFLICT (phone, tenant_id) DO NOTHING;

-- The platform rating of a number (rules agreed with the owner, 2026-12-09, for the Egyptian
-- cash-on-delivery market, where 20-30% refusals are ordinary). Counted: the newest 20 shipped
-- orders of the last 12 months on all stores (received, including returns and exchanges, or
-- refused at the door; disputed refusals left out). Cancelled before shipping cost the store
-- nothing and only show as a count. First match wins:
--   risky    3+ refusals from 2+ stores and a rate under 50; or refusals at 2+ stores in 30 days;
--            or blocked by 3+ stores in 90 days (one store alone can never make a number risky)
--   new      no shipped order
--   watch    rate under 70, or a refusal in the last 30 days
--   trusted  5+ received from 2+ stores, rate 85+, no refusal in 90 days
--   good     otherwise (rate 70+)
CREATE OR REPLACE FUNCTION platform_rating(p_phone TEXT)
RETURNS TABLE (delivered INT, refused INT, rate INT, stores INT, cancelled_30d INT, tier TEXT)
LANGUAGE sql STABLE AS $$
WITH k AS (SELECT koko_phone_key(p_phone) AS phone),
counted AS (
    SELECT o.tenant_id, o.outcome, o.at FROM phone_outcomes o, k
    WHERE o.phone = k.phone AND o.outcome IN ('delivered', 'refused') AND NOT o.disputed
      AND o.at > NOW() - INTERVAL '12 months'
    ORDER BY o.at DESC LIMIT 20
),
t AS (
    SELECT
        COUNT(*) FILTER (WHERE outcome = 'delivered')::int AS d,
        COUNT(*) FILTER (WHERE outcome = 'refused')::int AS r,
        COUNT(DISTINCT tenant_id)::int AS st,
        COUNT(DISTINCT tenant_id) FILTER (WHERE outcome = 'delivered')::int AS st_d,
        COUNT(DISTINCT tenant_id) FILTER (WHERE outcome = 'refused')::int AS st_r,
        COUNT(DISTINCT tenant_id) FILTER (WHERE outcome = 'refused' AND at > NOW() - INTERVAL '30 days')::int AS st_r30,
        COUNT(*) FILTER (WHERE outcome = 'refused' AND at > NOW() - INTERVAL '30 days')::int AS r30,
        COUNT(*) FILTER (WHERE outcome = 'refused' AND at > NOW() - INTERVAL '90 days')::int AS r90
    FROM counted
),
x AS (
    SELECT t.*, CASE WHEN t.d + t.r = 0 THEN NULL ELSE round(t.d * 100.0 / (t.d + t.r))::int END AS pct,
        (SELECT COUNT(*)::int FROM phone_blocks b, k WHERE b.phone = k.phone AND b.at > NOW() - INTERVAL '90 days') AS blocks,
        (SELECT COUNT(*)::int FROM phone_outcomes c, k WHERE c.phone = k.phone AND c.outcome = 'cancelled'
            AND c.at > NOW() - INTERVAL '30 days') AS c30
    FROM t
)
SELECT x.d, x.r, x.pct, x.st, x.c30,
    CASE
        WHEN (x.r >= 3 AND x.st_r >= 2 AND x.pct < 50) OR x.st_r30 >= 2 OR x.blocks >= 3 THEN 'risky'
        WHEN x.d + x.r = 0 THEN 'new'
        WHEN x.pct < 70 OR x.r30 > 0 THEN 'watch'
        WHEN x.d >= 5 AND x.st_d >= 2 AND x.pct >= 85 AND x.r90 = 0 THEN 'trusted'
        ELSE 'good'
    END
FROM x
$$;

-- The store's own rating (0034, 0054) with the Egyptian defaults agreed the same day: trusted
-- from 85 (was 90), good from goodRate (default 70, was a fixed 75). Settings saved before keep
-- their numbers.
CREATE OR REPLACE FUNCTION customer_rating(p_tenant UUID, p_phone TEXT, p_blocked BOOLEAN)
RETURNS TABLE (delivered INT, refused INT, returned INT, refused_30d INT, rate INT, return_rate INT, tier TEXT)
LANGUAGE sql STABLE AS $$
WITH cfg AS (
    SELECT
        COALESCE((s.confirmation->>'trustedRate')::numeric::int, 85) AS trusted_rate,
        COALESCE((s.order_flow->>'goodRate')::numeric::int, 70) AS good_rate,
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
        WHEN r.pct >= cfg.good_rate THEN 'good'
        ELSE 'risky'
    END
FROM rated r, cfg
$$;

-- The platform tier when the order's confirmation started, next to customer_tier.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_platform_tier TEXT NOT NULL DEFAULT '';
