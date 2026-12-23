-- Habit Journal — a cover for a book or topic.
-- Run this in the Supabase SQL editor BEFORE deploying the code that uses it.
-- Without it no cover saves; the rest of the app works. The deploy already
-- running ignores it. Safe to re-run.

-- A path in the habit-photos bucket, as habits.image_path; null without a cover.
-- The row policies and grants of habit_items already cover it.
alter table public.habit_items add column if not exists image_path text;
