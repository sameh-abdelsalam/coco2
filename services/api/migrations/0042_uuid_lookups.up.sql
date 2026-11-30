-- Rows used to be found with id::text = $1, which reads every row of the table: the indexes are
-- on the uuid itself (audit A16). koko_uuid turns the text the dashboard sends into a uuid so the
-- index is used; text that is not a uuid gives NULL, which matches no row, as before.
CREATE OR REPLACE FUNCTION koko_uuid(t text) RETURNS uuid
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
BEGIN
  RETURN t::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END
$$;

-- The same for a list of ids (= ANY): the ids that are not uuids are left out.
CREATE OR REPLACE FUNCTION koko_uuids(t text[]) RETURNS uuid[]
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT COALESCE(array_agg(u), '{}') FROM (SELECT koko_uuid(x) AS u FROM unnest(t) AS x) s WHERE u IS NOT NULL
$$;

-- Columns every order step searches by, so shipping, cancelling, delivering and refunding an order
-- never read whole tables (audit A69).
CREATE INDEX IF NOT EXISTS collections_order ON collections (tenant_id, order_id, status);
CREATE INDEX IF NOT EXISTS return_cases_order ON return_cases (tenant_id, order_id, money_status);
CREATE INDEX IF NOT EXISTS return_items_case ON return_items (return_case_id);
CREATE INDEX IF NOT EXISTS damaged_items_order ON damaged_items (tenant_id, order_number);
CREATE INDEX IF NOT EXISTS carrier_shipments_order ON carrier_shipments (tenant_id, order_id);
CREATE INDEX IF NOT EXISTS products_name ON products (tenant_id, name);
