# Weekly habits, amounts, quick ticks and a workout log — design

Date: 2026-12-17
Branch: `feature/weekly-habits-workouts`

## Problem

Every habit is daily. The grid, the day-total chart, Consistency % and streaks
treat each empty day as a miss. Two real habits do not fit that:

- **Gym** — four splits (Chest, Back, Legs, Shoulders), each once a week, on no
  fixed day. On a gym day the user wants to log the exercises, every set's
  weight and reps, and compare against earlier sessions.
- **DSA** — a weekly total of questions, done on whichever days suit.

The user also wants faster ways to tick a habit than opening the entry dialog.

## Decisions (from the brainstorm)

| Question | Decision |
|---|---|
| Schedules | Each habit picks one: daily, weekly target, or fixed weekdays |
| Set detail | Every set separately: weight × reps |
| Comparison | "Last time" while logging, a progress chart per exercise, and PRs |
| New session start | Copy the last session of the same split, as placeholders |
| DSA goal | A typed number per session, goal = weekly total |
| Quick ticks | A Today view and one-tap ticks in the grid |
| Workout storage | JSON on the entry + an `exercises` table (approach A) |
| Day-total chart | Counts only habits due that day; weekly habits are left out |
| Start tab | Today; the app remembers the last tab |
| Weight unit | kg only |

## 1. Habit model

### New habit settings

| Column | Type | Default | Meaning |
|---|---|---|---|
| `schedule` | `'daily' \| 'weekly' \| 'weekdays'` | `'daily'` | When the habit is due |
| `weekdays` | `smallint[]`, 0 = Mon … 6 = Sun | `{}` | Due days for `weekdays` |
| `tracking` | `'check' \| 'amount' \| 'workout'` | `'check'` | What a day records |
| `target` | `numeric`, > 0, nullable | `null` | Per day (daily/weekdays + amount) or per week (weekly) |
| `unit` | `text`, ≤ 24 chars, nullable | `null` | Label for amounts, e.g. "questions" |

Existing habits become `daily` + `check` and behave exactly as before.

Weekday numbering matches `weekStart()` in `src/lib/dates.ts`, which already
treats Monday as the first day of the week: `(getDay() + 6) % 7`.

### Tracking types

- **check** — the current behaviour: a toggle, or subtasks with equal shares.
- **amount** — the entry stores a number. Subtasks are hidden and ignored for
  amount habits.
- **workout** — the same "done" rules as `check` (subtasks or the toggle), plus
  an exercise log. Tracking a workout does not change how a day is scored.

### What "done" means

Daily and weekday habits score a **day**. Weekly habits score a **week**
(Monday to Sunday).

| Schedule + tracking | Unit scored | done / total | Complete when |
|---|---|---|---|
| daily or weekdays, check/workout | day | as today (`dayProgress`) | as today |
| daily or weekdays, amount | day | `amount / target` | `amount >= target` |
| weekly, check/workout, with subtasks | week | distinct live subtasks ticked in the week / subtask count | every subtask ticked at least once |
| weekly, amount | week | Σ amounts in the week / `target` | sum `>= target` |
| weekly, check/workout, no subtasks | week | days completed in the week / (`target ?? 1`) | count `>= target` |

`fraction = min(done / total, 1)` in every row.

A weekday habit on an **off day** may still be logged. The cell shows the mark,
but the day is not scheduled, so it adds nothing to %, streaks or the chart.

Changing a habit's settings re-scores history against the new settings. No
stored data changes. This matches how adding or removing a subtask works today.

**Dry run — DSA, weekly, amount, target 15, week of Mon 14 Dec 2026**

| Day | amount | Week sum | fraction |
|---|---|---|---|
| Mon 14 | 4 | 4 | 0.27 |
| Wed 16 | 5 | 9 | 0.60 |
| Sat 19 | 3 | 12 | 0.80 |
| Sun 20 | 3 | 15 | 1.00 — complete |

**Dry run — Gym, weekly, workout, subtasks C/B/L/S**

