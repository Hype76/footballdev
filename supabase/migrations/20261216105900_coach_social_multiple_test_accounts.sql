-- Each authorised account retains its own primary key, expiry and cascading sample cleanup.
-- Enrolment remains operator-only. No account identifiers belong in the migration.
drop index public.coach_social_one_test_window;
