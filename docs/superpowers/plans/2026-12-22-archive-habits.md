# Archive a habit — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A habit can be archived: it stays visible, with its history, on the days before the archive, and is gone from later days.

**Architecture:** One nullable date, `habits.archived_on`, holds the first day the habit is not active. One rule in `src/lib/schedule.ts`, `isActiveOn`, decides every view and score. `listHabits()` still returns archived habits, and each view filters by date.

**Tech Stack:** Next 15, React 19, TypeScript strict, Tailwind v4, supabase-js 2, Vitest 3 (node environment).

**Spec:** `docs/superpowers/specs/2026-12-22-archive-habits-design.md`

## Global Constraints

- No new dependency.
- `archived_on` is the **first inactive day**. Active means `!habit.archived_on || date < habit.archived_on`. Test it by truthiness, never `=== null`: an offline copy saved before this release has no such field.
- Archive date: tomorrow if today has an entry, otherwise today. Dates are the phone's local dates, from `today()`.
- Never connect to the real Supabase project in Tasks 1–8. Browser checks run in demo mode, with `NEXT_PUBLIC_SUPABASE_URL=` and `NEXT_PUBLIC_SUPABASE_ANON_KEY=` empty. Never create `.env.local`.
- Do not apply the migration, push, open a PR or merge without the user's yes (Task 9).
- UI copy, verbatim: `Archived`, `Archived (n)`, `Archived <Habit>` with `Undo`, `Last day Dec 21, 2026`, `Restore`, `<Habit> (archived)`, `–` (en dash) for no score.
- Match the surrounding code: short "why" comments, Tailwind tokens (`text-muted`, `bg-page`, `border-line`).
- Commit messages: sentence case, imperative. End each with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## File map

| File | Task | Responsibility |
|---|---|---|
| `supabase/migrations/0007_archive_habits.sql` | 1 | The column |
| `src/lib/data/types.ts`, `normalize.ts`, `supabaseStore.ts`, `localStore.ts` | 1 | Read and write `archived_on` |
| `src/lib/offline/offlineStore.ts`, `fakeRemote.ts` | 1 | The same, behind the phone's copy |
| `src/lib/schedule.ts` | 2 | The rule and the scores |
| `src/lib/habitOrder.ts` (new) | 3 | Moves that skip archived habits |
| `src/lib/hooks/useHabitData.ts` | 3 | Archive and restore |
| `src/components/habits/HabitManager.tsx`, `ui/icons.tsx`, `HabitTracker.tsx` | 4 | Controls and the toast |
| `src/components/today/TodayView.tsx`, `weekly/WeeklyView.tsx` | 5 | Day and week views |
| `src/components/consistency/ConsistencyView.tsx`, `journal/JournalView.tsx` | 6 | Month and journal views |
| `src/lib/hooks/useDayScroller.ts`, `calendar/*Grid.tsx`, `HabitCell.tsx` | 7 | Grid rows and blank cells |
| `README.md` | 8 | Docs, after the browser checks |

---

### Task 0: Workspace

- [ ] **Step 1: Create the worktree and install**

```bash
cd /home/kirito/habit-journal
git worktree add ../habit-journal.worktrees/archive-habits -b feature/archive-habits main
cp docs/superpowers/specs/2026-12-22-archive-habits-design.md ../habit-journal.worktrees/archive-habits/docs/superpowers/specs/
cp docs/superpowers/plans/2026-12-22-archive-habits.md ../habit-journal.worktrees/archive-habits/docs/superpowers/plans/
cd ../habit-journal.worktrees/archive-habits
npm ci
```

- [ ] **Step 2: Check the baseline**

Run: `npm test && npx tsc --noEmit`
Expected: all files pass, no type errors. In the main checkout three offline test files fail, because `fake-indexeddb` is not installed there. If they still fail here, stop and report.

- [ ] **Step 3: Commit the documents**

```bash
git add docs/superpowers
git commit -m "Plan archiving a habit"
```

Every later path is relative to this worktree.

---

### Task 1: Store the archive date

**Files:**
- Create: `supabase/migrations/0007_archive_habits.sql`
- Modify: `src/lib/data/types.ts`, `src/lib/data/normalize.ts`, `src/lib/data/supabaseStore.ts`, `src/lib/data/localStore.ts`, `src/lib/offline/offlineStore.ts`, `src/lib/offline/fakeRemote.ts`, `src/lib/testFixtures.ts`
- Test: `src/lib/data/normalize.test.ts`, `src/lib/data/localStore.test.ts`, `src/lib/offline/offlineStore.test.ts` (and the `Habit` literals in `src/lib/quick.test.ts`, `src/lib/workout.lifts.test.ts`)

**Interfaces:**
- Produces: `Habit.archived_on: ISODate | null`; `HabitStore.setHabitArchived(id: string, archivedOn: ISODate | null): Promise<void>`

- [ ] **Step 1: Write the failing tests**

In `normalize.test.ts`, add `archived_on: null,` to the expected object of "makes a habit stored before schedules a daily tick habit", then add inside `describe("normalizeHabit")`:

```ts
  it("keeps an archive date, and drops one it can't read", () => {
    expect(normalizeHabit({ ...oldHabit, archived_on: "2026-12-22" }).archived_on).toBe("2026-12-22");
    expect(normalizeHabit({ ...oldHabit, archived_on: "yesterday" }).archived_on).toBeNull();
    expect(normalizeHabit(oldHabit).archived_on).toBeNull();
  });
```

If another test in that file compares a whole habit with `toEqual`, add `archived_on: null` to its expected object too.

Append to `localStore.test.ts`:

```ts
describe("localStore archive", () => {
  it("sets and clears the date, and still lists the habit", async () => {
    const habit = await localStore.createHabit("Gym", "#e11d48");
    expect(habit.archived_on).toBeNull();
    await localStore.setHabitArchived(habit.id, "2026-12-22");
    expect((await localStore.listHabits()).map((h) => h.archived_on)).toEqual(["2026-12-22"]);
    await localStore.setHabitArchived(habit.id, null);
    expect((await localStore.listHabits())[0].archived_on).toBeNull();
  });

  it("refuses a habit that is gone", async () => {
    await expect(localStore.setHabitArchived("nope", "2026-12-22")).rejects.toThrow("That habit no longer exists.");
  });
});
```

