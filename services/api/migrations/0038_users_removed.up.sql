-- A team member removed by the owner (review G-6). The row stays so the activity log, approvals and
-- order history that name the member keep working; the member can no longer sign in, is hidden
-- from the team list, and the email address is freed for a new member.
ALTER TABLE users ADD COLUMN removed_at TIMESTAMPTZ;
