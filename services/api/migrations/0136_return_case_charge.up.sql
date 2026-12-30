-- Which company's account a case's trip was really charged to, and how much: a deleted or corrected
-- case gives back exactly that, whatever the order's company or its billing became since.
ALTER TABLE return_cases ADD COLUMN IF NOT EXISTS charged_carrier TEXT NOT NULL DEFAULT '';
ALTER TABLE return_cases ADD COLUMN IF NOT EXISTS charged_piasters BIGINT NOT NULL DEFAULT 0;