Add inside `describe("setup")` in `offlineStore.test.ts`:

```ts
  it("archives on the server, then in the phone's copy", async () => {
    const habit = await store.createHabit("Swim", "#0ea5e9");
    await store.setHabitArchived(habit.id, "2026-12-22");
    expect(fake.habits[0].archived_on).toBe("2026-12-22");
    expect((await db.getSnapshot(USER))?.habits[0].archived_on).toBe("2026-12-22");
    await store.setHabitArchived(habit.id, null);
    expect((await db.getSnapshot(USER))?.habits[0].archived_on).toBeNull();
  });

  it("refuses to archive without a connection", async () => {
    online = false;
    await expect(store.setHabitArchived("habit-1", "2026-12-22")).rejects.toThrow("Needs a connection");
    expect(fake.calls).not.toContain("setHabitArchived");
  });
```

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run src/lib/data src/lib/offline/offlineStore.test.ts`
Expected: FAIL, `setHabitArchived is not a function`, and `archived_on` missing.

- [ ] **Step 3: Write the migration**

```sql
-- Habit Journal — archive a habit.
-- Run this in the Supabase SQL editor BEFORE deploying the code that uses it.
-- The deploy already running ignores the new column. Safe to re-run.

-- archived_on: the first day the habit is no longer active. Days before it still
-- show the habit. Null means not archived. The row policies on habits cover it.
alter table public.habits add column if not exists archived_on date;
```

- [ ] **Step 4: Add the type and the store method**

`types.ts`, in `Habit` after `unit`:

```ts
  /** The first day the habit is no longer active; null while it is not archived. */
  archived_on: ISODate | null;
```

`types.ts`, in `HabitStore` before `deleteHabit`:

```ts
  /** Archives from `archivedOn`, the first inactive day; null restores. Entries stay. */
  setHabitArchived(id: string, archivedOn: ISODate | null): Promise<void>;
```

`normalize.ts`: replace the signature of `normalizeHabit`, and add the field to its return after `unit,`:

```ts
export function normalizeHabit(
  row: Omit<Habit, keyof HabitSettings | "archived_on"> & Partial<HabitSettings> & { archived_on?: unknown },
): Habit {
```

```ts
    // Missing before migration 0007, and in rows saved before archives existed.
    archived_on:
      typeof row.archived_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.archived_on)
        ? row.archived_on
        : null,
```

`supabaseStore.ts`, before `deleteHabit`:

```ts
  async setHabitArchived(id, archivedOn) {
    const { error, status } = await supabaseClient()
      .from("habits")
      .update({ archived_on: archivedOn })
      .eq("id", id);
    if (error) fail(archivedOn ? "Could not archive the habit" : "Could not restore the habit", error, status);
  },
```

`localStore.ts`: add `archived_on: null,` after `is_active: true,` in `createHabit`, and before `deleteHabit`:

```ts
  async setHabitArchived(id, archivedOn) {
    const userId = currentUserId();
    const db = read();
    const habit = db.habits.find((h) => h.id === id && h.user_id === userId);
    if (!habit) throw new StoreError("That habit no longer exists.");
    habit.archived_on = archivedOn;
    habit.updated_at = now();
    write(db);
  },
```

`offlineStore.ts`, before `deleteHabit`:

```ts
    setHabitArchived: (id, archivedOn) =>
      setup(() => remote.setHabitArchived(id, archivedOn), mapHabit(id, { archived_on: archivedOn })),
```

`fakeRemote.ts`: add `archived_on: null,` after `is_active: true,`, and before `deleteHabit`. The habit is replaced, not changed in place, because `listHabits` hands out the same objects:

```ts
    async setHabitArchived(id, archivedOn) {
      call("setHabitArchived");
      const index = habits.findIndex((h) => h.id === id);
      if (index >= 0) habits[index] = { ...habits[index], archived_on: archivedOn };
    },
```

Add `archived_on: null,` after `is_active: true,` in `testFixtures.ts`, `quick.test.ts` and `workout.lifts.test.ts`.

- [ ] **Step 5: Run everything**

Run: `npm test && npx tsc --noEmit`
Expected: PASS. If `tsc` names another `RemoteStore` or `HabitStore` implementation (for example `demoRemote.ts`), it needs the same one-line pass-through: `setHabitArchived: (id, archivedOn) => <inner>.setHabitArchived(id, archivedOn)`, written in that file's own style.

- [ ] **Step 6: Commit**

```bash
git add supabase src
git commit -m "Store the day a habit is archived"
```

---

### Task 2: The rule and the scores

**Files:**
- Modify: `src/lib/schedule.ts`
- Create: `src/lib/schedule.archive.test.ts`

**Interfaces:**
- Consumes: `Habit.archived_on`
- Produces:
  - `isActiveOn(habit: Habit, date: ISODate): boolean`
  - `archiveDate(todayISO: ISODate, loggedToday: boolean): ISODate`
  - `monthPercent(...): number | null` (null only for an archived habit with nothing to score)
  - `streaks(...): { current: number | null; best: number; unit: "day" | "week" }` (null for an archived habit)
  - `isDue`, `isOffDay`, `weekProgress`, `dayTotal` and `gridWeeks` keep their signatures and ignore inactive days

- [ ] **Step 1: Write the failing tests**

`src/lib/schedule.archive.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { Habit, HabitEntry } from "./data/types";
import { addDays, dateRange, monthDays, type ISODate } from "./dates";
import {
  archiveDate,
  dayTotal,
  gridWeeks,
  isActiveOn,
  isDue,
  isOffDay,
  monthPercent,
  streaks,
  weekProgress,
} from "./schedule";
import { dsa, gym, gymSplits, lookupFrom, makeEntry, meditate, read, swim } from "./testFixtures";

