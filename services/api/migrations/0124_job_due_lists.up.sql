-- The stores with webhooks or ad events to send (server review 2026-12-21): the worker opened every
-- store every 15 seconds for each of the two jobs. As orders_sweep_due (0082): a trigger lists the
-- store, the worker takes it off (db.DueList). No merchant data here, so no row security.
CREATE TABLE IF NOT EXISTS webhooks_due (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    since TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS ads_due (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    since TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Lock-free: a store already listed writes nothing.
CREATE OR REPLACE FUNCTION webhooks_mark_due() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM webhooks_due WHERE tenant_id = NEW.tenant_id) THEN
        INSERT INTO webhooks_due (tenant_id) VALUES (NEW.tenant_id) ON CONFLICT DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION ads_mark_due() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM ads_due WHERE tenant_id = NEW.tenant_id) THEN
        INSERT INTO ads_due (tenant_id) VALUES (NEW.tenant_id) ON CONFLICT DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER webhooks_due_delivery AFTER INSERT OR UPDATE OF status ON webhook_deliveries
    FOR EACH ROW WHEN (NEW.status = 'pending') EXECUTE FUNCTION webhooks_mark_due();
-- An address switched on again sends what waited for it.
CREATE OR REPLACE TRIGGER webhooks_due_endpoint AFTER UPDATE OF active ON webhook_endpoints
    FOR EACH ROW WHEN (NEW.active) EXECUTE FUNCTION webhooks_mark_due();

CREATE OR REPLACE TRIGGER ads_due_event AFTER INSERT OR UPDATE OF status ON ad_events
    FOR EACH ROW WHEN (NEW.status = 'pending') EXECUTE FUNCTION ads_mark_due();
-- The order signals (placed, confirmed, delivered, paid) come from the store's own orders, and a
-- new setting may queue the last week's.
CREATE OR REPLACE TRIGGER ads_due_order AFTER INSERT OR UPDATE ON orders
    FOR EACH ROW WHEN (NEW.channel = 'store') EXECUTE FUNCTION ads_mark_due();
CREATE OR REPLACE TRIGGER ads_due_tracking_new AFTER INSERT ON store_settings
    FOR EACH ROW EXECUTE FUNCTION ads_mark_due();
CREATE OR REPLACE TRIGGER ads_due_tracking AFTER UPDATE OF tracking ON store_settings
    FOR EACH ROW WHEN (NEW.tracking IS DISTINCT FROM OLD.tracking) EXECUTE FUNCTION ads_mark_due();

-- Every store once: the worker takes off the ones with nothing waiting.
INSERT INTO webhooks_due (tenant_id) SELECT id FROM tenants ON CONFLICT DO NOTHING;
INSERT INTO ads_due (tenant_id) SELECT id FROM tenants ON CONFLICT DO NOTHING;
