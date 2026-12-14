-- A data repair: the filled period_kind values are correct data, not schema, so
-- rolling back removes nothing (putting 'trial' back would restore the bug).
SELECT 1;
