-- One numbering system for every operation (owner, 2026-11-26): two letters per kind and a running
-- number per store, never "#". Orders are OR-10401 (0018); return, refusal and exchange cases are
-- RT-1001, remittances from carriers and couriers CL-1001, and transfers read by koko Pay TR-1001.
-- op_counters keeps the last number of each kind per store (internal/numbers).
CREATE TABLE IF NOT EXISTS op_counters (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    last BIGINT NOT NULL,
    PRIMARY KEY (tenant_id, kind)
);
ALTER TABLE op_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE op_counters FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_op_counters ON op_counters;
CREATE POLICY tenant_isolation_op_counters ON op_counters
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE return_cases ADD COLUMN IF NOT EXISTS number TEXT NOT NULL DEFAULT '';
ALTER TABLE collections ADD COLUMN IF NOT EXISTS remittance_number TEXT NOT NULL DEFAULT '';
ALTER TABLE incoming_transfers ADD COLUMN IF NOT EXISTS number TEXT NOT NULL DEFAULT '';

-- Number what exists already, oldest first, store by store (row security).
DO $$
DECLARE
    t RECORD;
    n BIGINT;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);

        WITH numbered AS (SELECT id, 1000 + ROW_NUMBER() OVER (ORDER BY created_at, id) AS k FROM return_cases WHERE number = '')
        UPDATE return_cases r SET number = 'RT-' || numbered.k FROM numbered WHERE r.id = numbered.id;
        SELECT COUNT(*) INTO n FROM return_cases;
        INSERT INTO op_counters (tenant_id, kind, last) VALUES (t.id, 'RT', 1000 + n) ON CONFLICT DO NOTHING;

        WITH numbered AS (SELECT id, 1000 + ROW_NUMBER() OVER (ORDER BY received_at, id) AS k FROM incoming_transfers WHERE number = '')
        UPDATE incoming_transfers i SET number = 'TR-' || numbered.k FROM numbered WHERE i.id = numbered.id;
        SELECT COUNT(*) INTO n FROM incoming_transfers;
        INSERT INTO op_counters (tenant_id, kind, last) VALUES (t.id, 'TR', 1000 + n) ON CONFLICT DO NOTHING;

        -- Remittances already made: one number per remittance (same reference and day).
        WITH batches AS (
            SELECT remitted_at, remittance_ref, 1000 + ROW_NUMBER() OVER (ORDER BY MIN(created_at), remitted_at, remittance_ref) AS k
            FROM collections WHERE status IN ('remitted', 'short') AND remittance_number = ''
            GROUP BY remitted_at, remittance_ref)
        UPDATE collections c SET remittance_number = 'CL-' || batches.k FROM batches
        WHERE c.status IN ('remitted', 'short') AND c.remittance_number = ''
          AND c.remitted_at = batches.remitted_at AND c.remittance_ref = batches.remittance_ref;
        SELECT COUNT(DISTINCT remittance_number) INTO n FROM collections WHERE remittance_number <> '';
        INSERT INTO op_counters (tenant_id, kind, last) VALUES (t.id, 'CL', 1000 + n) ON CONFLICT DO NOTHING;
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
