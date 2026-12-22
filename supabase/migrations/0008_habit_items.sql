-- Habit Journal — a list for an amount habit: books, topics.
-- Run this in the Supabase SQL editor BEFORE deploying the code that uses it.
-- The new code reads habit_items at start and sends `items` with every entry, so
-- without this nothing loads or syncs. The deploy already running ignores all of
-- it. Safe to re-run.

-- has_list: an amount habit that names what it counts.
alter table public.habits add column if not exists has_list boolean not null default false;

-- the list -------------------------------------------------------------------------
-- finished_on: the day the user finished the book or topic; null while it is open.
create table if not exists public.habit_items (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  finished_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Case and outer spaces don't make a new name, as for exercises.
create unique index if not exists habit_items_name_idx
  on public.habit_items (user_id, habit_id, lower(trim(name)));

drop trigger if exists habit_items_touch_updated_at on public.habit_items;
create trigger habit_items_touch_updated_at
  before update on public.habit_items
  for each row execute function public.touch_updated_at();

alter table public.habit_items enable row level security;

-- Newer Supabase projects do not grant new tables by themselves, and without
-- this every read and write fails. The policies below still limit rows to their owner.
grant select, insert, update, delete on public.habit_items to authenticated, service_role;

drop policy if exists "habit_items_select_own" on public.habit_items;
create policy "habit_items_select_own" on public.habit_items
  for select using (auth.uid() = user_id);

drop policy if exists "habit_items_insert_own" on public.habit_items;
create policy "habit_items_insert_own" on public.habit_items
  for insert with check (auth.uid() = user_id);

drop policy if exists "habit_items_update_own" on public.habit_items;
create policy "habit_items_update_own" on public.habit_items
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "habit_items_delete_own" on public.habit_items;
create policy "habit_items_delete_own" on public.habit_items
  for delete using (auth.uid() = user_id);

-- what a day's amount was made of ----------------------------------------------------
-- [{ item_id, count }]. JSON on the entry, like `workout`, so one upsert saves the
-- whole day or nothing. `amount` stays the score.
alter table public.habit_entries
  add column if not exists items jsonb not null default '[]'::jsonb;

alter table public.habit_entries drop constraint if exists habit_entries_items_array;
alter table public.habit_entries add constraint habit_entries_items_array
  check (jsonb_typeof(items) = 'array');
