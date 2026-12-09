-- A number for every record (owner, 2026-11-26), in the one system: two letters per kind, a dash
-- and a running number per store, never "#".
--   OR orders (10401...)        CU customers      RF refusal cases   RT return cases
--   EX exchange cases           DM damaged/lost   CL remittances     TR transfers (CoCo Pay)
--   SH shipping companies       PR products       CA categories      DC discount codes
--   AC abandoned carts          EM employees      DV CoCo Pay phones
-- New rows get their number from a trigger (assign_number), so every way of adding a record is
-- covered; CL and TR are given by the API (internal/numbers). Small lists start at 101, others at 1001.

-- The counters keep forced row security: every insert runs with its store set (even the owner's
-- user row when a store is created), so the trigger reaches that store's counters.

CREATE OR REPLACE FUNCTION next_number(p_tenant UUID, p_kind TEXT, p_start BIGINT) RETURNS TEXT AS $$
DECLARE
    n BIGINT;
BEGIN
    INSERT INTO op_counters (tenant_id, kind, last) VALUES (p_tenant, p_kind, p_start)
    ON CONFLICT (tenant_id, kind) DO UPDATE SET last = op_counters.last + 1
    RETURNING last INTO n;
    RETURN p_kind || '-' || n;
END;
$$ LANGUAGE plpgsql;

-- TG_ARGV[0]: the kind, or 'CASE' for return cases (RF, RT or EX by type); TG_ARGV[1]: first number.
CREATE OR REPLACE FUNCTION assign_number() RETURNS trigger AS $$
DECLARE
    k TEXT := TG_ARGV[0];
BEGIN
    IF NEW.number IS NULL OR NEW.number = '' THEN
        IF k = 'CASE' THEN
            k := CASE NEW.type WHEN 'refusal' THEN 'RF' WHEN 'exchange' THEN 'EX' ELSE 'RT' END;
        END IF;
        NEW.number := next_number(NEW.tenant_id, k, TG_ARGV[1]::BIGINT);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

ALTER TABLE customers ADD COLUMN IF NOT EXISTS number TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN IF NOT EXISTS number TEXT NOT NULL DEFAULT '';
ALTER TABLE categories ADD COLUMN IF NOT EXISTS number TEXT NOT NULL DEFAULT '';
ALTER TABLE discounts ADD COLUMN IF NOT EXISTS number TEXT NOT NULL DEFAULT '';
ALTER TABLE damaged_items ADD COLUMN IF NOT EXISTS number TEXT NOT NULL DEFAULT '';
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS number TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS number TEXT NOT NULL DEFAULT '';
ALTER TABLE pay_devices ADD COLUMN IF NOT EXISTS number TEXT NOT NULL DEFAULT '';
ALTER TABLE integrations ADD COLUMN IF NOT EXISTS number TEXT NOT NULL DEFAULT '';

-- Numbers what exists in one table, oldest first (only rows still without a number).
CREATE OR REPLACE FUNCTION number_existing(p_tenant UUID, p_table TEXT, p_kind TEXT, p_start BIGINT, p_order TEXT, p_where TEXT)
RETURNS void AS $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN EXECUTE format('SELECT id::text AS id FROM %I WHERE tenant_id = $1 AND number = %L %s ORDER BY %s, id',
                            p_table, '', p_where, p_order) USING p_tenant LOOP
        EXECUTE format('UPDATE %I SET number = $1 WHERE tenant_id = $2 AND id::text = $3', p_table)
            USING next_number(p_tenant, p_kind, p_start), p_tenant, r.id;
    END LOOP;
END;
$$ LANGUAGE plpgsql;

