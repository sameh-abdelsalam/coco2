ALTER TABLE return_cases
    DROP CONSTRAINT IF EXISTS return_cases_money_status_known,
    DROP CONSTRAINT IF EXISTS return_cases_status_known;
