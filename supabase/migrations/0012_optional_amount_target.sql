-- Habit Journal — an amount habit may have no target: any number counts.
-- Run this in the Supabase SQL editor BEFORE deploying the code that uses it.
-- The new form lets a number habit save with an empty target, and the old rule
-- below refuses that row. The deploy already running is not affected. Safe to re-run.

-- Before: an amount habit had to have a target. Now a target is optional for
-- every habit, and when there is one it is above 0. With no target, a day is
-- complete once its amount is 1 or more.
alter table public.habits drop constraint if exists habits_target_valid;
alter table public.habits add constraint habits_target_valid
  check (target is null or target > 0);
