-- Habit Journal — a description for a habit: what it is and why it was started.
-- Run this in the Supabase SQL editor BEFORE deploying the code that uses it.
-- Without it no description saves; the rest of the app works. The deploy
-- already running ignores it. Safe to re-run.

-- Free text, null when there is none. The row policies and grants of habits
-- already cover it.
alter table public.habits add column if not exists description text;
alter table public.habits drop constraint if exists habits_description_length;
alter table public.habits add constraint habits_description_length
  check (description is null or char_length(description) <= 500);
