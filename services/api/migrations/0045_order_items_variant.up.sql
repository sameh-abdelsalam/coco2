-- Each order line keeps the variant it was made for, so stock moves by id and renaming a product
-- never stops its pieces from coming back (audit A40). Old lines get the variant their name
-- matches today; a line that matches nothing keeps NULL and moves by name as before.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL;

UPDATE order_items i SET variant_id = (
    SELECT v.id FROM product_variants v JOIN products p ON p.id = v.product_id
    WHERE p.tenant_id = i.tenant_id AND p.name = i.name
    ORDER BY (v.name = i.variant) DESC, v.position, v.id LIMIT 1)
WHERE i.variant_id IS NULL;
