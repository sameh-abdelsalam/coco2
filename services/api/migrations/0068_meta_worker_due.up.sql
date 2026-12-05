-- Meta workers at scale: the 5-minute loops open only stores with work due, not every linked store.
-- No RLS on these lists (ids and times only), like ads_linked_tenants and meta_channel_routes.

-- When the store's next audience push is due; kept by a trigger on every meta_audiences change,
-- so every writer (switch, account change, push) keeps it right. NULL: nothing switched on.
ALTER TABLE ads_linked_tenants ADD COLUMN IF NOT EXISTS audiences_due_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_ads_linked_audiences_due ON ads_linked_tenants (audiences_due_at) WHERE audiences_due_at IS NOT NULL;

CREATE OR REPLACE FUNCTION koko_audiences_due() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t UUID := COALESCE(NEW.tenant_id, OLD.tenant_id);
BEGIN
    UPDATE ads_linked_tenants SET audiences_due_at =
        (SELECT MIN(COALESCE(synced_at + INTERVAL '1 day', NOW())) FROM meta_audiences WHERE tenant_id = t AND enabled)
     WHERE tenant_id = t;
    RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_meta_audiences_due ON meta_audiences;
CREATE TRIGGER trg_meta_audiences_due AFTER INSERT OR UPDATE OR DELETE ON meta_audiences
    FOR EACH ROW EXECUTE FUNCTION koko_audiences_due();

-- A list unchanged since its last push is not sent again (SHA-256 of its sorted hashes).
ALTER TABLE meta_audiences ADD COLUMN IF NOT EXISTS fingerprint TEXT NOT NULL DEFAULT '';

-- Stores with a click-to-WhatsApp chat still inside its 7-day window.
CREATE TABLE IF NOT EXISTS wa_click_tenants (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    until TIMESTAMPTZ NOT NULL
);