Mon ticks Chest, Tue ticks Back, Thu ticks Chest again. Distinct = {C, B} → 2/4
= 0.5. Fri ticks Legs and Shoulders → {C, B, L, S} → 4/4, complete.

## 2. Where scores show

### Grid

- **Daily** rows: unchanged.
- **Weekday** rows: off days are hatched and dimmer. A logged off day still shows
  its mark.
- **Weekly** rows: a cell shows a mark only when something was done that day —
  ✓, the amount (e.g. `4`), or the initial letter of each ticked split (e.g.
  `C`). An empty day has no "missed" styling.
- The sticky label of a weekly habit shows this week's progress, e.g.
  `2/4 this week` or `12/15 questions`.
- The **Sunday** cell of each week that has started (Monday ≤ today) carries a
  small week pill: ✓ when complete, otherwise `done/total`.

### Day-total chart

- The day's denominator is the habits **due** that day: daily habits, plus
  weekday habits whose weekday it is.
- Each due habit owns `1 / due` of the bar, scaled by its day fraction.
- Weekly habits do not appear. A day with no due habits draws no bar.

### Consistency view (month)

| Schedule | % | Current streak | Best streak |
|---|---|---|---|
| daily | as today | as today | as today |
| weekdays | Σ fraction over scheduled elapsed days ÷ their count | consecutive complete **scheduled** days | longest such run |
| weekly | mean week fraction over the month's counted weeks | consecutive complete **weeks** | longest such run |

- A week counts toward a month when it overlaps that month. A week across two
  months (Mon 28 Dec – Sun 3 Jan) counts in both.
- The **current** week counts toward % only once it is complete. It never breaks
  a streak until it ends. This mirrors the existing rule that an unlogged today
  does not break a daily streak.
- For a weekday streak, if today is scheduled and not done yet, the walk starts
  from the previous scheduled day.
- Weekly streaks read "3 week streak", not "days".

### Weekly view

Daily and weekday rows stay as they are (off days hatched). Weekly habits get a
final column with the week's `done/total` and a ✓ when complete.

### Journal and Weekly cards

- An amount entry shows `4 questions`.
- A workout entry shows one summary line per split, e.g.
  `Chest · 4 exercises · 1,540 kg · ★ 1 PR`.

## 3. Quick ticks

### Today view

New first tab, `today`. The app opens on the last tab used, kept in the
settings store next to `gridMode`; a first visit opens on Today.

```
 ‹  Thu 17 Dec  ›                              Today 2/3 · 67%
 DUE TODAY
 ( ✓ )  Read                      [ − ] 20 [ + ] of 20 pages
 ( ✓ )  Meditate
 (   )  Swim                      Mon · Wed · Fri
 THIS WEEK
 Gym                                               2/4
   [✓ Chest · Mon] [✓ Back · Tue] [ Legs ] [ Shoulders ]
                                         Log exercises ›
 DSA                                               12/15
   [ − ] 0 [ + ] questions today
 NOT TODAY (2) ▸
```

- The header summary `2/3 · 67%` reads: complete due habits / due habits, and
  the day-total fraction the chart uses for that day.
- **Due today**: daily habits, and weekday habits scheduled on the selected day.
  - A plain check habit has a 44px round tick button.
  - A habit with subtasks shows one chip per subtask.
  - An amount habit shows `AmountInput` (− / number / +, step 1) and
    "of {target} {unit}".
- **This week**: weekly habits with a progress bar for the week holding the
  selected day.
  - A subtask chip already ticked on another day this week reads
    "Chest · Mon" and is done. Tapping it ticks the subtask for the selected day
    as well.
  - On a workout habit, ticking a split shows "Log exercises ›", which opens the
    entry dialog scrolled to that split's workout block.
- **Not today**: weekday habits that are off on the selected day, folded by
  default.
- Tapping a card body (outside the controls) opens the full entry dialog.
- In this view the header's ‹ › step one **day**; "Today" returns to today. The
  header label is the long date.