const DECEMBER = monthDays(2026, 11);
const archived = (habit: Habit, archived_on: ISODate): Habit => ({ ...habit, archived_on });
const done = (habitId: string, ...dates: ISODate[]) =>
  dates.map((date) => makeEntry(habitId, date, { completed: true }));
const datesOf = (entries: HabitEntry[]) => entries.map((entry) => entry.date);

/** Chest Mon, Back Tue, Legs Thu, Shoulders Sat. */
const fullGymWeek = (monday: ISODate) =>
  [["chest", 0], ["back", 1], ["legs", 3], ["shoulders", 5]].map(([split, day]) =>
    makeEntry("gym", addDays(monday, Number(day)), { completed_subtasks: [`gym-${split}`] }),
  );

describe("isActiveOn", () => {
  it("ends on the archive date, and never without one", () => {
    const habit = archived(meditate, "2026-12-22");
    expect(isActiveOn(habit, "2026-12-21")).toBe(true);
    expect(isActiveOn(habit, "2026-12-22")).toBe(false);
    expect(isActiveOn(meditate, "2030-01-01")).toBe(true);
  });

  it("reads a copy saved before archives existed as active", () => {
    const { archived_on: _gone, ...old } = meditate;
    expect(isActiveOn(old as Habit, "2026-12-22")).toBe(true);
  });
});

describe("archiveDate", () => {
  it("is today, or tomorrow when today already has a log", () => {
    expect(archiveDate("2026-12-31", false)).toBe("2026-12-31");
    expect(archiveDate("2026-12-31", true)).toBe("2027-01-01");
  });
});

describe("an archived habit's days", () => {
  it("are neither due nor off from the archive date on", () => {
    const habit = archived(swim, "2026-12-16"); // Mon · Wed · Fri
    expect(isDue(habit, "2026-12-14")).toBe(true);
    expect(isDue(habit, "2026-12-16")).toBe(false);
    expect(isOffDay(habit, "2026-12-15")).toBe(true);
    expect(isOffDay(habit, "2026-12-17")).toBe(false);
  });

  it("leave the day total (2 habits due on Mon 21, 1 on Tue 22)", () => {
    const habits = [meditate, archived(read, "2026-12-22")];
    expect(dayTotal(habits, "2026-12-21", {}, {}).due).toBe(2);
    expect(dayTotal(habits, "2026-12-22", {}, {}).due).toBe(1);
  });
});

describe("an archived habit's weeks", () => {
  it("leave out what was logged from the archive date on", () => {
    const lookup = lookupFrom([
      makeEntry("dsa", "2026-12-21", { amount: 5 }),
      makeEntry("dsa", "2026-12-24", { amount: 10 }),
    ]);
    expect(weekProgress(archived(dsa, "2026-12-23"), "2026-12-21", lookup, []).done).toBe(5);
  });

  it("carry no pill once their Sunday is inactive", () => {
    const strip = dateRange("2026-12-07", "2026-12-27");
    const { pills } = gridWeeks([archived(dsa, "2026-12-17")], strip, {}, {}, "2026-12-22");
    expect(Object.keys(pills.dsa)).toEqual(["2026-12-13"]);
  });
});

describe("monthPercent of an archived habit", () => {
  it("counts a daily habit's active days only (2 of 2 → 100)", () => {
    const lookup = lookupFrom(done("meditate", "2026-12-01", "2026-12-02"));
    expect(monthPercent(archived(meditate, "2026-12-03"), DECEMBER, lookup, [], "2026-12-22")).toBe(100);
  });

  it("leaves out an unfinished short week, and counts a finished one", () => {
    const habit = archived(dsa, "2026-12-23"); // Wednesday
    const before = [
      makeEntry("dsa", "2026-12-07", { amount: 15 }),
      makeEntry("dsa", "2026-12-14", { amount: 15 }),
    ];
    // Weeks of Nov 30 (0), Dec 7 (1), Dec 14 (1): 2 of 3 → 67.
    const short = [...before, makeEntry("dsa", "2026-12-21", { amount: 5 })];
    expect(monthPercent(habit, DECEMBER, lookupFrom(short), [], "2026-12-31")).toBe(67);
    // The short week reached 15, so it joins: 3 of 4 → 75.
    const finished = [...before, makeEntry("dsa", "2026-12-21", { amount: 15 })];
    expect(monthPercent(habit, DECEMBER, lookupFrom(finished), [], "2026-12-31")).toBe(75);
  });

  it("is null when nothing can be scored, not 0", () => {
    expect(monthPercent(archived(dsa, "2026-12-02"), DECEMBER, lookupFrom([]), [], "2026-12-22")).toBeNull();
  });
});

