DROP POLICY IF EXISTS tenant_isolation_history ON order_history;
DROP POLICY IF EXISTS tenant_isolation_ledger ON order_money_ledger;
DROP POLICY IF EXISTS tenant_isolation_order_items ON order_items;
DROP POLICY IF EXISTS tenant_isolation_orders ON orders;

DROP TABLE IF EXISTS order_history;
DROP TABLE IF EXISTS order_money_ledger;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