- Every change here saves straight away through the same optimistic
  `saveEntry` the dialog uses. Amount changes save after 600 ms without input,
  so tapping + five times sends one write.

### One-tap in the grid

| Habit | Tap on a past or today cell |
|---|---|
| check, no subtasks | Toggle `completed` |
| subtasks, amount or workout | Open `QuickPopover` at the cell: chips or `AmountInput`, plus "Open entry" |

- **Untick rule**: unticking keeps photos, note and amount. On a workout habit
  it also removes the unticked split's sets (or, for a habit without splits, the
  day's sets), matching the entry dialog. Undo restores them. A habit that is
  not tracked as Workout keeps its sets. If the entry then holds nothing (no
  photos, no note, no completed subtasks, no amount, no workout), the app
  deletes it so no grey "logged, not completed" dot remains. This delete path
  never removes photos, because it only runs when there are none.
- **Open the entry**: a small ⤢ button in the cell's top-right corner. It shows
  on hover and on keyboard focus in Compact mode and always in Detailed mode.
  On touch, a 500 ms long-press opens the entry.
- **Future cells**: a tap opens the entry dialog, as now. One-tap is off so a
  stray tap cannot mark tomorrow done.
- **Undo**: every one-tap or Today change raises a toast with an **Undo** button
  for 5 s. Undo restores the previous entry snapshot (`saveEntry(previous)`), or
  deletes the entry if there was none before.

`Toast.notify` gains an optional `action: { label, onClick }`.

## 4. Workout log

### Data

```ts
type Exercise = { id: string; user_id: string; name: string; created_at: string; updated_at: string };

type WorkoutSet = { weight: number | null; reps: number };   // kg; null = bodyweight
type WorkoutBlock = {
  subtask_id: string | null;   // the split; null when the habit has no subtasks
  exercise_id: string;
  sets: WorkoutSet[];          // only confirmed sets are stored
};

// habit_entries.workout: WorkoutBlock[]   (default [])
// habit_entries.amount:  number | null
```

Limits, checked in the UI and in `normalizeEntry`: `reps` is an integer 1–999,
`weight` is 0–1000 or `null`.

Blocks whose `subtask_id` no longer exists are hidden in the entry dialog but
kept in storage. The Lifts view reads sets by exercise, so removing a split
never loses lift history.

### Entry dialog

For a workout habit, `WorkoutLog` renders one block group per ticked split (or
one group for a habit with no subtasks), below the subtasks list.

Each exercise card shows:

- the name and the current best ("best 70 kg");
- "Last time · {date} · 60×10 · 62.5×8 · 67.5×6" from the most recent earlier
  session of that exercise (any split);
- one row per set: weight input with − / + (2.5 kg steps), reps input, a ✓
  button, ★ PR when it applies, and × to remove;
- "+ set", which adds a row with the previous row's values as placeholders.

Below the cards, an **Add exercise** combobox suggests names from the exercise
list, most recently used first. Enter on a new name creates the exercise.

### Copy last session

1. A split is ticked, and today's entry has no block for it.
2. `lastSession(entries, habitId, subtaskId, date)` finds the latest entry of
   this habit with `date < today` that has a block for this split with ≥ 1 set.
3. `WorkoutLog` copies that split's exercise list and set count into the draft.
4. Each copied set is **unconfirmed**: its inputs are empty and show last time's
   weight and reps as placeholder text.
5. ✓ confirms a set with the placeholder values. Typing into either input also
   confirms it.
6. On save, only confirmed sets are stored. An exercise with no confirmed sets
   is dropped.

Why placeholders: real copied values would record an exercise you skipped as
done. Placeholders keep the log honest and still show the number to beat.

Draft shape inside the component:
`{ exerciseId, sets: { weight: string; reps: string; confirmed: boolean; hint?: WorkoutSet }[] }`.

### PRs

- `priorBest(entries, exerciseId, date)` is the heaviest weight in any set of
  that exercise on a date before `date`.
- A weighted set is a PR when its weight is above both the prior best and every
  earlier set of the same exercise in this session. A tie is not a PR.