-- Number what exists, store by store (the tables keep forced row security).
DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        -- Return cases are renumbered by type (all were RT- in 0020).
        UPDATE return_cases SET number = '' WHERE tenant_id = t.id;
        DELETE FROM op_counters WHERE tenant_id = t.id AND kind = 'RT';
        PERFORM number_existing(t.id, 'return_cases', 'RF', 1001, 'created_at', 'AND type = ''refusal''');
        PERFORM number_existing(t.id, 'return_cases', 'RT', 1001, 'created_at', 'AND type = ''return''');
        PERFORM number_existing(t.id, 'return_cases', 'EX', 1001, 'created_at', 'AND type = ''exchange''');
        PERFORM number_existing(t.id, 'customers', 'CU', 1001, 'created_at', '');
        PERFORM number_existing(t.id, 'products', 'PR', 1001, 'created_at', '');
        PERFORM number_existing(t.id, 'categories', 'CA', 101, 'created_at', '');
        PERFORM number_existing(t.id, 'discounts', 'DC', 101, 'created_at', '');
        PERFORM number_existing(t.id, 'damaged_items', 'DM', 1001, 'created_at', '');
        PERFORM number_existing(t.id, 'abandoned_carts', 'AC', 1001, 'id', '');
        PERFORM number_existing(t.id, 'users', 'EM', 101, 'created_at', '');
        PERFORM number_existing(t.id, 'pay_devices', 'DV', 101, 'created_at', '');
        PERFORM number_existing(t.id, 'integrations', 'SH', 101, 'updated_at', 'AND kind = ''shipping''');
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;

DROP TRIGGER IF EXISTS number_return_cases ON return_cases;
CREATE TRIGGER number_return_cases BEFORE INSERT ON return_cases FOR EACH ROW EXECUTE FUNCTION assign_number('CASE', '1001');
DROP TRIGGER IF EXISTS number_customers ON customers;
CREATE TRIGGER number_customers BEFORE INSERT ON customers FOR EACH ROW EXECUTE FUNCTION assign_number('CU', '1001');
DROP TRIGGER IF EXISTS number_products ON products;
CREATE TRIGGER number_products BEFORE INSERT ON products FOR EACH ROW EXECUTE FUNCTION assign_number('PR', '1001');
DROP TRIGGER IF EXISTS number_categories ON categories;
CREATE TRIGGER number_categories BEFORE INSERT ON categories FOR EACH ROW EXECUTE FUNCTION assign_number('CA', '101');
DROP TRIGGER IF EXISTS number_discounts ON discounts;
CREATE TRIGGER number_discounts BEFORE INSERT ON discounts FOR EACH ROW EXECUTE FUNCTION assign_number('DC', '101');
DROP TRIGGER IF EXISTS number_damaged_items ON damaged_items;
CREATE TRIGGER number_damaged_items BEFORE INSERT ON damaged_items FOR EACH ROW EXECUTE FUNCTION assign_number('DM', '1001');
DROP TRIGGER IF EXISTS number_abandoned_carts ON abandoned_carts;
CREATE TRIGGER number_abandoned_carts BEFORE INSERT ON abandoned_carts FOR EACH ROW EXECUTE FUNCTION assign_number('AC', '1001');
DROP TRIGGER IF EXISTS number_users ON users;
CREATE TRIGGER number_users BEFORE INSERT ON users FOR EACH ROW EXECUTE FUNCTION assign_number('EM', '101');
DROP TRIGGER IF EXISTS number_pay_devices ON pay_devices;
CREATE TRIGGER number_pay_devices BEFORE INSERT ON pay_devices FOR EACH ROW EXECUTE FUNCTION assign_number('DV', '101');

-- Shipping companies are numbered when they are added (payment apps are not numbered).
CREATE OR REPLACE FUNCTION assign_shipping_number() RETURNS trigger AS $$
BEGIN
    IF NEW.kind = 'shipping' AND (NEW.number IS NULL OR NEW.number = '') THEN
        NEW.number := next_number(NEW.tenant_id, 'SH', 101);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS number_integrations ON integrations;
CREATE TRIGGER number_integrations BEFORE INSERT ON integrations FOR EACH ROW EXECUTE FUNCTION assign_shipping_number();
