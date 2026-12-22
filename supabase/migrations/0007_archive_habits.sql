-- Habit Journal — archive a habit.
-- Run this in the Supabase SQL editor BEFORE deploying the code that uses it.
-- The deploy already running ignores the new column. Safe to re-run.

-- archived_on: the first day the habit is no longer active. Days before it still
-- show the habit. Null means not archived. The row policies on habits cover it.
alter table public.habits add column if not exists archived_on date;
