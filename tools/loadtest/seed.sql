-- Large fake data for a load test (owner, 2026-11-30). Never run it on a real database: it is for
-- a throwaway database made only for the test (tools/loadtest/README.md).
-- Run as a superuser after the API has applied the migrations:
--   psql -v stores=1000 -v big=5 -v big_orders=200000 -v small_orders=1000 -f seed.sql
-- Big stores get big_orders orders, the rest small_orders. Customers are a fifth of the orders,
-- products big_products for a big store (default 2,000) and small_products for a small one (default
-- 50), two variants each.
\set ON_ERROR_STOP on
-- Hard guard: refuse any database that is not the throwaway load-test one.
DO $$ BEGIN IF current_database() <> 'coco_load' THEN RAISE EXCEPTION 'seed.sql refuses database % (only coco_load)', current_database(); END IF; END $$;
\timing on

-- Triggers (record numbers, foreign keys) are off while seeding; numbers are written here and
-- the counters set at the end, so later inserts by the API continue after them.
SET session_replication_role = replica;
\if :{?big_products}
\else
\set big_products 2000
\endif
\if :{?small_products}
\else
\set small_products 50
\endif

CREATE TEMP TABLE seed_t AS
SELECT gen_random_uuid() AS tid, n,
       CASE WHEN n <= :big THEN :big_orders ELSE :small_orders END AS ord,
       CASE WHEN n <= :big THEN :big_orders / 5 ELSE :small_orders / 5 END AS cust,
       CASE WHEN n <= :big THEN :big_products ELSE :small_products END AS prod
FROM generate_series(1, :stores) n;

INSERT INTO tenants (id, slug, name, created_at, paid_until)
SELECT tid, 'load-' || n, 'متجر تجربة ' || n, now() - interval '400 days', now() + interval '365 days' FROM seed_t;

INSERT INTO users (tenant_id, name, email, phone, password_hash, role, number)
SELECT tid, 'مالك المتجر ' || n, 'owner' || n || '@load.test', '011' || lpad(n::text, 8, '0'), '$2a$10$5fblPs/2fTPt72YsuqJFvugderogbWa22DGw.iGc.vLJgAJISgFoG', 'owner', 'EM-101' FROM seed_t;

INSERT INTO store_settings (tenant_id, store)
SELECT tid, jsonb_build_object('active', true, 'name', 'متجر تجربة ' || n, 'link', 'coco-load.test/store/load-' || n)
FROM seed_t;

INSERT INTO categories (tenant_id, name, slug, number)
SELECT t.tid, 'تصنيف ' || c, 'cat-' || c, 'CA-' || (100 + c)
FROM seed_t t, generate_series(1, 10) c;

-- Products and their two variants.
CREATE TEMP TABLE seed_p AS
SELECT t.tid, p, gen_random_uuid() AS id, gen_random_uuid() AS v1, gen_random_uuid() AS v2,
       (10000 + (p * 7919) % 90000)::bigint AS price
FROM seed_t t, generate_series(1, t.prod) p;
CREATE INDEX ON seed_p (tid, p);

INSERT INTO products (id, tenant_id, name, code, category_name, description, status, has_variants, number)
SELECT id, tid, 'منتج تجربة ' || p, 'PRD-' || p, 'تصنيف ' || (1 + p % 10), 'وصف منتج تجربة رقم ' || p,
       CASE WHEN p % 20 = 0 THEN 'draft' ELSE 'published' END, true, 'PR-' || (1000 + p)
FROM seed_p;

INSERT INTO product_variants (id, tenant_id, product_id, name, sku, price_piasters, cost_price_piasters, stock, position)
SELECT v1, tid, id, 'مقاس M', 'SKU-' || p || '-M', price, price * 6 / 10, (p * 13) % 200, 0 FROM seed_p
UNION ALL
SELECT v2, tid, id, 'مقاس L', 'SKU-' || p || '-L', price, price * 6 / 10, (p * 17) % 200, 1 FROM seed_p;

