-- Habit Journal — a photo and a note for each thing an amount habit counts:
-- one card per LeetCode question, with what was learned from it.
-- Run this in the Supabase SQL editor BEFORE deploying the code that uses it.
-- The new code sends `parts` with every entry, so without this no day saves.
-- The deploy already running ignores all of it. Safe to re-run.

-- has_parts: an amount habit whose days are made of cards. The day's amount
-- is then the number of cards.
alter table public.habits add column if not exists has_parts boolean not null default false;

-- [{ id, title, photo_path, note }]. JSON on the entry, like `workout` and
-- `items`, so one upsert saves the whole day or nothing.
alter table public.habit_entries
  add column if not exists parts jsonb not null default '[]'::jsonb;

alter table public.habit_entries drop constraint if exists habit_entries_parts_array;
alter table public.habit_entries add constraint habit_entries_parts_array
  check (jsonb_typeof(parts) = 'array');
