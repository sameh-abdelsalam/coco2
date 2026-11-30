DROP TABLE IF EXISTS ad_signal_marks;
DROP TRIGGER IF EXISTS orders_touch ON orders;
DROP FUNCTION IF EXISTS koko_touch_updated_at();
DROP INDEX IF EXISTS orders_updated;
ALTER TABLE orders DROP COLUMN IF EXISTS updated_at;