-- Customers (phones unique per store: 7919 and 10^8 share no factor).
CREATE TEMP TABLE seed_c AS
SELECT t.tid, c, gen_random_uuid() AS id, 'عميل تجربة ' || c AS name,
       '01' || (ARRAY['0', '1', '2', '5'])[1 + c % 4] || lpad(((c::bigint * 7919) % 100000000)::text, 8, '0') AS phone,
       (ARRAY['القاهرة', 'الجيزة', 'الإسكندرية', 'الدقهلية', 'الشرقية', 'أسيوط', 'سوهاج', 'المنيا'])[1 + c % 8] AS gov
FROM seed_t t, generate_series(1, t.cust) c;
CREATE INDEX ON seed_c (tid, c);

INSERT INTO customers (id, tenant_id, name, phone, governorate, address, number, created_at)
SELECT id, tid, name, phone, gov, 'شارع تجربة ' || c, 'CU-' || (1000 + c), now() - ((c % 365) || ' days')::interval
FROM seed_c;

-- Orders. Out of every 100: 5 new, 3 waiting for a transfer, 5 confirmed, 5 processing, 10 shipped,
-- 52 delivered, 8 refused, 6 cancelled, 4 returned, 2 new needing the merchant. Open orders are
-- from the last 7 days, the rest spread over a year.
CREATE TEMP TABLE seed_o AS
SELECT t.tid, o, gen_random_uuid() AS id, c.id AS customer_id, c.name, c.phone, c.gov,
       (20000 + (o::bigint * 104729) % 280000)::bigint AS total,
       CASE
         WHEN o % 100 < 5 THEN 'new'
         WHEN o % 100 < 8 THEN 'new_wallet'
         WHEN o % 100 < 13 THEN 'confirmed'
         WHEN o % 100 < 18 THEN 'processing'
         WHEN o % 100 < 28 THEN 'shipped'
         WHEN o % 100 < 80 THEN 'delivered'
         WHEN o % 100 < 88 THEN 'delivery_refused'
         WHEN o % 100 < 94 THEN 'cancelled_before_ship'
         WHEN o % 100 < 98 THEN 'full_return'
         ELSE 'new_attention'
       END AS st
FROM seed_t t
CROSS JOIN LATERAL generate_series(1, t.ord) o
JOIN seed_c c ON c.tid = t.tid AND c.c = 1 + (o::bigint * 31) % t.cust;

ALTER TABLE seed_o ADD COLUMN created timestamptz;
UPDATE seed_o SET created = now() - CASE
  WHEN st IN ('new', 'new_wallet', 'confirmed', 'processing', 'shipped', 'new_attention') THEN ((o % 10080) || ' minutes')::interval
  ELSE ((7 + o % 358) || ' days')::interval + ((o % 1440) || ' minutes')::interval END;

INSERT INTO orders (id, tenant_id, order_number, order_date, channel, customer_id, customer_name, customer_phone,
  customer_governorate, customer_address, items_count, items_summary, total_piasters, shipping_fee_piasters,
  payment_method, payment_plan, payment_channel, delivery_status, confirmed_by, cancelled_by, carrier, carrier_label,
  transfer, created_at, updated_at, status_view, payment_status, paid_amount_piasters, needs_action_reason, waits_for_transfer)
