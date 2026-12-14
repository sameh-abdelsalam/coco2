-- The per-store service switches are gone (owner, 2026-12-14): a store either works or is stopped.
DROP TABLE IF EXISTS store_services_off;

ALTER TABLE tenants ADD COLUMN IF NOT EXISTS trial_until TIMESTAMPTZ;
