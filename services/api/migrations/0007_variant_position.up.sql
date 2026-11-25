-- Keeps variants in the order the merchant entered them.
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS position INT NOT NULL DEFAULT 0;
