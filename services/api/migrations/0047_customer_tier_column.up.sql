-- The customer's tier kept on the customer row (plan PLAN_server_calculations_2026-11-30, phase 4;
-- load test 2026-11-30: rating every customer of a big store for the tier tabs, the tab counters
-- and the "blocked" filter took 1 to 13 s). customer_rating() stays the one place the tier is
-- decided; this column only keeps its answer, refreshed by triggers whenever what it reads
-- changes, and once a day by the worker for the time windows (30 days, rateWindowMonths).

ALTER TABLE customers ADD COLUMN IF NOT EXISTS tier TEXT NOT NULL DEFAULT 'new';
CREATE INDEX IF NOT EXISTS idx_customers_tier ON customers (tenant_id, tier);

-- The tier of one customer row, from customer_rating() on its main number.
CREATE OR REPLACE FUNCTION koko_customer_tier(p_tenant UUID, p_phone TEXT, p_blocked BOOLEAN) RETURNS TEXT
LANGUAGE sql STABLE AS $$
    SELECT COALESCE((SELECT r.tier FROM customer_rating(p_tenant, regexp_replace(p_phone, '[^0-9]', '', 'g'), p_blocked) r), 'new')
$$;

-- Refreshes the customers whose main number is p_digits (an order of that number changed).
CREATE OR REPLACE FUNCTION koko_refresh_customer_tier(p_tenant UUID, p_digits TEXT) RETURNS void
LANGUAGE sql AS $$
    UPDATE customers c SET tier = koko_customer_tier(c.tenant_id, c.phone, c.blocked)
     WHERE c.tenant_id = p_tenant AND regexp_replace(c.phone, '[^0-9]', '', 'g') = p_digits
       AND c.tier IS DISTINCT FROM koko_customer_tier(c.tenant_id, c.phone, c.blocked)
$$;

-- Refreshes every customer of a store (its rating settings changed, or the daily pass).
CREATE OR REPLACE FUNCTION koko_refresh_store_tiers(p_tenant UUID) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
    UPDATE customers c SET tier = t.tier
      FROM (SELECT id, koko_customer_tier(tenant_id, phone, blocked) AS tier FROM customers WHERE tenant_id = p_tenant) t
     WHERE c.id = t.id AND c.tier IS DISTINCT FROM t.tier;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END $$;

-- A customer saved or blocked: its own tier at once.
CREATE OR REPLACE FUNCTION koko_customers_tier() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.tier := koko_customer_tier(NEW.tenant_id, NEW.phone, NEW.blocked);
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS customers_tier ON customers;
CREATE TRIGGER customers_tier BEFORE INSERT OR UPDATE OF phone, blocked ON customers
    FOR EACH ROW EXECUTE FUNCTION koko_customers_tier();

-- An order counted by the rating changed (its status, number or date, or it was added or
-- deleted): the customers of its old and new number.
CREATE OR REPLACE FUNCTION koko_orders_customer_tier() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        PERFORM koko_refresh_customer_tier(OLD.tenant_id, regexp_replace(OLD.customer_phone, '[^0-9]', '', 'g'));
    END IF;
    IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.customer_phone IS DISTINCT FROM OLD.customer_phone) THEN
        PERFORM koko_refresh_customer_tier(NEW.tenant_id, regexp_replace(NEW.customer_phone, '[^0-9]', '', 'g'));
    END IF;
    RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS orders_customer_tier ON orders;
CREATE TRIGGER orders_customer_tier AFTER UPDATE OF delivery_status, customer_phone, created_at ON orders
    FOR EACH ROW WHEN (OLD.delivery_status IS DISTINCT FROM NEW.delivery_status
        OR OLD.customer_phone IS DISTINCT FROM NEW.customer_phone OR OLD.created_at IS DISTINCT FROM NEW.created_at)
    EXECUTE FUNCTION koko_orders_customer_tier();
-- Only orders in a status the rating counts can change it when they are added or deleted.
DROP TRIGGER IF EXISTS orders_customer_tier_insert ON orders;
CREATE TRIGGER orders_customer_tier_insert AFTER INSERT ON orders
    FOR EACH ROW WHEN (NEW.delivery_status IN ('delivered', 'partial_return', 'full_return', 'exchanged', 'delivery_refused'))
    EXECUTE FUNCTION koko_orders_customer_tier();
DROP TRIGGER IF EXISTS orders_customer_tier_delete ON orders;
CREATE TRIGGER orders_customer_tier_delete AFTER DELETE ON orders
    FOR EACH ROW WHEN (OLD.delivery_status IN ('delivered', 'partial_return', 'full_return', 'exchanged', 'delivery_refused'))
    EXECUTE FUNCTION koko_orders_customer_tier();

-- The store changed its rating settings: every customer of the store.
CREATE OR REPLACE FUNCTION koko_settings_customer_tiers() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM koko_refresh_store_tiers(NEW.tenant_id);
    RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS store_settings_customer_tiers ON store_settings;
CREATE TRIGGER store_settings_customer_tiers AFTER UPDATE OF order_flow, confirmation ON store_settings
    FOR EACH ROW WHEN (OLD.order_flow IS DISTINCT FROM NEW.order_flow OR OLD.confirmation IS DISTINCT FROM NEW.confirmation)
    EXECUTE FUNCTION koko_settings_customer_tiers();

-- Existing customers, store by store (customers keeps forced row security).
DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        PERFORM koko_refresh_store_tiers(t.id);
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
