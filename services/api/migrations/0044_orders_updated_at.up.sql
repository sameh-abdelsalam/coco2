-- When each order last changed, kept by the database on every update, so the ad signals read only
-- orders changed since their last run (audit A59: every store's whole week of orders was read and
-- written to ad_signals every 15 seconds).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
CREATE INDEX IF NOT EXISTS orders_updated ON orders (tenant_id, updated_at);

CREATE OR REPLACE FUNCTION koko_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS orders_touch ON orders;
CREATE TRIGGER orders_touch BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION koko_touch_updated_at();

-- The last time each store's signals were read.
CREATE TABLE IF NOT EXISTS ad_signal_marks (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    checked_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE ad_signal_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_signal_marks FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_ad_signal_marks ON ad_signal_marks;
CREATE POLICY tenant_isolation_ad_signal_marks ON ad_signal_marks
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
