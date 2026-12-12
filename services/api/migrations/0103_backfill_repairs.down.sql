-- A data repair: the filled variant ids and rating rows are correct data, not schema, so
-- rolling back removes nothing (deleting them would lose what the triggers keep from now on).
SELECT 1;
