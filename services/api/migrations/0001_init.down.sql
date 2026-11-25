DROP POLICY IF EXISTS tenant_isolation_idempotency_keys ON idempotency_keys;
DROP POLICY IF EXISTS tenant_isolation_store_settings ON store_settings;
DROP POLICY IF EXISTS tenant_isolation_users ON users;

DROP TABLE IF EXISTS idempotency_keys;
DROP TABLE IF EXISTS store_settings;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS tenants;
