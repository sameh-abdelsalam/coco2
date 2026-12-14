-- The return case statuses the code writes (returns/types.go StatusLabels and
-- MoneyStatusLabels), as the database's last word: status and money_status
-- had no CHECK, so any other string could be stored and would fall out of
-- the returns page counters that list the known values (0056). NOT VALID:
-- rows already there are not scanned, new and changed rows are checked.
ALTER TABLE return_cases
    ADD CONSTRAINT return_cases_status_known CHECK (status IN
        ('awaiting', 'in_transit', 'received', 'closed')) NOT VALID,
    ADD CONSTRAINT return_cases_money_status_known CHECK (money_status IN
        ('none', 'refund_pending', 'refunded', 'collect_pending', 'collected',
         'carried_forward', 'waived')) NOT VALID;