SELECT id, tid, 'OR-' || (10000 + o), to_char(created AT TIME ZONE 'Africa/Cairo', 'YYYY/MM/DD HH24:MI'),
  CASE WHEN o % 3 = 0 THEN 'manual' ELSE 'store' END, customer_id, name, phone, gov, 'شارع تجربة',
  1 + (o % 3 = 0)::int, 'منتج تجربة', total, 5000,
  CASE WHEN st = 'new_wallet' THEN 'online' ELSE 'cod' END,
  CASE WHEN st = 'new_wallet' THEN 'wallet' ELSE 'cod' END,
  CASE WHEN st = 'new_wallet' THEN 'vodafone_cash' ELSE '' END,
  CASE WHEN st IN ('new', 'new_wallet', 'new_attention') THEN 'new' ELSE st END,
  CASE WHEN st NOT IN ('new', 'new_wallet', 'new_attention', 'cancelled_before_ship') THEN (CASE WHEN o % 2 = 0 THEN 'auto' ELSE 'manual' END) END,
  CASE WHEN st = 'cancelled_before_ship' THEN 'manual' END,
  'store_couriers', 'مناديب المتجر',
  CASE WHEN st = 'new_wallet' THEN jsonb_build_object('state', 'awaiting', 'channel', 'vodafone_cash') END,
  created, created,
  CASE st WHEN 'new_wallet' THEN 'new' WHEN 'new_attention' THEN 'action_needed' WHEN 'confirmed' THEN (CASE WHEN o % 2 = 0 THEN 'confirmed_auto' ELSE 'confirmed_manual' END)
          WHEN 'cancelled_before_ship' THEN 'cancelled_manual' ELSE st END,
  CASE st WHEN 'delivered' THEN 'paid' WHEN 'full_return' THEN 'refunded' WHEN 'new_wallet' THEN 'awaiting_transfer' ELSE 'unpaid' END,
  CASE WHEN st = 'delivered' THEN total ELSE 0 END,
  CASE WHEN st = 'new_attention' THEN 'الطلب يحتاج مكالمة قبل التأكيد.' ELSE '' END,
  st = 'new_wallet'
FROM seed_o;

INSERT INTO order_items (tenant_id, order_id, name, variant, quantity, unit_price_piasters, position, variant_id)
SELECT o.tid, o.id, 'منتج تجربة ' || p.p, 'مقاس M', 1 + o.o % 2, p.price, 0, p.v1
FROM seed_o o JOIN seed_t t ON t.tid = o.tid JOIN seed_p p ON p.tid = o.tid AND p.p = 1 + (o.o * 7) % t.prod
UNION ALL
SELECT o.tid, o.id, 'منتج تجربة ' || p.p, 'مقاس L', 1, p.price, 1, p.v2
FROM seed_o o JOIN seed_t t ON t.tid = o.tid JOIN seed_p p ON p.tid = o.tid AND p.p = 1 + (o.o * 11) % t.prod
WHERE o.o % 3 = 0;

INSERT INTO order_money_ledger (tenant_id, order_id, at, kind, amount_piasters, channel)
SELECT tid, id, created + interval '2 days', 'cod_collected', total, 'store_couriers' FROM seed_o WHERE st = 'delivered'
UNION ALL
SELECT tid, id, created + interval '2 days', 'cod_collected', total, 'store_couriers' FROM seed_o WHERE st = 'full_return'
UNION ALL
SELECT tid, id, created + interval '9 days', 'refund', total, 'vodafone_cash' FROM seed_o WHERE st = 'full_return';

INSERT INTO order_history (tenant_id, order_id, at, kind, text)
SELECT tid, id, created, 'created', 'تم إنشاء الطلب' FROM seed_o
UNION ALL
SELECT tid, id, created + interval '1 hour', 'status', 'تغيرت حالة الطلب' FROM seed_o WHERE st NOT IN ('new', 'new_wallet', 'new_attention');

-- Return cases for returned and part of the refused orders, one piece each.
CREATE TEMP TABLE seed_r AS
SELECT tid, o, id AS order_id, gen_random_uuid() AS id, name, phone, gov, total, st, created,
       row_number() OVER (PARTITION BY tid ORDER BY o) AS rn
FROM seed_o WHERE st = 'full_return' OR (st = 'delivery_refused' AND o % 2 = 0);

INSERT INTO return_cases (id, tenant_id, type, order_id, order_number, customer_name, customer_phone, governorate, fault_by,
  shipping_cost_piasters, customer_share_piasters, paid_by_customer_piasters, status, money_status, case_date, received, created_at, number)
