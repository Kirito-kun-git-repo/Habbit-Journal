-- Habit Journal — schedules, amounts, and a workout log.
-- Run this in the Supabase SQL editor BEFORE deploying the code that uses it.
-- Every new column has a default, so the deploy already running keeps working
-- against the new schema. Safe to re-run.

-- when a habit is due, and what a day of it records ---------------------------
-- schedule: 'daily', 'weekly' (scored per Monday–Sunday week) or 'weekdays'.
-- weekdays: the due days for 'weekdays', 0 = Monday … 6 = Sunday.
-- tracking: 'check' (a tick or subtasks), 'amount' (a number) or 'workout'.
-- target:   per day for daily/weekday amounts, per week for weekly habits.
-- unit:     what an amount counts, e.g. 'questions'.
-- Existing habits take the defaults and behave exactly as before.
alter table public.habits
  add column if not exists schedule text not null default 'daily',
  add column if not exists weekdays smallint[] not null default '{}',
  add column if not exists tracking text not null default 'check',
  add column if not exists target numeric,
  add column if not exists unit text;

alter table public.habits drop constraint if exists habits_schedule_valid;
alter table public.habits add constraint habits_schedule_valid
  check (schedule in ('daily', 'weekly', 'weekdays'));

alter table public.habits drop constraint if exists habits_weekdays_valid;
alter table public.habits add constraint habits_weekdays_valid
  check (
    weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]
    and (schedule <> 'weekdays' or cardinality(weekdays) > 0)
  );

alter table public.habits drop constraint if exists habits_tracking_valid;
alter table public.habits add constraint habits_tracking_valid
  check (tracking in ('check', 'amount', 'workout'));

-- An amount habit is scored against its target, so it can't go without one.
alter table public.habits drop constraint if exists habits_target_valid;
alter table public.habits add constraint habits_target_valid
  check ((target is null or target > 0) and (tracking <> 'amount' or target is not null));

alter table public.habits drop constraint if exists habits_unit_valid;
alter table public.habits add constraint habits_unit_valid
  check (unit is null or char_length(unit) <= 24);

-- exercises ---------------------------------------------------------------------
-- One row per lift the user has logged. Workout blocks on an entry point at
-- these by id, so renaming an exercise carries its whole history with it.
create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Case and outer spaces don't make a new exercise: "Bench press" and
-- " bench press " are the same lift.
create unique index if not exists exercises_user_name_idx
  on public.exercises (user_id, lower(trim(name)));

drop trigger if exists exercises_touch_updated_at on public.exercises;
create trigger exercises_touch_updated_at
  before update on public.exercises
  for each row execute function public.touch_updated_at();

alter table public.exercises enable row level security;

drop policy if exists "exercises_select_own" on public.exercises;
create policy "exercises_select_own" on public.exercises
  for select using (auth.uid() = user_id);

drop policy if exists "exercises_insert_own" on public.exercises;
create policy "exercises_insert_own" on public.exercises
  for insert with check (auth.uid() = user_id);

drop policy if exists "exercises_update_own" on public.exercises;
create policy "exercises_update_own" on public.exercises
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "exercises_delete_own" on public.exercises;
create policy "exercises_delete_own" on public.exercises
  for delete using (auth.uid() = user_id);

-- what a day recorded -------------------------------------------------------------
-- amount:  the number logged for an amount habit.
-- workout: [{ subtask_id, exercise_id, sets: [{ weight, reps }] }]. JSON on the
--          entry rather than a child table, so one upsert saves the whole day
--          or nothing.
alter table public.habit_entries
  add column if not exists amount numeric,
  add column if not exists workout jsonb not null default '[]'::jsonb;

alter table public.habit_entries drop constraint if exists habit_entries_amount_valid;
alter table public.habit_entries add constraint habit_entries_amount_valid
  check (amount is null or amount >= 0);

alter table public.habit_entries drop constraint if exists habit_entries_workout_array;
alter table public.habit_entries add constraint habit_entries_workout_array
  check (jsonb_typeof(workout) = 'array');