- A bodyweight set (`weight = null`) compares reps against earlier bodyweight
  sets the same way.
- An exercise with no earlier date shows no PR badges. A first session is not a
  record of anything.

| Set today | Best so far | PR? |
|---|---|---|
| 65 × 8 | 70 | no |
| 72.5 × 5 | 70 | ★ yes; best becomes 72.5 |
| 72.5 × 4 | 72.5 | no — tie |

### Session stats

- `topWeight` = the highest weight in the session.
- `volume` = Σ `weight × reps`. Example: 60×10 + 65×8 + 70×6 =
  600 + 520 + 420 = **1,540 kg**.
- A bodyweight-only exercise uses top reps and total reps instead.

## 5. Lifts view

New tab `lifts`, shown only when at least one habit has `tracking = 'workout'`.

- **Left list**: exercises grouped under the split they were last logged in,
  each with its PR and last date. Picking one selects it.
- **Chart** (plain SVG, like `DayTotalChart`): one x step per session; a line
  for top weight and bars for volume, each with its own scale. Range buttons:
  3 months, 6 months, 1 year, all. Default: 3 months.
- **History**: a table of sessions, newest first: date, split, sets.
- **PR table**: every exercise with its best weight (or reps) and the date.
- **Rename**: a pencil next to the selected exercise's name. Entries reference
  the exercise id, so history follows the new name. Renaming into an existing
  name is refused with a toast.

## 6. Manage habits

The add form and each habit's expand panel gain:

- **Schedule**: a segmented control — Daily · Weekly · Days. "Days" reveals
  seven toggles, Mon to Sun.
- **Track**: Tick · Amount · Workout.
- **Target** and **Unit**: the label follows the settings — "per day" (daily or
  weekdays + amount), "times per week" (weekly + tick/workout, no subtasks),
  "total per week" (weekly + amount). Hidden for weekly habits with subtasks,
  where the goal is every subtask once.
- Subtasks are hidden for amount habits.
- Validation: weekly tick target 1–7, amount target > 0, at least one day for
  "Days". The DB constraints in §7 enforce `target > 0`, the day list and the
  amount-needs-a-target rule. The 1–7 cap is UI-only.

The header line "Every habit shows on every day." is replaced by a line that
names the three schedules.

## 7. Data layer

### Migration `supabase/migrations/0006_schedules_amounts_workouts.sql`

Safe to re-run, like 0002–0005.

```sql
alter table public.habits
  add column if not exists schedule text not null default 'daily',
  add column if not exists weekdays smallint[] not null default '{}',
  add column if not exists tracking text not null default 'check',
  add column if not exists target numeric,
  add column if not exists unit text;
-- checks: schedule in (...), tracking in (...), weekdays <@ {0..6},
-- schedule <> 'weekdays' or cardinality(weekdays) > 0,
-- target is null or target > 0, unit is null or char_length(unit) <= 24,
-- tracking <> 'amount' or target is not null

create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists exercises_user_name_idx
  on public.exercises (user_id, lower(trim(name)));
-- touch_updated_at trigger and the four RLS policies, as for habit_subtasks

alter table public.habit_entries
  add column if not exists amount numeric,
  add column if not exists workout jsonb not null default '[]'::jsonb;
```

The user runs it in the Supabase SQL editor **before** deploying. Every new
column has a default, so the current deploy keeps working on the new schema.

### `HabitStore` changes

```ts
type HabitSettings = Pick<Habit, "schedule" | "weekdays" | "tracking" | "target" | "unit">;

createHabit(name, color, imagePath?, settings?: HabitSettings): Promise<Habit>;
updateHabitSettings(id: string, settings: HabitSettings): Promise<void>;

listExercises(): Promise<Exercise[]>;
createExercise(name: string): Promise<Exercise>;   // returns the existing row on a name clash
renameExercise(id: string, name: string): Promise<void>;
```

`EntryDraft` and `HabitEntry` gain `amount` and `workout`. Both stores
implement the additions. The local store keeps `exercises` in its `Db` object.