SELECT id, tid, CASE WHEN st = 'full_return' THEN 'return' ELSE 'refusal' END, order_id, 'OR-' || (10000 + o), name, phone, gov,
  CASE WHEN o % 5 = 0 THEN 'store' ELSE 'customer' END, 5000, 2500,
  CASE WHEN st = 'full_return' THEN total ELSE 0 END,
  CASE WHEN o % 10 = 0 THEN 'in_transit' ELSE 'closed' END,
  CASE WHEN st = 'full_return' THEN 'refunded' ELSE 'none' END,
  to_char(created + interval '5 days', 'YYYY-MM-DD'), o % 10 <> 0, created + interval '5 days',
  CASE WHEN st = 'full_return' THEN 'RT-' ELSE 'RF-' END || (1000 + rn)
FROM seed_r;

INSERT INTO return_items (tenant_id, return_case_id, name, quantity, unit_price_piasters, condition)
SELECT tid, id, 'منتج تجربة', 1, total, CASE WHEN o % 7 = 0 THEN 'damaged' ELSE 'good' END FROM seed_r;

-- Cash collected by the store's couriers for delivered orders, most of it remitted.
INSERT INTO collections (tenant_id, order_id, order_number, customer_name, holder, holder_type, amount_piasters, status, collected_at, created_at)
SELECT tid, id, 'OR-' || (10000 + o), name, 'مندوب ' || (1 + o % 20), 'courier', total,
  CASE WHEN created > now() - interval '20 days' THEN 'held' ELSE 'remitted' END,
  to_char(created + interval '2 days', 'YYYY-MM-DD'), created + interval '2 days'
FROM seed_o WHERE st = 'delivered';

INSERT INTO damaged_items (tenant_id, product_name, variant, quantity, unit_cost_piasters, source, order_number, item_date, status, created_at, number)
SELECT tid, 'منتج تجربة', 'مقاس M', 1, total * 6 / 10, 'return', 'OR-' || (10000 + o), to_char(created, 'YYYY-MM-DD'),
  CASE WHEN o % 3 = 0 THEN 'pending' ELSE 'written_off' END, created, 'DM-' || (100 + row_number() OVER (PARTITION BY tid ORDER BY o))
FROM seed_r WHERE o % 7 = 0;

INSERT INTO discounts (tenant_id, code, type, value, active, created_at, number)
SELECT t.tid, 'LOAD' || d, CASE WHEN d % 2 = 0 THEN 'percent' ELSE 'fixed' END, CASE WHEN d % 2 = 0 THEN 10 ELSE 2000 END,
  d % 4 <> 0, now() - (d || ' days')::interval, 'DC-' || (100 + d)
FROM seed_t t, generate_series(1, 20) d;

INSERT INTO notifications (tenant_id, kind, title, created_at)
SELECT t.tid, 'store_order', 'طلب جديد من المتجر', now() - (k || ' hours')::interval
FROM seed_t t, generate_series(1, 100) k;

-- Counters, so new records made during the test continue after the seeded ones.
INSERT INTO op_counters (tenant_id, kind, last)
SELECT tid, 'OR', 10000 + ord FROM seed_t
UNION ALL SELECT tid, 'CU', 1000 + cust FROM seed_t
UNION ALL SELECT tid, 'PR', 1000 + prod FROM seed_t
UNION ALL SELECT tid, 'CA', 110 FROM seed_t
UNION ALL SELECT tid, 'DC', 120 FROM seed_t
UNION ALL SELECT tid, 'EM', 101 FROM seed_t
ON CONFLICT (tenant_id, kind) DO UPDATE SET last = EXCLUDED.last;

SET session_replication_role = origin;
ANALYZE;

SELECT (SELECT count(*) FROM tenants) AS stores, (SELECT count(*) FROM orders) AS orders,
       (SELECT count(*) FROM customers) AS customers, (SELECT count(*) FROM products) AS products,
       (SELECT count(*) FROM order_items) AS items, (SELECT count(*) FROM return_cases) AS returns,
       pg_size_pretty(pg_database_size(current_database())) AS size;