describe("streaks of an archived habit", () => {
  it("keep the best run of active days and have no current one", () => {
    const entries = done("meditate", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05");
    expect(streaks(archived(meditate, "2026-12-04"), lookupFrom(entries), datesOf(entries), [], "2026-12-22")).toEqual({
      current: null,
      best: 3,
      unit: "day",
    });
  });

  it("walk a weekday habit and stop at the archive date", () => {
    const entries = done("swim", "2026-12-02", "2026-12-04", "2026-12-07", "2026-12-09", "2026-12-11");
    expect(streaks(archived(swim, "2026-12-10"), lookupFrom(entries), datesOf(entries), [], "2026-12-22")).toEqual({
      current: null,
      best: 4,
      unit: "day",
    });
  });

  it("do not finish a week with splits logged after the archive", () => {
    const entries = [...fullGymWeek("2026-12-14"), ...fullGymWeek("2026-12-21")];
    expect(streaks(archived(gym, "2026-12-23"), lookupFrom(entries), datesOf(entries), gymSplits, "2026-12-31")).toEqual({
      current: null,
      best: 1,
      unit: "week",
    });
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/schedule.archive.test.ts`
Expected: FAIL, `isActiveOn is not a function`.

- [ ] **Step 3: Write the rule**

In `schedule.ts`, replace `isDue` and `isOffDay` with:

```ts
/**
 * Whether the habit exists on this day. `archived_on` is its first inactive
 * day. A copy saved on the phone before archives existed has no such field, so
 * this tests for a value, not for null.
 */
export function isActiveOn(habit: Habit, date: ISODate): boolean {
  return !habit.archived_on || date < habit.archived_on;
}

/** The archive date to store: a day that already has a log stays, so the log does not vanish. */
export function archiveDate(todayISO: ISODate, loggedToday: boolean): ISODate {
  return loggedToday ? addDays(todayISO, 1) : todayISO;
}

/** Whether the schedule names this day, archived or not. */
function isScheduled(habit: Habit, date: ISODate): boolean {
  if (habit.schedule === "daily") return true;
  if (habit.schedule === "weekdays") return habit.weekdays.includes(weekdayIndex(date));
  return false;
}

/**
 * Whether this day is scored for the habit. A weekly habit is never due on one
 * particular day — its week is what gets scored.
 */
export function isDue(habit: Habit, date: ISODate): boolean {
  return isActiveOn(habit, date) && isScheduled(habit, date);
}

/** A weekday habit on a day it isn't scheduled for. It can still be logged. */
export function isOffDay(habit: Habit, date: ISODate): boolean {
  return habit.schedule === "weekdays" && isActiveOn(habit, date) && !isScheduled(habit, date);
}
```

- [ ] **Step 4: Apply it to weeks**

In `weekProgress`, replace `const days = weekDays(weekStartISO);` with:

```ts
  // An entry can sit past the archive date, synced late from another phone. It scores nothing.
  const days = weekDays(weekStartISO).filter((date) => isActiveOn(habit, date));
```

In `gridWeeks`, replace the `if` condition:

```ts
      if (weekdayIndex(date) === 6 && monday <= todayISO && isActiveOn(habit, date)) {
```

- [ ] **Step 5: Apply it to the month and the streaks**

In `monthPercent`, change the return type to `number | null`, and add to its doc comment:

```ts
 * A week cut short by an archive follows the same rule. Null means an archived
 * habit has nothing to score this month, which is not the same as 0%.
```

Replace the weekly branch and the empty case:

```ts
    const weeks = [...new Set(monthDaysISO.map(weekStart))].filter(
      (week) => week <= todayISO && isActiveOn(habit, week),
    );
    fractions = weeks
      .map((week) => ({ week, progress: weekProgress(habit, week, lookup, subtasks) }))
      .filter(({ week, progress }) => {
        const sunday = addDays(week, 6);
        return progress.complete || (sunday < todayISO && isActiveOn(habit, sunday));
      })
      .map(({ progress }) => progress.fraction);
```

```ts
  if (fractions.length === 0) return habit.archived_on ? null : 0;
```

In `stepScheduled`, use `isScheduled`:

```ts
/** The nearest scheduled day before (-1) or after (1) `date`. Needs at least one weekday. */
function stepScheduled(habit: Habit, date: ISODate, direction: -1 | 1): ISODate {
  let cursor = addDays(date, direction);
  // The schedule alone: past an archive date no day is due, and this would never end.
  while (!isScheduled(habit, cursor)) cursor = addDays(cursor, direction);
  return cursor;
}
```

Rename the present `streaks` function to `runs`, drop its `export`, keep its body and doc comment, and add below it:

```ts
/** A habit's runs. An archived habit has ended, so it keeps its best run and has no current one. */
export function streaks(
  habit: Habit,
  lookup: EntryLookup,
  entryDates: ISODate[],
  subtasks: Subtask[],
  todayISO: ISODate,
): { current: number | null; best: number; unit: "day" | "week" } {
  const result = runs(habit, lookup, entryDates, subtasks, todayISO);
  return habit.archived_on ? { ...result, current: null } : result;
}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/lib/schedule`
Expected: PASS, the older schedule tests included.

`npx tsc --noEmit` may report `ConsistencyView.tsx` if it needs a number. Task 6 rewrites that part, so nothing else may fail.

- [ ] **Step 7: Commit**

```bash
git add src/lib
git commit -m "Score a habit only on the days before its archive"
```

---

### Task 3: Archive, restore and move

**Files:**
- Create: `src/lib/habitOrder.ts`, `src/lib/habitOrder.test.ts`
- Modify: `src/lib/hooks/useHabitData.ts`

**Interfaces:**
- Consumes: `archiveDate` (Task 2), `store.setHabitArchived` (Task 1)
- Produces: `moveHabitInList(habits: Habit[], id: string, direction: -1 | 1): Habit[] | null`; from `useHabitData`: `archiveHabit(id: string): Promise<boolean>`, `restoreHabit(id: string): Promise<boolean>`

- [ ] **Step 1: Write the failing test**

`src/lib/habitOrder.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { moveHabitInList } from "./habitOrder";
import { makeHabit } from "./testFixtures";

const a = makeHabit({ id: "a" });
const old = makeHabit({ id: "old", archived_on: "2026-12-22" });
const b = makeHabit({ id: "b" });
const ids = (list: { id: string }[] | null) => list?.map((habit) => habit.id) ?? null;

describe("moveHabitInList", () => {
  it("swaps two neighbours", () => {
    expect(ids(moveHabitInList([a, b], "a", 1))).toEqual(["b", "a"]);
  });

  it("skips an archived habit, which keeps its place", () => {
    expect(ids(moveHabitInList([a, old, b], "a", 1))).toEqual(["b", "old", "a"]);
    expect(ids(moveHabitInList([a, old, b], "b", -1))).toEqual(["b", "old", "a"]);
  });

  it("returns null with no active habit that way, or for an unknown id", () => {
    expect(moveHabitInList([old, a], "a", -1)).toBeNull();
    expect(moveHabitInList([a, old], "a", 1)).toBeNull();
    expect(moveHabitInList([a, b], "nope", 1)).toBeNull();
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/habitOrder.test.ts`
Expected: FAIL, cannot find `./habitOrder`.

- [ ] **Step 3: Write it**

`src/lib/habitOrder.ts`:

```ts
import type { Habit } from "@/lib/data/types";

/**
 * The list with one habit moved past its nearest active neighbour, or null when
 * there is none that way. Archived habits are not on screen, so a move skips
 * them, and they keep their places for a restore.
 */
export function moveHabitInList(habits: Habit[], id: string, direction: -1 | 1): Habit[] | null {
  const index = habits.findIndex((h) => h.id === id);
  if (index < 0) return null;
  let target = index + direction;
  while (habits[target]?.archived_on) target += direction;
  if (!habits[target]) return null;
  const next = [...habits];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
```

Run: `npx vitest run src/lib/habitOrder.test.ts`
Expected: PASS.

- [ ] **Step 4: Use it in the hook**

In `useHabitData.ts`, change the dates import and add two more:

```ts
import { today, type ISODate } from "@/lib/dates";
import { moveHabitInList } from "@/lib/habitOrder";
import { archiveDate } from "@/lib/schedule";
```

After `entriesRef.current = entries;`:

```ts
  // An Undo runs from a toast made renders ago, so it reads the habits here.
  const habitsRef = useRef(habits);
  habitsRef.current = habits;
```

In `moveHabit`, replace everything from `const index` to the `setHabits(reordered…)` line with:

```ts
      const reordered = moveHabitInList(habits, id, direction);
      if (!reordered) return;
      const previous = habits;
      setHabits(reordered.map((h, i) => ({ ...h, position: i })));
```

Before `deleteHabit`, add:

```ts
  const setArchived = useCallback(
    async (id: string, archivedOn: ISODate | null, fallback: string): Promise<boolean> => {
      const before = habitsRef.current.find((h) => h.id === id);
      if (!before) return false;
      const put = (value: ISODate | null) =>
        setHabits((current) => current.map((h) => (h.id === id ? { ...h, archived_on: value } : h)));
      put(archivedOn);
      try {
        await store.setHabitArchived(id, archivedOn);
        return true;
      } catch (error) {
        // Only this field goes back: an older copy of the list could undo a later change.
        put(before.archived_on ?? null);
        onError(errorMessage(error, fallback));
        return false;
      }
    },
    [onError],
  );

  /** Hides the habit from today on, or from tomorrow when today already has a log. */
  const archiveHabit = useCallback(
    (id: string) => {
      const day = today();
      const logged = Boolean(entriesRef.current[key(id, day)]);
      return setArchived(id, archiveDate(day, logged), "Could not archive the habit.");
    },
    [setArchived],
  );

  const restoreHabit = useCallback(
    (id: string) => setArchived(id, null, "Could not restore the habit."),
    [setArchived],
  );
```

Add `archiveHabit,` and `restoreHabit,` to the returned object, before `deleteHabit,`.

- [ ] **Step 5: Run and commit**

Run: `npm test && npx tsc --noEmit`
Expected: tests PASS. Only `ConsistencyView.tsx` may have a type error, until Task 6.

```bash
git add src/lib
git commit -m "Archive and restore a habit, and move past archived ones"
```

---

### Task 4: Controls in Manage habits

**Files:**
- Modify: `src/components/ui/icons.tsx`, `src/components/habits/HabitManager.tsx`, `src/components/HabitTracker.tsx`

**Interfaces:**
- Consumes: `archiveHabit`, `restoreHabit` (Task 3)
- Produces: `HabitManager` props `onArchive: (id: string) => void`, `onRestore: (id: string) => void`; `ArchiveIcon`

- [ ] **Step 1: Add the icon**

`icons.tsx`, after `TrashIcon`:

```tsx
export function ArchiveIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M3.25 4h13.5v3.25H3.25zM4.5 7.25V15a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V7.25M8 10.25h4" {...stroke} />
    </svg>
  );
}
```

- [ ] **Step 2: Split the list in `HabitManager.tsx`**

Imports: add `ArchiveIcon` and `ChevronRightIcon` to the icons import, and:

```ts
import { addDays, formatShortDate, type ISODate } from "@/lib/dates";
import { HabitBadge } from "./HabitBadge";
```

Above the component:

```ts
/** "Last day Dec 21, 2026": the day before the first inactive one. */
function lastDayLabel(archivedOn: ISODate): string {
  const last = addDays(archivedOn, -1);
  return `Last day ${formatShortDate(last)}, ${last.slice(0, 4)}`;
}
```

Props: add `onArchive` and `onRestore` beside `onDelete`, in the destructuring and in the type:

```ts
  onArchive: (id: string) => void;
  onRestore: (id: string) => void;
```

After the `confirmingId` state:

```ts
  const [showArchived, setShowArchived] = useState(false);
```

After `if (!open) return null;`:

```ts
  const active = habits.filter((h) => !h.archived_on);
  const archived = habits.filter((h) => h.archived_on);
```

In the list, change `{habits.map((habit, index) => {` to `{active.map((habit, index) => {`, and `index === habits.length - 1` to `index === active.length - 1`. Replace the trash `IconButton` with:

```tsx
                        <IconButton
                          label={`Archive ${habit.name}`}
                          onClick={() => {
                            if (expanded) setExpandedId(null);
                            onArchive(habit.id);
                          }}
                        >
                          <ArchiveIcon className="h-[16px] w-[16px]" />
                        </IconButton>
```

- [ ] **Step 3: Add the Archived section**

Replace the `{habits.length === 0 && (…)}` block with:

```tsx
            {active.length === 0 && (
              <p className="mt-5 text-[14.5px] text-muted">
                {archived.length === 0
                  ? "No habits yet. Add your first one above."
                  : "No active habits. Add one above, or restore one below."}
              </p>
            )}

            {archived.length > 0 && (
              <section className="mt-6">
                <button
                  type="button"
                  aria-expanded={showArchived}
                  onClick={() => setShowArchived((value) => !value)}
                  className="flex items-center gap-1 text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted transition-colors duration-150 hover:text-ink max-md:min-h-11"
                >
                  Archived ({archived.length})
                  <ChevronRightIcon
                    className={`h-[14px] w-[14px] transition-transform duration-150 ${showArchived ? "rotate-90" : ""}`}
                  />
                </button>
                {showArchived && (
                  <ul className="mt-2 divide-y divide-line border-y border-line">
                    {archived.map((habit) => (
                      <li key={habit.id} className="flex items-center gap-2.5 py-2.5">
                        <HabitBadge imagePath={habit.image_path} color={habit.color} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] text-ink">{habit.name}</span>
                          <span className="block text-[13px] text-muted">{lastDayLabel(habit.archived_on!)}</span>
                        </span>
                        <Button
                          size={isPhone ? "lg" : "sm"}
                          aria-label={`Restore ${habit.name}`}
                          onClick={() => {
                            // A delete still waiting for its answer must not outlive the restore.
                            if (confirmingId === habit.id) setConfirmingId(null);
                            onRestore(habit.id);
                          }}
                        >
                          Restore
                        </Button>
                        <IconButton
                          label={`Delete ${habit.name}`}
                          danger
                          onClick={() => setConfirmingId(habit.id)}
                        >
                          <TrashIcon className="h-[16px] w-[16px]" />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
```

The confirmation block below it stays as it is.

- [ ] **Step 4: Wire `HabitTracker.tsx`**

After `handleQuick`:

```tsx
  const { archiveHabit, restoreHabit } = data;
  const handleArchive = useCallback(
    async (id: string) => {
      const name = data.habits.find((h) => h.id === id)?.name;
      if (!name || !(await archiveHabit(id))) return;
      notify(`Archived ${name}`, "info", { label: "Undo", onClick: () => void restoreHabit(id) });
    },
    [archiveHabit, data.habits, notify, restoreHabit],
  );
```

On `<HabitManager>`, before `onDelete`:

```tsx
        onArchive={(id) => void handleArchive(id)}
        onRestore={(id) => void restoreHabit(id)}
```

- [ ] **Step 5: Check and commit**

Run: `npx tsc --noEmit; npm run lint`
Expected: no new problem outside `ConsistencyView.tsx`.

```bash
git add src/components
git commit -m "Archive from Manage habits, with Undo, Restore and Delete"
```

---

### Task 5: Today and Weekly

**Files:**
- Modify: `src/components/today/TodayView.tsx`, `src/components/weekly/WeeklyView.tsx`

**Interfaces:**
- Consumes: `isActiveOn` (Task 2)

- [ ] **Step 1: Today**

Import `isActiveOn` from `@/lib/schedule`. In the `due, weekly, off` memo, make this the first line of the loop:

```ts
      if (!isActiveOn(habit, dateISO)) continue;
```

In `WeekCard`, replace `lookup`, so that a split logged past the archive shows no chip mark:

```ts
  const lookup = (date: ISODate) => (isActiveOn(habit, date) ? entries?.[date] : undefined);
```

- [ ] **Step 2: Weekly**

Import `isActiveOn`. After `const isPhone = useIsPhone();`:

```ts
  // Activity only ever ends, so a habit gone by Monday has no day in this week.
  const rows = habits.filter((habit) => isActiveOn(habit, weekStartISO));
```

In `highlights`, add before `const entry = …`:

```ts
        if (!isActiveOn(habit, date)) continue;
```

Change `{habits.map((habit) => {` in the table to `{rows.map((habit) => {`. After `const week = …;` add:

```ts
            // The archive cut this week short before it was finished: no result.
            const cutShort = week !== null && !week.complete && !isActiveOn(habit, days[6]);
```

Make this the first statement inside the row's `days.map((date) => {`:

```tsx
                  if (!isActiveOn(habit, date)) {
                    return (
                      <div
                        key={date}
                        aria-label={`${habit.name}, ${formatLongDate(date)}. Archived.`}
                        role="img"
                        className="h-12 border-b border-r border-line bg-page"
                      />
                    );
                  }
```

In the last column, change `title={ week ?` to `title={ cutShort ? "Archived this week" : week ?`, change `{week && (` to `{week && !cutShort && (`, and add directly before that line:

```tsx
                  {cutShort && <span className="text-[13px] text-muted">–</span>}
```

After the closing `})}` of `rows.map`, inside the grid:

```tsx
          {rows.length === 0 && (
            <p className="col-span-full px-4 py-6 text-center text-[14.5px] text-muted">
              No active habits this week.
            </p>
          )}
```

- [ ] **Step 3: Check and commit**

Run: `npm test && npx tsc --noEmit; npm run lint`
Expected: PASS, apart from the known `ConsistencyView.tsx` type error.

```bash
git add src/components
git commit -m "Hide an archived habit in Today and Weekly from its archive date"
```

---

### Task 6: Consistency and Journal

**Files:**
- Modify: `src/components/consistency/ConsistencyView.tsx`, `src/components/journal/JournalView.tsx`

**Interfaces:**
- Consumes: `isActiveOn`, `monthPercent: number | null`, `streaks().current: number | null` (Task 2)

- [ ] **Step 1: Consistency rows**

Import `isActiveOn` from `@/lib/schedule` and `addDays` from `@/lib/dates`. Before `anySubtasks`:

```ts
  // Activity only ever ends, so a habit gone by the 1st has no day in this month.
  const rows = habits.filter((habit) => isActiveOn(habit, monthDaysISO[0]));
```

Use `rows` in place of `habits` in `anySubtasks`, `anyWeekly` and the list's `.map`. After the `percent` line:

```ts
          const percentText = percent === null ? "–" : `${percent}%`;
```

Replace the streak paragraph:

```tsx
                <p className="tabular text-[14px] text-muted">
                  <span className="font-semibold text-ink">{percentText}</span>
                  <span className="px-2 text-line-strong">·</span>
                  {streak.current === null ? (
                    "Archived"
                  ) : (
                    <>
                      {streak.current} {streak.unit} streak
                    </>
                  )}
                  <span className="px-2 text-line-strong">·</span>
                  best {streak.best}
                </p>
```

Replace the strip's `aria-label`:

```tsx
                aria-label={`${habit.name}: ${
                  percent === null ? "nothing to score" : `${percent}% complete`
                } in ${formatMonth(year, month)}`}
```

- [ ] **Step 2: Consistency strip**

In the weekly branch, after `const week = …;`:

```tsx
                      // Past the archive, or cut short by it: empty space, not a miss.
                      if (!isActiveOn(habit, addDays(start, 6)) && !week.complete) {
                        return (
                          <span
                            key={start}
                            title={`Week of ${formatShortDate(start)} — archived`}
                            className="h-6"
                            style={{ flex: days }}
                          />
                        );
                      }
```

In the daily branch, as the first statement of the `.map`:

```tsx
                      if (!isActiveOn(habit, date)) {
                        return (
                          <span key={date} title={`${dayOfMonth(date)} — archived`} className="h-6 flex-1" />
                        );
                      }
```

After the closing `</ul>`:

```tsx
      {rows.length === 0 && (
        <p className="py-8 text-center text-[14.5px] text-muted">No active habits this month.</p>
      )}
```

- [ ] **Step 3: Journal filter**

In `JournalView.tsx`, replace the `habits.map` inside the `<select>`:

```tsx
            {[...habits.filter((h) => !h.archived_on), ...habits.filter((h) => h.archived_on)].map((habit) => (
              <option key={habit.id} value={habit.id}>
                {habit.archived_on ? `${habit.name} (archived)` : habit.name}
              </option>
            ))}
```

The entries themselves need no change: `habits` still holds archived ones.

- [ ] **Step 4: Check and commit**

Run: `npm test && npx tsc --noEmit && npm run lint`
Expected: PASS with no type error left anywhere.

```bash
git add src/components
git commit -m "Show an archived habit's past in Consistency and the Journal"
```

---

### Task 7: The grids

**Files:**
- Modify: `src/lib/hooks/useDayScroller.ts`, `src/components/calendar/HabitCell.tsx`, `src/components/calendar/CalendarGrid.tsx`, `src/components/calendar/PhoneGrid.tsx`

**Interfaces:**
- Consumes: `isActiveOn` (Task 2)
- Produces: `useDayScroller({ …, onRest?: (date: ISODate) => void })`; `BlankCell({ habit, date, isToday })`

- [ ] **Step 1: Report a rest from the scroller**

In `useDayScroller.ts`, add `onRest,` to the destructuring and to the type:

```ts
  /** The leftmost day each time a snapping strip comes to rest. Never called without `snaps`. */
  onRest?: (date: ISODate) => void;
```

Replace the two `reportRef` lines:

```ts
  const reportRef = useRef({ onVisibleDateChange, onNeedMore, onRest });
  reportRef.current = { onVisibleDateChange, onNeedMore, onRest };
```

Replace `askAtRest`, and rename its three uses to `atRest`:

```ts
    const atRest = () => {
      if (fingerDown) return;
      const days = daysRef.current;
      const date = days[visibleDayIndex(el.scrollLeft, columnWidth(), days.length)];
      if (date) reportRef.current.onRest?.(date);
      if (nearEdge(el, REST_EDGE_PX) === "start") reportRef.current.onNeedMore("start");
    };
```

- [ ] **Step 2: Add the blank cell**

At the end of `HabitCell.tsx`:

```tsx
/** A day from the archive date on. Not a button: nothing can be logged there. */
export function BlankCell({ habit, date, isToday }: { habit: Habit; date: ISODate; isToday: boolean }) {
  return (
    <div
      role="gridcell"
      aria-label={`${habit.name}, ${formatLongDate(date)}. Archived.`}
      className={`border-b border-r border-line ${
        // Today's band runs unbroken from the header into the chart.
        isToday
          ? "bg-accent-tint shadow-[inset_1px_0_0_var(--color-accent),inset_-1px_0_0_var(--color-accent)]"
          : "bg-page"
      }`}
    />
  );
}
```

- [ ] **Step 3: The desktop grid**

In `CalendarGrid.tsx`, import `isActiveOn` from `@/lib/schedule` and `BlankCell` from `./HabitCell`. Replace the `scroller` lines:

```tsx
  // A row shows while the leftmost day on screen is active. Activity only ever
  // ends, so if that day is not active, no day to its right is.
  const [leftDay, setLeftDay] = useState<ISODate>(todayISO);
  const rows = useMemo(() => habits.filter((habit) => isActiveOn(habit, leftDay)), [habits, leftDay]);
  const scroller = useDayScroller({
    apiRef,
    days,
    fallbackWidth: minDayCol,
    onVisibleDateChange: (date) => {
      setLeftDay(date);
      onVisibleDateChange(date);
    },
    onNeedMore,
  });
```

In `weekInfo`, replace the `for` loop:

```ts
    for (const habit of habits) {
      subtitles[habit.id] = habit.archived_on
        ? "Archived"
        : habitSubtitle(habit, weeks.thisWeek[habit.id] ?? null);
    }
```

Change `popoverHabit` to search `rows`, so the popover goes with its row. Replace `gridTemplateRows`:

```tsx
          // repeat(0, …) is not valid CSS and would drop the whole line.
          gridTemplateRows: `auto auto ${rows.length > 0 ? `repeat(${rows.length}, auto) ` : ""}1fr auto`,
```

Change the row loop to `{rows.map((habit) => (`, and the cell loop to:

```tsx
            {days.map((date) =>
              isActiveOn(habit, date) ? (
                <HabitCell
                  key={date}
                  habit={habit}
                  subtasks={subtasksByHabit[habit.id] ?? []}
                  date={date}
                  entry={entryMap[habit.id]?.[date]}
                  mode={mode}
                  isToday={date === todayISO}
                  isFuture={date > todayISO}
                  isWeekend={isWeekend(date)}
                  offDay={isOffDay(habit, date)}
                  weekResult={weekInfo.pills[habit.id]?.[date] ?? null}
                  onOpen={onOpenCell}
                  onActivate={onActivate}
                />
              ) : (
                <BlankCell key={date} habit={habit} date={date} isToday={date === todayISO} />
              ),
            )}
```

- [ ] **Step 4: The phone grid**

In `PhoneGrid.tsx`, import `isActiveOn`, `BlankCell`, and `weekStart` from `@/lib/dates`. Replace the `scroller` lines:

```tsx
  // As on the desktop, a row shows while the leftmost day is active. Here rows
  // change only at rest: a change of layout in the middle of a snap could
  // disturb it. The strip opens on this week's Monday.
  const [restDay, setRestDay] = useState<ISODate>(() => weekStart(todayISO));
  const rows = useMemo(() => habits.filter((habit) => isActiveOn(habit, restDay)), [habits, restDay]);
  const scroller = useDayScroller({
    apiRef,
    days,
    fallbackWidth: FALLBACK_COL,
    snaps: true,
    onVisibleDateChange,
    onNeedMore,
    onRest: setRestDay,
  });
```

In `weekInfo`, replace the assignment:

```ts
      subtitles[habit.id] = habit.archived_on
        ? "Archived"
        : week
          ? `${formatAmount(week.done)}/${formatAmount(week.total)}`
          : habitSubtitle(habit, null);
```

Change `quickHabit` to search `rows`, the row loop to `{rows.map((habit) => (`, and the cell loop to:

```tsx
              {days.map((date) =>
                isActiveOn(habit, date) ? (
                  <HabitCell
                    key={date}
                    habit={habit}
                    subtasks={subtasksByHabit[habit.id] ?? []}
                    date={date}
                    entry={entryMap[habit.id]?.[date]}
                    mode="compact"
                    isToday={date === todayISO}
                    isFuture={date > todayISO}
                    isWeekend={isWeekend(date)}
                    offDay={isOffDay(habit, date)}
                    weekResult={weekInfo.pills[habit.id]?.[date] ?? null}
                    onOpen={onOpenCell}
                    onActivate={onActivate}
                    showCorner={false}
                  />
                ) : (
                  <BlankCell key={date} habit={habit} date={date} isToday={date === todayISO} />
                ),
              )}
```

- [ ] **Step 5: Check and commit**

Run: `npm test && npx tsc --noEmit && npm run lint`
Expected: PASS.

```bash
git add src
git commit -m "Drop an archived habit's row from the Grid once its days are off screen"
```

---

### Task 8: Browser checks and README

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Start the app in demo mode**

```bash
NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100
```

Drive it with `playwright-core@1.57.0`, installed in a scratch folder outside the repo, and `/usr/bin/google-chrome`. Sign up a throwaway account and use **Load demo data**. The page must say `Demo mode`. If it does not, stop.

- [ ] **Step 2: Walk these checks at 1280×800, then at 390×844 with touch**

| # | Do | Expect |
|---|---|---|
| 1 | Archive a daily habit with no log today | It leaves Today at once. The toast `Archived <Habit>` is above the sheet and its Undo can be pressed |
| 2 | Press Undo | The habit is back in Today and in the list, in its old place |
| 3 | Tick another habit today, then archive it | It stays in Today with its tick. One step forward, it is gone |
| 4 | In Today, step back one day | Both habits show, and a tick saves |
| 5 | Grid, with a date before the archive at the left edge | The row reads `Archived`. Cells from the archive date on are blank, and a tap or a long-press does nothing |
| 6 | Scroll until the left edge is past the archive date, then back | The row goes and comes back. The date at the left edge does not jump. On the phone, read `scrollLeft` before and after the row changes: it is equal |
| 7 | Weekly, for the archive week | Blank days, and `–` for an unfinished weekly habit |
| 8 | Consistency, for this month and the next | Empty strip after the archive, `Archived`, `best N`. No row next month |
| 9 | Journal filter | `<Habit> (archived)` is last, and its entries show |
| 10 | Manage habits | `Archived (n)` opens. The last day is right. Restore works. Delete asks first |
| 11 | Archive every habit | No first-run screen, Today says nothing is due, and the Grid's chart is still at the bottom |
| 12 | Go offline and open Manage habits | The controls are greyed out |

Fix what fails, with a unit test first where the fault is in `src/lib`. Stop the dev server by its process id.

- [ ] **Step 3: Build**

Run: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run build`
Expected: the build succeeds.

- [ ] **Step 4: README**

Add before `## Quick ticks`:

```markdown
## Archive

Manage habits → the box icon archives a habit. `habits.archived_on` holds its
first inactive day: today, or tomorrow when today already has a log, so that log
does not vanish. One rule, `isActiveOn()` in `src/lib/schedule.ts`, decides every
view.

- Days before the archive keep the habit, its marks and its scores. Later days do
  not show it, and it leaves their day total.
- A Grid row shows while the leftmost day on screen is active. Its later cells are
  blank.
- A week cut short by the archive counts only if it was complete.
- An archived habit keeps its best streak and has no current one.
- The Journal and Lifts keep its history.
- **Restore** clears the date, so the days in between count as missed.
- **Delete** is in the Archived section only. It removes the entries for good.
```

In "Setup needs a connection", change `reordering or deleting habits` to `reordering, archiving or deleting habits`.

- [ ] **Step 5: Commit**

```bash
git add README.md
git commit -m "Document archiving a habit"
```

---

### Task 9: Release — each step needs the user's yes

- [ ] **Step 1: Ask, then push the branch and open the PR.** End its description with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- [ ] **Step 2: Ask, then apply `0007_archive_habits.sql` to production, before the merge.** The direct database host needs IPv6. If this machine has none, the user pastes the file into the Supabase SQL editor.
- [ ] **Step 3: Check the column with a read:** `select column_name, data_type from information_schema.columns where table_name = 'habits' and column_name = 'archived_on';` Expected: one row, `date`.
- [ ] **Step 4: Ask, then merge.** The merge starts the Vercel production deploy. First remove the untracked copies of the spec and this plan from the main checkout, because the merge brings the committed ones.
- [ ] **Step 5: On the live app,** the user archives one habit and confirms that it leaves Today.

The user's own habits (archive the old ones, set up Gym, LeetCode, Guitar) are a separate step after the release.