### Normalising old rows

- `normalizeHabit` fills the five settings with their defaults when absent
  (old localStorage rows, or a DB read before the migration).
- `normalizeEntry` fills `amount: null` and `workout: []`, and drops malformed
  sets.

### `useHabitData`

- Holds `exercises` and exposes `addExercise`, `renameExercise`,
  `updateHabitSettings`.
- Adds `quickSave(habitId, date, patch)`: merges the patch into the current
  entry (or an empty draft), applies the untick rule from §3, and returns the
  previous snapshot for Undo.

## 8. Code layout

New:

- `src/lib/schedule.ts` — `isDue`, `isOffDay`, `weekProgress`,
  `dayProgressFor` (adds amount), schedule-aware current/best streaks.
- `src/lib/workout.ts` — `lastSession`, `priorBest`, `markPRs`,
  `sessionStats`, `exerciseHistory`.
- `src/components/today/TodayView.tsx`
- `src/components/lifts/LiftsView.tsx`, `src/components/lifts/LiftChart.tsx`
- `src/components/entries/WorkoutLog.tsx`
- `src/components/entries/AmountInput.tsx`
- `src/components/calendar/QuickPopover.tsx`

Changed: `lib/data/types.ts`, `supabaseStore.ts`, `localStore.ts`,
`normalize.ts`, `lib/progress.ts`, `lib/stats.ts`, `lib/hooks/useHabitData.ts`,
`lib/store/settings.ts`, `HabitTracker.tsx`, `CalendarHeader.tsx`,
`CalendarGrid.tsx`, `HabitCell.tsx`, `DayTotalChart.tsx`,
`ConsistencyView.tsx`, `WeeklyView.tsx`, `JournalView.tsx`,
`EntryDialog.tsx`, `HabitManager.tsx`, `Toast.tsx`, `ViewSwitcher.tsx`,
`lib/seed.ts` (demo data gets a Gym and a DSA habit), `README.md`.

`EntryDialog.tsx` is already 512 lines. The workout and amount UI live in their
own components so the dialog only wires them in.

## 9. Errors and edge cases

- Writes stay optimistic and revert with a toast on failure, as now.
- A workout lives in the entry row, so one upsert saves the whole day or
  nothing.
- A new exercise is its own insert, made when it is added. If the entry save
  then fails, the unused exercise stays in the list. That is harmless.
- A block that references an unknown exercise id shows "Unknown exercise"
  instead of failing.
- Week maths uses ISO date strings and `weekStart()`, never `Date` arithmetic
  across time zones, per the README's date rules.

## 10. Build order

Each phase ends with lint, typecheck, build and a commit, and leaves the app
working.

1. **Schedules + amount** — migration, types, stores, normalisers,
   `schedule.ts`, grid, chart, Consistency, Weekly, Journal, Manage habits.
2. **Quick ticks** — Today view, `quickSave`, one-tap grid ticks,
   `QuickPopover`, Undo toast, remembered tab.
3. **Workout log** — exercises in the stores, `workout.ts`, `WorkoutLog`, copy
   last session, PRs, card summaries.
4. **Lifts view** — chart, history, PR table, rename.

## 11. Testing

- Add **Vitest** as a dev dependency with an `npm test` script. Unit tests sit
  next to the logic: `src/lib/*.test.ts`.
- Covered: `weekProgress` for every row of the table in §1; week boundaries
  (Sunday → Monday, a week across months and years); weekday and weekly
  streaks, including the "current week does not break" rule; amount day
  fractions; `lastSession` picking the right split and date; `markPRs` with
  ties, first sessions and bodyweight sets; `sessionStats`; the untick rule in
  `quickSave`'s merge function; `normalizeHabit` / `normalizeEntry` on old rows.
- UI: run the app in demo mode and check every view in a browser at desktop and
  phone width. After the user runs the migration, one pass against Supabase.

## Out of scope

lb units, saved plans per split, deleting or merging exercises, rest timers, a
problem list for DSA, reminders, and server-side aggregation.
