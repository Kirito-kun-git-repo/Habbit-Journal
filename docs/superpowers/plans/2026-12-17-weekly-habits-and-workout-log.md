# Weekly Habits, Amounts, Quick Ticks and Workout Log Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a habit be daily, weekly-target or fixed-weekday; record typed amounts with weekly totals; tick habits from a Today view or with one tap in the grid; and log every gym set with last-time hints, PRs and a Lifts progress view.

**Architecture:** Five new settings on `habits` (`schedule`, `weekdays`, `tracking`, `target`, `unit`) and two new fields on `habit_entries` (`amount`, `workout` JSON), plus an `exercises` table, all in migration 0006. Pure scoring logic lives in `src/lib/schedule.ts`, `src/lib/quick.ts` and `src/lib/workout.ts`, unit-tested with Vitest. Components read from the existing in-memory `entryMap`/`entryList` in `useHabitData`; every write stays one optimistic entry upsert.

**Tech Stack:** Next 15, React 19, TypeScript (strict), Tailwind v4, zustand 5, Supabase (supabase-js 2), Vitest 3.2.4.

**Spec:** `docs/superpowers/specs/2026-12-17-weekly-habits-and-workout-log-design.md`

## Global Constraints

- Stack: Next 15 (app router, client components), React 19, TypeScript strict, Tailwind v4 (tokens: `text-ink`, `text-ink-soft`, `text-muted`, `bg-surface`, `bg-sunken`, `bg-page`, `border-line`, `border-line-strong`, `bg-accent`, `text-accent-strong`, `bg-accent-tint`, `text-danger`), zustand 5, supabase-js 2. Path alias `@/` = `src/`.
- Dates travel as ISO `YYYY-MM-DD` strings. Never `new Date("YYYY-MM-DD")`. Use helpers in `src/lib/dates.ts` (`addDays`, `weekStart`, `weekDays`, `fromISODate`, `today`, `formatShortDate`, `formatLongDate`, `WEEKDAY_LABELS`).
- A week is Monday–Sunday (`weekStart()`). Weekday numbers: 0 = Mon … 6 = Sun.
- Weight unit is kg only. `reps` is an integer 1–999. `weight` is 0–1000 or `null` (bodyweight).
- One new dependency only: `vitest@3.2.4` (dev). No chart or UI libraries.
- Habit colours go through `habitColor()`. Lighter tones use `color-mix(in srgb, <hex> N%, var(--color-surface))`, like the existing code.
- Match the surrounding code: comment density and tone, naming, Tailwind arbitrary sizes (`text-[14px]`), `"use client"` on components, optimistic writes that revert with `onError`.
- Commits: one per task, imperative message in the style of `git log` (e.g. "Add weekly schedules to habits"), and the last line `Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>`.
- Checks: `npm test` (vitest run), `npx tsc --noEmit`, `npm run lint`, `npm run build`.
- Browser checks run in DEMO MODE ONLY: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100` (empty variables override `.env`, so the app uses the localStorage store). Never run UI checks against the real Supabase project.
- The user runs `supabase/migrations/0006_schedules_amounts_workouts.sql` in the Supabase SQL editor before deploying. The plan never runs it.

## Cross-task interfaces

The names, types and signatures every task shares are listed once, in the
appendix at the end of this plan ("Appendix: contracts"). A task's
**Interfaces** block quotes the parts it uses.

---

## Phase 1: Schedules + amount

This phase teaches every habit a schedule (daily, weekly, or fixed weekdays) and
a tracking type (tick, amount, workout), and makes every score in the app follow
them. At the end of the phase the migration file exists (the user runs it), the
stores read and write the five new habit settings plus `amount` and `workout` on
entries, `src/lib/schedule.ts` holds all day/week scoring with Vitest tests, and
Manage habits can set a schedule, tracking type, target and unit. The grid hatches
off days, prints amounts and split initials, puts a week pill on each started
Sunday and shows "2/4 this week" under weekly habits. The day-total chart divides
each day only over the habits due that day. Consistency, Weekly and Journal score
by schedule, and the entry dialog logs an amount for amount habits. Workout
habits behave like tick habits for now; their exercise log arrives in Phase 3.

> **Calendar note:** 17 December 2026 is a **Thursday**. The week of
> **Mon 14 Dec 2026** runs Mon 14, Tue 15, Wed 16, Thu 17, Fri 18, Sat 19,
> Sun 20. The week across the year boundary is **Mon 28 Dec 2026 – Sun 3 Jan
> 2027**. The spec's dry runs use these same dates.

---

### Task 1: Vitest, migration 0006, data types and normalizers

**Files:**
- Modify: `package.json:5-10` (add `test` script; `npm install` adds the devDependency)
- Modify: `package-lock.json` (written by `npm install`)
- Create: `vitest.config.ts`
- Create: `supabase/migrations/0006_schedules_amounts_workouts.sql`
- Modify: `src/lib/data/types.ts` (whole file)
- Modify: `src/lib/data/normalize.ts` (whole file)
- Test: `src/lib/data/normalize.test.ts`
- Modify: `src/lib/data/localStore.ts:10-18, 129-154`
- Modify: `src/lib/data/supabaseStore.ts:3, 51-72`
- Modify: `src/components/entries/EntryDialog.tsx:169-177`
- Modify: `src/lib/seed.ts:125-133`

**Interfaces:**
- Consumes: nothing new.
- Produces (in `src/lib/data/types.ts`):
  - `type Schedule = "daily" | "weekly" | "weekdays"`, `type Tracking = "check" | "amount" | "workout"`
  - `Habit` gains `schedule: Schedule; weekdays: number[]; tracking: Tracking; target: number | null; unit: string | null`
  - `type HabitSettings = Pick<Habit, "schedule" | "weekdays" | "tracking" | "target" | "unit">`
  - `const DEFAULT_SETTINGS: HabitSettings` = `{ schedule: "daily", weekdays: [], tracking: "check", target: null, unit: null }`
  - `type Exercise = { id: string; user_id: string; name: string; created_at: string; updated_at: string }`
  - `type WorkoutSet = { weight: number | null; reps: number }`
  - `type WorkoutBlock = { subtask_id: string | null; exercise_id: string; sets: WorkoutSet[] }`
  - `HabitEntry` and `EntryDraft` gain `amount: number | null; workout: WorkoutBlock[]`
- Produces (in `src/lib/data/normalize.ts`, re-exported by `@/lib/data`):
  - `const MAX_REPS = 999`, `const MAX_WEIGHT = 1000`
  - `normalizeHabit(row: Omit<Habit, keyof HabitSettings> & Partial<HabitSettings>): Habit`
  - `normalizeSet(raw: unknown): WorkoutSet | null` — accepts numbers or numeric strings. `weight` of `null`, `undefined` or `""` means bodyweight (`null`).
  - `normalizeWorkout(raw: unknown): WorkoutBlock[]`
  - `normalizeEntry(row)` now also fills `amount` and `workout`.
  - `exerciseKey(name: string): string` — `name.trim().toLowerCase()`
- Produces (scripts): `npm test` runs `vitest run`.

- [ ] **Step 1: Install Vitest and add the test script**

Run: `npm install --save-dev --save-exact vitest@3.2.4`
Expected: `added … packages`, and `package.json` devDependencies now hold `"vitest": "3.2.4"`.

Then edit `package.json`. Replace:

```json
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint"
  },
```

With:

```json
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "test": "vitest run"
  },
```

- [ ] **Step 2: Create the Vitest config**

Create `vitest.config.ts`:

```ts
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests cover the pure logic in src/lib. The "@" alias mirrors the one in
// tsconfig.json, so tests import modules exactly the way the app does.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
```

- [ ] **Step 3: Write the failing normalizer tests**

Create `src/lib/data/normalize.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  exerciseKey,
  normalizeEntry,
  normalizeHabit,
  normalizeSet,
  normalizeWorkout,
} from "./normalize";

const STAMP = "2026-12-01T00:00:00.000Z";

/** A habit row as stored before migration 0006: none of the five settings. */
const oldHabit = {
  id: "read",
  user_id: "user",
  name: "Read",
  position: 0,
  is_active: true,
  color: "#3B82F6",
  image_path: null,
  created_at: STAMP,
  updated_at: STAMP,
};

/** An entry row from before amounts and workouts, still on the single photo_path. */
const oldEntry = {
  id: "entry",
  habit_id: "read",
  user_id: "user",
  date: "2026-12-14",
  completed: true,
  completed_subtasks: [],
  note: null,
  subtask_photos: {},
  photo_path: "user/read/2026-12-14-a.jpg",
  created_at: STAMP,
  updated_at: STAMP,
};

type HabitRow = Parameters<typeof normalizeHabit>[0];
type EntryRow = Parameters<typeof normalizeEntry>[0];

describe("normalizeHabit", () => {
  it("makes a habit stored before schedules a daily tick habit", () => {
    expect(normalizeHabit(oldHabit)).toEqual({
      ...oldHabit,
      schedule: "daily",
      weekdays: [],
      tracking: "check",
      target: null,
      unit: null,
    });
  });

  it("keeps valid settings as they are (DSA: 15 questions a week)", () => {
    const dsa = {
      ...oldHabit,
      name: "DSA",
      schedule: "weekly" as const,
      weekdays: [],
      tracking: "amount" as const,
      target: 15,
      unit: "questions",
    };
    expect(normalizeHabit(dsa)).toEqual(dsa);
  });

  it("cleans junk: unknown schedule and tracking, messy days, string target, padded unit", () => {
    const row = {
      ...oldHabit,
      schedule: "monthly",
      tracking: "timer",
      weekdays: [4, 0, 4, 9, -1, 2.5, "2", null],
      target: "15",
      unit: "  questions  ",
    } as unknown as HabitRow;
    expect(normalizeHabit(row)).toMatchObject({
      schedule: "daily",
      tracking: "check",
      weekdays: [0, 2, 4],
      target: 15,
      unit: "questions",
    });
  });

  it("drops a target of zero or below and a blank unit", () => {
    expect(normalizeHabit({ ...oldHabit, target: 0 }).target).toBeNull();
    expect(normalizeHabit({ ...oldHabit, target: -3 }).target).toBeNull();
    expect(normalizeHabit({ ...oldHabit, unit: "   " }).unit).toBeNull();
  });
});

describe("normalizeEntry", () => {
  it("gives an old entry no amount, no workout, and its photo in the gallery", () => {
    const entry = normalizeEntry(oldEntry as unknown as EntryRow);
    expect(entry.amount).toBeNull();
    expect(entry.workout).toEqual([]);
    expect(entry.photo_paths).toEqual(["user/read/2026-12-14-a.jpg"]);
    expect("photo_path" in entry).toBe(false);
  });

  it("reads a numeric amount, and drops a negative or non-numeric one", () => {
    const row = (amount: unknown) =>
      ({ ...oldEntry, photo_paths: [], amount }) as unknown as EntryRow;
    expect(normalizeEntry(row(4)).amount).toBe(4);
    expect(normalizeEntry(row("12.5")).amount).toBe(12.5);
    expect(normalizeEntry(row(0)).amount).toBe(0);
    expect(normalizeEntry(row(-1)).amount).toBeNull();
    expect(normalizeEntry(row("abc")).amount).toBeNull();
  });

  it("cleans the workout it carries", () => {
    const row = {
      ...oldEntry,
      photo_paths: [],
      workout: [{ subtask_id: "gym-chest", exercise_id: "bench", sets: [{ weight: 60, reps: 10 }, { weight: 60, reps: 0 }] }],
    } as unknown as EntryRow;
    expect(normalizeEntry(row).workout).toEqual([
      { subtask_id: "gym-chest", exercise_id: "bench", sets: [{ weight: 60, reps: 10 }] },
    ]);
  });
});

describe("normalizeSet", () => {
  it("keeps a valid weighted set and a bodyweight set", () => {
    expect(normalizeSet({ weight: 60, reps: 10 })).toEqual({ weight: 60, reps: 10 });
    expect(normalizeSet({ weight: null, reps: 12 })).toEqual({ weight: null, reps: 12 });
    expect(normalizeSet({ reps: 12 })).toEqual({ weight: null, reps: 12 });
  });

  it("reads the strings a form hands over", () => {
    expect(normalizeSet({ weight: "62.5", reps: "8" })).toEqual({ weight: 62.5, reps: 8 });
    expect(normalizeSet({ weight: "", reps: "12" })).toEqual({ weight: null, reps: 12 });
  });

  it("accepts the edges of the limits", () => {
    expect(normalizeSet({ weight: 0, reps: 1 })).toEqual({ weight: 0, reps: 1 });
    expect(normalizeSet({ weight: 1000, reps: 999 })).toEqual({ weight: 1000, reps: 999 });
  });

  it("rejects reps outside 1–999 or not whole, and weight outside 0–1000", () => {
    expect(normalizeSet({ weight: 60, reps: 0 })).toBeNull();
    expect(normalizeSet({ weight: 60, reps: 2.5 })).toBeNull();
    expect(normalizeSet({ weight: 60, reps: 1000 })).toBeNull();
    expect(normalizeSet({ weight: 1001, reps: 5 })).toBeNull();
    expect(normalizeSet({ weight: -5, reps: 5 })).toBeNull();
    expect(normalizeSet({ weight: "heavy", reps: 5 })).toBeNull();
    expect(normalizeSet(null)).toBeNull();
    expect(normalizeSet("60x10")).toBeNull();
  });
});

describe("normalizeWorkout", () => {
  it("drops bad sets, then blocks left with no sets or no exercise", () => {
    const raw = [
      { subtask_id: "gym-chest", exercise_id: "bench", sets: [{ weight: 60, reps: 10 }, { weight: 2000, reps: 5 }] },
      { subtask_id: "gym-chest", exercise_id: "fly", sets: [{ weight: 10, reps: 0 }] },
      { subtask_id: "gym-back", sets: [{ weight: 50, reps: 8 }] },
      { exercise_id: "pullup", sets: [{ weight: null, reps: 8 }] },
      "not a block",
    ];
    expect(normalizeWorkout(raw)).toEqual([
      { subtask_id: "gym-chest", exercise_id: "bench", sets: [{ weight: 60, reps: 10 }] },
      { subtask_id: null, exercise_id: "pullup", sets: [{ weight: null, reps: 8 }] },
    ]);
  });

  it("reads anything that isn't an array as no workout", () => {
    expect(normalizeWorkout(undefined)).toEqual([]);
    expect(normalizeWorkout({})).toEqual([]);
  });
});

describe("exerciseKey", () => {
  it("ignores case and outer spaces", () => {
    expect(exerciseKey("  Bench Press ")).toBe(exerciseKey("bench press"));
    expect(exerciseKey("  Bench Press ")).toBe("bench press");
  });
});
```

- [ ] **Step 4: Run the tests to verify they fail**

Run: `npx vitest run src/lib/data/normalize.test.ts`
Expected: FAIL. The `normalizeHabit`, `normalizeSet`, `normalizeWorkout` and `exerciseKey` cases fail with `TypeError: … is not a function`, and the `normalizeEntry` cases fail on `amount` / `workout` being `undefined`.

- [ ] **Step 5: Replace `src/lib/data/types.ts`**

Replace the whole file with:

```ts
import type { ISODate } from "@/lib/dates";

export type Schedule = "daily" | "weekly" | "weekdays";
export type Tracking = "check" | "amount" | "workout";

export type Habit = {
  id: string;
  user_id: string;
  name: string;
  position: number;
  is_active: boolean;
  color: string;
  /** Identifying picture for the habit itself, not a per-day photo. */
  image_path: string | null;
  /** When the habit is due. */
  schedule: Schedule;
  /** Due days for `weekdays`: 0 = Monday … 6 = Sunday. */
  weekdays: number[];
  tracking: Tracking;
  /** Per day for daily/weekday amounts; per week for weekly habits. */
  target: number | null;
  /** Label for amounts, e.g. "questions". */
  unit: string | null;
  created_at: string;
  updated_at: string;
};

export type HabitSettings = Pick<Habit, "schedule" | "weekdays" | "tracking" | "target" | "unit">;

/** How every habit behaved before schedules existed: due daily, one tick. */
export const DEFAULT_SETTINGS: HabitSettings = {
  schedule: "daily",
  weekdays: [],
  tracking: "check",
  target: null,
  unit: null,
};

export type Subtask = {
  id: string;
  habit_id: string;
  user_id: string;
  name: string;
  position: number;
  image_path: string | null;
  created_at: string;
  updated_at: string;
};

export type Exercise = { id: string; user_id: string; name: string; created_at: string; updated_at: string };

/** kg; null = bodyweight. */
export type WorkoutSet = { weight: number | null; reps: number };
export type WorkoutBlock = {
  /** The split; null when the habit has no subtasks. */
  subtask_id: string | null;
  exercise_id: string;
  /** Only confirmed sets are ever stored. */
  sets: WorkoutSet[];
};

/** Subtask id → the storage path of that subtask's photo for one day. */
export type SubtaskPhotos = Record<string, string>;

export type HabitEntry = {
  id: string;
  habit_id: string;
  user_id: string;
  date: ISODate;
  completed: boolean;
  completed_subtasks: string[];
  note: string | null;
  /** Any number of photos for the day, in the order they were added. */
  photo_paths: string[];
  subtask_photos: SubtaskPhotos;
  /** The number logged for an amount habit, e.g. 4 questions. */
  amount: number | null;
  /** Exercise blocks for a workout habit; [] for every other habit. */
  workout: WorkoutBlock[];
  created_at: string;
  updated_at: string;
};

export type EntryDraft = {
  habit_id: string;
  date: ISODate;
  completed: boolean;
  completed_subtasks: string[];
  note: string | null;
  photo_paths: string[];
  subtask_photos: SubtaskPhotos;
  amount: number | null;
  workout: WorkoutBlock[];
};

export type SessionUser = { id: string; email: string | null };

/**
 * Everything the UI needs from a backend. Two implementations exist: Supabase
 * (production) and a browser-local one used when Supabase isn't configured, so
 * the app runs and can be evaluated before credentials exist.
 */
export interface HabitStore {
  readonly kind: "supabase" | "local";

  getUser(): Promise<SessionUser | null>;
  signIn(email: string, password: string): Promise<SessionUser>;
  signUp(email: string, password: string): Promise<SessionUser | null>;
  signOut(): Promise<void>;

  listHabits(): Promise<Habit[]>;
  createHabit(name: string, color: string, imagePath?: string | null): Promise<Habit>;
  renameHabit(id: string, name: string): Promise<void>;
  recolorHabit(id: string, color: string): Promise<void>;
  setHabitImage(id: string, path: string | null): Promise<void>;
  deleteHabit(id: string): Promise<void>;
  reorderHabits(orderedIds: string[]): Promise<void>;

  listSubtasks(): Promise<Subtask[]>;
  createSubtask(habitId: string, name: string, imagePath?: string | null): Promise<Subtask>;
  renameSubtask(id: string, name: string): Promise<void>;
  setSubtaskImage(id: string, path: string | null): Promise<void>;
  deleteSubtask(id: string): Promise<void>;

  listEntries(from: ISODate, to: ISODate): Promise<HabitEntry[]>;
  listAllEntries(): Promise<HabitEntry[]>;
  upsertEntry(draft: EntryDraft): Promise<HabitEntry>;
  deleteEntry(habitId: string, date: ISODate): Promise<void>;

  uploadPhoto(file: File, habitId: string, date: ISODate): Promise<string>;
  /** Upload an identifying image for a habit or subtask. */
  uploadIcon(file: File, kind: "habits" | "subtasks"): Promise<string>;
  removePhoto(path: string): Promise<void>;
  photoUrl(path: string): Promise<string | null>;
}

export class StoreError extends Error {}
```

- [ ] **Step 6: Replace `src/lib/data/normalize.ts`**

Replace the whole file with:

```ts
import {
  DEFAULT_SETTINGS,
  type Habit,
  type HabitEntry,
  type HabitSettings,
  type Schedule,
  type SubtaskPhotos,
  type Tracking,
  type WorkoutBlock,
  type WorkoutSet,
} from "./types";

export const MAX_REPS = 999;
export const MAX_WEIGHT = 1000;

const SCHEDULES: readonly Schedule[] = ["daily", "weekly", "weekdays"];
const TRACKING: readonly Tracking[] = ["check", "amount", "workout"];

/** A finite number, or null. Numeric strings count: forms and JSON both hand those over. */
function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Habits written before schedules existed carry none of the five settings —
 * old localStorage rows, or a database read before migration 0006 ran. They
 * come out as daily tick habits, which is exactly how they behaved.
 */
export function normalizeHabit(row: Omit<Habit, keyof HabitSettings> & Partial<HabitSettings>): Habit {
  const schedule = SCHEDULES.includes(row.schedule as Schedule)
    ? (row.schedule as Schedule)
    : DEFAULT_SETTINGS.schedule;
  const tracking = TRACKING.includes(row.tracking as Tracking)
    ? (row.tracking as Tracking)
    : DEFAULT_SETTINGS.tracking;
  const weekdays = Array.isArray(row.weekdays)
    ? [...new Set(row.weekdays.map(toNumber))]
        .filter((day): day is number => day !== null && Number.isInteger(day) && day >= 0 && day <= 6)
        .sort((a, b) => a - b)
    : [];
  const target = toNumber(row.target);
  const unit = typeof row.unit === "string" && row.unit.trim() ? row.unit.trim() : null;

  return {
    ...row,
    schedule,
    weekdays,
    tracking,
    target: target !== null && target > 0 ? target : null,
    unit,
  };
}

/** One set as stored, or null when it breaks the limits. An empty weight is bodyweight. */
export function normalizeSet(raw: unknown): WorkoutSet | null {
  if (!raw || typeof raw !== "object") return null;
  const { weight, reps } = raw as { weight?: unknown; reps?: unknown };

  const count = toNumber(reps);
  if (count === null || !Number.isInteger(count) || count < 1 || count > MAX_REPS) return null;

  if (weight === null || weight === undefined || weight === "") return { weight: null, reps: count };
  const kg = toNumber(weight);
  if (kg === null || kg < 0 || kg > MAX_WEIGHT) return null;
  return { weight: kg, reps: count };
}

/** Blocks with their bad sets dropped; a block left with no sets, or no exercise, goes too. */
export function normalizeWorkout(raw: unknown): WorkoutBlock[] {
  if (!Array.isArray(raw)) return [];
  const blocks: WorkoutBlock[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { subtask_id, exercise_id, sets } = item as Record<string, unknown>;
    if (typeof exercise_id !== "string" || !exercise_id) continue;
    const clean = Array.isArray(sets)
      ? sets.map(normalizeSet).filter((set): set is WorkoutSet => set !== null)
      : [];
    if (clean.length === 0) continue;
    blocks.push({
      subtask_id: typeof subtask_id === "string" && subtask_id ? subtask_id : null,
      exercise_id,
      sets: clean,
    });
  }
  return blocks;
}

/** An entry row as either store might hand it over, old shapes included. */
type StoredEntry = Omit<HabitEntry, "amount" | "workout"> & {
  amount?: unknown;
  workout?: unknown;
  /** Rows from before the photo gallery. */
  photo_path?: string | null;
};

/**
 * Rows written before the photo gallery existed carry a single `photo_path`,
 * and rows written before amounts and workouts carry neither field. A browser
 * that has been offline since then still holds them in localStorage. Both
 * stores pass every entry through here, so the rest of the app only ever sees
 * the current shape.
 */
export function normalizeEntry(row: StoredEntry): HabitEntry {
  const paths = Array.isArray(row.photo_paths)
    ? row.photo_paths.filter(Boolean)
    : row.photo_path
      ? [row.photo_path]
      : [];
  const subtaskPhotos: SubtaskPhotos =
    row.subtask_photos && typeof row.subtask_photos === "object" ? row.subtask_photos : {};
  const amount = toNumber(row.amount);

  const next = {
    ...row,
    photo_paths: paths,
    subtask_photos: subtaskPhotos,
    amount: amount !== null && amount >= 0 ? amount : null,
    workout: normalizeWorkout(row.workout),
  };
  delete next.photo_path;
  return next;
}

/** Every stored object an entry references — what has to go when it is deleted. */
export function entryPhotoPaths(entry: HabitEntry): string[] {
  return [...entry.photo_paths, ...Object.values(entry.subtask_photos ?? {})];
}

/** Case and outer spaces ignored: "  Bench Press " and "bench press" clash. */
export function exerciseKey(name: string): string {
  return name.trim().toLowerCase();
}
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `npx vitest run src/lib/data/normalize.test.ts`
Expected: PASS — `Test Files  1 passed (1)`, every test green.

- [ ] **Step 8: Pass habits through `normalizeHabit` in the local store**

In `src/lib/data/localStore.ts`, replace:

```ts
import { normalizeEntry } from "./normalize";
import {
  StoreError,
  type EntryDraft,
```

With:

```ts
import { normalizeEntry, normalizeHabit } from "./normalize";
import {
  DEFAULT_SETTINGS,
  StoreError,
  type EntryDraft,
```

Replace (in `listHabits`):

```ts
      .habits.filter((h) => h.user_id === userId && h.is_active)
      .sort((a, b) => a.position - b.position);
```

With:

```ts
      .habits.filter((h) => h.user_id === userId && h.is_active)
      .sort((a, b) => a.position - b.position)
      .map(normalizeHabit);
```

Replace (in `createHabit`):

```ts
      is_active: true,
      created_at: now(),
      updated_at: now(),
    };
    db.habits.push(habit);
    write(db);
    return habit;
```

With:

```ts
      is_active: true,
      ...DEFAULT_SETTINGS,
      created_at: now(),
      updated_at: now(),
    };
    db.habits.push(habit);
    write(db);
    return normalizeHabit(habit);
```

- [ ] **Step 9: Pass habits through `normalizeHabit` in the Supabase store**

In `src/lib/data/supabaseStore.ts`, replace:

```ts
import { normalizeEntry } from "./normalize";
```

With:

```ts
import { normalizeEntry, normalizeHabit } from "./normalize";
```

Replace (in `listHabits`):

```ts
    if (error) fail("Could not load habits", error);
    return (data ?? []) as Habit[];
```

With:

```ts
    if (error) fail("Could not load habits", error);
    return ((data ?? []) as Habit[]).map(normalizeHabit);
```

Replace (in `createHabit`):

```ts
    if (error || !data) fail("Could not add the habit", error);
    return data as Habit;
```

With:

```ts
    if (error || !data) fail("Could not add the habit", error);
    return normalizeHabit(data as Habit);
```

- [ ] **Step 10: Give the two existing `EntryDraft` builders the new fields**

In `src/components/entries/EntryDialog.tsx` (inside `handleSave`), replace:

```ts
      photo_paths: photos,
      subtask_photos: keptSubtaskPhotos,
    });
```

With:

```ts
      photo_paths: photos,
      subtask_photos: keptSubtaskPhotos,
      // Carried through untouched until the dialog can edit them.
      amount: entry?.amount ?? null,
      workout: entry?.workout ?? [],
    });
```

In `src/lib/seed.ts` (inside `seedDemoData`), replace:

```ts
        photo_paths: photoPath ? [photoPath] : [],
        subtask_photos: {},
      });
```

With:

```ts
        photo_paths: photoPath ? [photoPath] : [],
        subtask_photos: {},
        amount: null,
        workout: [],
      });
```

- [ ] **Step 11: Write the migration**

Create `supabase/migrations/0006_schedules_amounts_workouts.sql`:

```sql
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
```

Do not run this file. The user runs it in the Supabase SQL editor before deploying.

- [ ] **Step 12: Run the checks**

Run: `npx tsc --noEmit`
Expected: no output (exit 0).

Run: `npm run lint`
Expected: `✔ No ESLint warnings or errors`

Run: `npm test`
Expected: `Test Files  1 passed (1)`.

- [ ] **Step 13: Commit**

```bash
git add package.json package-lock.json vitest.config.ts \
  supabase/migrations/0006_schedules_amounts_workouts.sql \
  src/lib/data/types.ts src/lib/data/normalize.ts src/lib/data/normalize.test.ts \
  src/lib/data/localStore.ts src/lib/data/supabaseStore.ts \
  src/components/entries/EntryDialog.tsx src/lib/seed.ts
git commit -m "$(cat <<'EOF'
Add schedules, amounts and workouts to the data model

Migration 0006 adds the five habit settings, an exercises table, and
amount/workout on entries. Both stores pass every habit through
normalizeHabit, so rows from before the migration read as daily ticks.
Vitest runs the unit tests with `npm test`.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Day and week scoring in `src/lib/schedule.ts`

**Files:**
- Create: `src/lib/testFixtures.ts`
- Create: `src/lib/schedule.ts`
- Test: `src/lib/schedule.test.ts`

**Interfaces:**
- Consumes (Task 1): `Habit`, `HabitEntry`, `EntryDraft`, `Subtask`, `DEFAULT_SETTINGS` from `@/lib/data/types`.
- Consumes (existing): `dayProgress`, `derivedCompleted`, `DayProgress` from `@/lib/progress`; `fromISODate`, `weekDays`, `WEEKDAY_LABELS`, `ISODate` from `@/lib/dates`.
- Produces (in `src/lib/schedule.ts`, list A):
  - `type EntryLookup = (date: ISODate) => HabitEntry | undefined`
  - `weekdayIndex(date: ISODate): number` — 0 = Mon … 6 = Sun
  - `isDue(habit: Habit, date: ISODate): boolean`
  - `isOffDay(habit: Habit, date: ISODate): boolean`
  - `isWeekly(habit: Habit): boolean`
  - `dayProgressFor(habit: Habit, entry: HabitEntry | undefined, subtasks: Subtask[]): DayProgress`
  - `didAnything(habit: Habit, entry: HabitEntry | undefined, subtasks: Subtask[]): boolean`
  - `weekProgress(habit: Habit, weekStartISO: ISODate, lookup: EntryLookup, subtasks: Subtask[]): DayProgress`
  - `firstDayTicked(weekStartISO: ISODate, lookup: EntryLookup, subtaskId: string): ISODate | null`
  - `type CellState = { fraction: number; complete: boolean; label: string | null; kind: "check" | "label" | "logged" | "empty" }`
  - `cellState(habit: Habit, entry: HabitEntry | undefined, subtasks: Subtask[]): CellState`
  - `storedCompleted(habit: Habit, draft: Pick<EntryDraft, "completed" | "completed_subtasks" | "amount">, subtasks: Subtask[]): boolean`
  - `formatAmount(n: number): string`
  - `weekdaysLabel(days: number[]): string`
  - `habitSubtitle(habit: Habit, week: DayProgress | null): string | null`
- Produces (in `src/lib/testFixtures.ts`, for every later unit test):
  - `makeHabit(overrides?: Partial<Habit>): Habit`
  - `makeSubtasks(habitId: string, names: string[]): Subtask[]` — ids are `` `${habitId}-${name.toLowerCase()}` ``, e.g. `"gym-chest"`
  - `makeEntry(habitId: string, date: ISODate, overrides?: Partial<HabitEntry>): HabitEntry`
  - `lookupFrom(entries: HabitEntry[]): (date: ISODate) => HabitEntry | undefined`
  - Named habits: `meditate` (daily tick), `read` (daily amount, 20 pages), `swim` (Mon/Wed/Fri), `dsa` (weekly amount, 15 questions), `gym` (weekly workout), `gymSplits` (Chest/Back/Legs/Shoulders), `stretch` (weekly tick, 3 times)

- [ ] **Step 1: Create the shared test fixtures**

Create `src/lib/testFixtures.ts`:

```ts
/**
 * Builders and named habits for unit tests. Each builder fills every field
 * with a plain default, so a test spells out only what it is about.
 */
import type { ISODate } from "@/lib/dates";
import { DEFAULT_SETTINGS, type Habit, type HabitEntry, type Subtask } from "@/lib/data/types";

const STAMP = "2026-12-01T00:00:00.000Z";

export function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "habit",
    user_id: "user",
    name: "Habit",
    position: 0,
    is_active: true,
    color: "#3B82F6",
    image_path: null,
    ...DEFAULT_SETTINGS,
    created_at: STAMP,
    updated_at: STAMP,
    ...overrides,
  };
}

/** Subtasks in the given order; each id is `<habitId>-<name in lower case>`, e.g. "gym-chest". */
export function makeSubtasks(habitId: string, names: string[]): Subtask[] {
  return names.map((name, position) => ({
    id: `${habitId}-${name.toLowerCase()}`,
    habit_id: habitId,
    user_id: "user",
    name,
    position,
    image_path: null,
    created_at: STAMP,
    updated_at: STAMP,
  }));
}

export function makeEntry(habitId: string, date: ISODate, overrides: Partial<HabitEntry> = {}): HabitEntry {
  return {
    id: `${habitId}|${date}`,
    habit_id: habitId,
    user_id: "user",
    date,
    completed: false,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout: [],
    created_at: STAMP,
    updated_at: STAMP,
    ...overrides,
  };
}

/** A date → entry lookup over a handful of entries for one habit. */
export function lookupFrom(entries: HabitEntry[]): (date: ISODate) => HabitEntry | undefined {
  const byDate = new Map(entries.map((entry) => [entry.date, entry]));
  return (date) => byDate.get(date);
}

// The habits from the spec, one per schedule/tracking combination.
export const meditate = makeHabit({ id: "meditate", name: "Meditate" });
export const read = makeHabit({ id: "read", name: "Read", tracking: "amount", target: 20, unit: "pages" });
export const swim = makeHabit({ id: "swim", name: "Swim", schedule: "weekdays", weekdays: [0, 2, 4] });
export const dsa = makeHabit({
  id: "dsa",
  name: "DSA",
  schedule: "weekly",
  tracking: "amount",
  target: 15,
  unit: "questions",
});
export const gym = makeHabit({ id: "gym", name: "Gym", schedule: "weekly", tracking: "workout" });
export const gymSplits = makeSubtasks("gym", ["Chest", "Back", "Legs", "Shoulders"]);
export const stretch = makeHabit({ id: "stretch", name: "Stretch", schedule: "weekly", target: 3 });
```

- [ ] **Step 2: Write the failing tests**

Create `src/lib/schedule.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { weekStart } from "./dates";
import {
  cellState,
  dayProgressFor,
  didAnything,
  firstDayTicked,
  formatAmount,
  habitSubtitle,
  isDue,
  isOffDay,
  isWeekly,
  storedCompleted,
  weekProgress,
  weekdayIndex,
  weekdaysLabel,
} from "./schedule";
import {
  dsa,
  gym,
  gymSplits,
  lookupFrom,
  makeEntry,
  makeHabit,
  makeSubtasks,
  meditate,
  read,
  stretch,
  swim,
} from "./testFixtures";

// Week of Monday 14 December 2026: Mon 14, Tue 15, Wed 16, Thu 17, Fri 18, Sat 19, Sun 20.
const WEEK = "2026-12-14";

describe("weekdayIndex", () => {
  it("numbers Monday 0 through Sunday 6", () => {
    expect(weekdayIndex("2026-12-14")).toBe(0);
    expect(weekdayIndex("2026-12-17")).toBe(3);
    expect(weekdayIndex("2026-12-20")).toBe(6);
    expect(weekdayIndex("2027-01-03")).toBe(6);
  });
});

describe("isDue, isOffDay, isWeekly", () => {
  it("makes a daily habit due every day", () => {
    expect(isDue(meditate, "2026-12-17")).toBe(true);
    expect(isOffDay(meditate, "2026-12-17")).toBe(false);
  });

  it("makes a Mon/Wed/Fri habit due on those days and off on the rest", () => {
    expect(isDue(swim, "2026-12-16")).toBe(true); // Wed
    expect(isOffDay(swim, "2026-12-16")).toBe(false);
    expect(isDue(swim, "2026-12-17")).toBe(false); // Thu
    expect(isOffDay(swim, "2026-12-17")).toBe(true);
  });

  it("never makes a weekly habit due on a single day", () => {
    expect(isDue(dsa, "2026-12-14")).toBe(false);
    expect(isOffDay(dsa, "2026-12-14")).toBe(false);
    expect(isWeekly(dsa)).toBe(true);
    expect(isWeekly(swim)).toBe(false);
  });
});

describe("dayProgressFor", () => {
  it("scores an amount against the per-day target", () => {
    expect(dayProgressFor(read, makeEntry("read", "2026-12-17", { amount: 10 }), [])).toEqual({
      fraction: 0.5,
      done: 10,
      total: 20,
      complete: false,
    });
    expect(dayProgressFor(read, makeEntry("read", "2026-12-17", { amount: 20 }), [])).toEqual({
      fraction: 1,
      done: 20,
      total: 20,
      complete: true,
    });
    expect(dayProgressFor(read, makeEntry("read", "2026-12-17", { amount: 25 }), [])).toEqual({
      fraction: 1,
      done: 25,
      total: 20,
      complete: true,
    });
    expect(dayProgressFor(read, undefined, [])).toEqual({ fraction: 0, done: 0, total: 20, complete: false });
  });

  it("ignores subtasks on an amount habit", () => {
    const subtasks = makeSubtasks("read", ["Fiction"]);
    const entry = makeEntry("read", "2026-12-17", { amount: 5, completed_subtasks: ["read-fiction"] });
    expect(dayProgressFor(read, entry, subtasks).fraction).toBe(0.25);
  });

  it("scores tick and workout habits the way dayProgress always has", () => {
    expect(dayProgressFor(meditate, makeEntry("meditate", "2026-12-17", { completed: true }), []).complete).toBe(true);
    const entry = makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] });
    expect(dayProgressFor(gym, entry, gymSplits)).toEqual({ fraction: 0.25, done: 1, total: 4, complete: false });
  });
});

describe("didAnything", () => {
  it("needs an amount above zero on an amount habit", () => {
    expect(didAnything(dsa, makeEntry("dsa", "2026-12-16", { amount: 0 }), [])).toBe(false);
    expect(didAnything(dsa, makeEntry("dsa", "2026-12-16", { amount: 4 }), [])).toBe(true);
  });

  it("needs a live subtask ticked on a habit with subtasks", () => {
    expect(didAnything(gym, makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-old"] }), gymSplits)).toBe(false);
    expect(didAnything(gym, makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] }), gymSplits)).toBe(true);
  });

  it("reads the toggle on a plain tick habit, and false without an entry", () => {
    expect(didAnything(meditate, makeEntry("meditate", "2026-12-17", { note: "Restless." }), [])).toBe(false);
    expect(didAnything(meditate, makeEntry("meditate", "2026-12-17", { completed: true }), [])).toBe(true);
    expect(didAnything(meditate, undefined, [])).toBe(false);
  });
});

describe("weekProgress", () => {
  it("adds a weekly amount up to its target (DSA: 4 + 5 + 3 + 3 = 15)", () => {
    const mon = makeEntry("dsa", "2026-12-14", { amount: 4 });
    const wed = makeEntry("dsa", "2026-12-16", { amount: 5 });
    const sat = makeEntry("dsa", "2026-12-19", { amount: 3 });
    const sun = makeEntry("dsa", "2026-12-20", { amount: 3 });
    expect(weekProgress(dsa, WEEK, lookupFrom([mon]), []).fraction).toBeCloseTo(0.27, 2);
    expect(weekProgress(dsa, WEEK, lookupFrom([mon, wed]), []).fraction).toBeCloseTo(0.6, 5);
    expect(weekProgress(dsa, WEEK, lookupFrom([mon, wed, sat]), []).fraction).toBeCloseTo(0.8, 5);
    expect(weekProgress(dsa, WEEK, lookupFrom([mon, wed, sat, sun]), [])).toEqual({
      fraction: 1,
      done: 15,
      total: 15,
      complete: true,
    });
  });

  it("leaves the Sunday before and the Monday after out of the week", () => {
    const entries = [
      makeEntry("dsa", "2026-12-13", { amount: 7 }), // Sun, the week before
      makeEntry("dsa", "2026-12-20", { amount: 15 }), // Sun, this week
      makeEntry("dsa", "2026-12-21", { amount: 2 }), // Mon, the week after
    ];
    expect(weekProgress(dsa, WEEK, lookupFrom(entries), []).done).toBe(15);
    expect(weekProgress(dsa, "2026-12-21", lookupFrom(entries), []).done).toBe(2);
  });

  it("scores a week that crosses into a new month and year", () => {
    expect(weekStart("2027-01-03")).toBe("2026-12-28");
    const entries = [makeEntry("dsa", "2026-12-29", { amount: 8 }), makeEntry("dsa", "2027-01-02", { amount: 7 })];
    expect(weekProgress(dsa, "2026-12-28", lookupFrom(entries), []).complete).toBe(true);
  });

  it("counts distinct splits across the week (Gym: Chest twice is still one)", () => {
    const mon = makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] });
    const tue = makeEntry("gym", "2026-12-15", { completed_subtasks: ["gym-back"] });
    const thu = makeEntry("gym", "2026-12-17", { completed_subtasks: ["gym-chest"] });
    const fri = makeEntry("gym", "2026-12-18", { completed_subtasks: ["gym-legs", "gym-shoulders"] });
    expect(weekProgress(gym, WEEK, lookupFrom([mon, tue, thu]), gymSplits)).toEqual({
      fraction: 0.5,
      done: 2,
      total: 4,
      complete: false,
    });
    expect(weekProgress(gym, WEEK, lookupFrom([mon, tue, thu, fri]), gymSplits)).toEqual({
      fraction: 1,
      done: 4,
      total: 4,
      complete: true,
    });
  });

  it("ignores a split that has since been deleted", () => {
    const entry = makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-old", "gym-chest"] });
    expect(weekProgress(gym, WEEK, lookupFrom([entry]), gymSplits).done).toBe(1);
  });

  it("counts completed days against a times-per-week target", () => {
    const mon = makeEntry("stretch", "2026-12-14", { completed: true });
    const tue = makeEntry("stretch", "2026-12-15", { completed: false, note: "Too tired." });
    const wed = makeEntry("stretch", "2026-12-16", { completed: true });
    const fri = makeEntry("stretch", "2026-12-18", { completed: true });
    const partial = weekProgress(stretch, WEEK, lookupFrom([mon, tue, wed]), []);
    expect(partial.done).toBe(2);
    expect(partial.total).toBe(3);
    expect(partial.fraction).toBeCloseTo(2 / 3, 5);
    expect(weekProgress(stretch, WEEK, lookupFrom([mon, tue, wed, fri]), []).complete).toBe(true);
  });

  it("treats a weekly tick habit without a target as once a week", () => {
    const once = makeHabit({ id: "once", schedule: "weekly" });
    const entry = makeEntry("once", "2026-12-17", { completed: true });
    expect(weekProgress(once, WEEK, lookupFrom([entry]), [])).toEqual({
      fraction: 1,
      done: 1,
      total: 1,
      complete: true,
    });
  });
});

describe("firstDayTicked", () => {
  it("finds the first day of the week a split was ticked", () => {
    const lookup = lookupFrom([
      makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] }),
      makeEntry("gym", "2026-12-15", { completed_subtasks: ["gym-back"] }),
      makeEntry("gym", "2026-12-17", { completed_subtasks: ["gym-chest"] }),
    ]);
    expect(firstDayTicked(WEEK, lookup, "gym-chest")).toBe("2026-12-14");
    expect(firstDayTicked(WEEK, lookup, "gym-back")).toBe("2026-12-15");
    expect(firstDayTicked(WEEK, lookup, "gym-legs")).toBeNull();
  });
});

describe("cellState", () => {
  const water = makeHabit({ id: "water", name: "Drink water" });
  const bottles = makeSubtasks("water", ["Morning", "Afternoon", "Evening"]);

  it("checks a completed daily tick", () => {
    expect(cellState(meditate, makeEntry("meditate", "2026-12-17", { completed: true }), [])).toEqual({
      fraction: 1,
      complete: true,
      label: null,
      kind: "check",
    });
  });

  it("prints done/total on a part-finished day", () => {
    const entry = makeEntry("water", "2026-12-17", { completed_subtasks: ["water-morning", "water-afternoon"] });
    const state = cellState(water, entry, bottles);
    expect(state.label).toBe("2/3");
    expect(state.kind).toBe("label");
    expect(state.complete).toBe(false);
    expect(state.fraction).toBeCloseTo(2 / 3, 5);
  });

  it("marks a logged but unfinished day, and leaves an empty day empty", () => {
    expect(cellState(meditate, makeEntry("meditate", "2026-12-17", { note: "Restless." }), []).kind).toBe("logged");
    expect(cellState(meditate, undefined, [])).toEqual({ fraction: 0, complete: false, label: null, kind: "empty" });
  });

  it("prints the amount on a daily amount day", () => {
    expect(cellState(read, makeEntry("read", "2026-12-17", { amount: 12 }), [])).toEqual({
      fraction: 0.6,
      complete: false,
      label: "12",
      kind: "label",
    });
    expect(cellState(read, makeEntry("read", "2026-12-17", { amount: 20 }), [])).toEqual({
      fraction: 1,
      complete: true,
      label: "20",
      kind: "label",
    });
  });

  it("fills a weekly day fully when a split was done, and prints split initials in subtask order", () => {
    const entry = makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-back", "gym-chest"] });
    expect(cellState(gym, entry, gymSplits)).toEqual({ fraction: 1, complete: true, label: "CB", kind: "label" });
  });

  it("prints a weekly amount, and gives a weekly day with nothing done no fill", () => {
    expect(cellState(dsa, makeEntry("dsa", "2026-12-16", { amount: 4 }), [])).toEqual({
      fraction: 1,
      complete: true,
      label: "4",
      kind: "label",
    });
    expect(cellState(gym, makeEntry("gym", "2026-12-15", { note: "Rest day." }), gymSplits)).toEqual({
      fraction: 0,
      complete: false,
      label: null,
      kind: "logged",
    });
  });

  it("checks a weekly tick day", () => {
    expect(cellState(stretch, makeEntry("stretch", "2026-12-16", { completed: true }), [])).toEqual({
      fraction: 1,
      complete: true,
      label: null,
      kind: "check",
    });
  });
});

describe("storedCompleted", () => {
  it("completes a daily amount at its target", () => {
    const draft = (amount: number | null) => ({ completed: false, completed_subtasks: [], amount });
    expect(storedCompleted(read, draft(20), [])).toBe(true);
    expect(storedCompleted(read, draft(19), [])).toBe(false);
    expect(storedCompleted(read, draft(null), [])).toBe(false);
  });

  it("completes a weekly amount day on any amount above zero", () => {
    expect(storedCompleted(dsa, { completed: false, completed_subtasks: [], amount: 3 }, [])).toBe(true);
    expect(storedCompleted(dsa, { completed: true, completed_subtasks: [], amount: null }, [])).toBe(false);
  });

  it("completes a weekly day with subtasks on any live split", () => {
    const draft = (ids: string[]) => ({ completed: false, completed_subtasks: ids, amount: null });
    expect(storedCompleted(gym, draft(["gym-legs"]), gymSplits)).toBe(true);
    expect(storedCompleted(gym, draft([]), gymSplits)).toBe(false);
    expect(storedCompleted(gym, draft(["gym-old"]), gymSplits)).toBe(false);
  });

  it("keeps the daily rules for tick habits", () => {
    const water = makeHabit({ id: "water" });
    const bottles = makeSubtasks("water", ["Morning", "Evening"]);
    const draft = (ids: string[], completed = false) => ({ completed, completed_subtasks: ids, amount: null });
    expect(storedCompleted(water, draft(["water-morning", "water-evening"]), bottles)).toBe(true);
    expect(storedCompleted(water, draft(["water-morning"], true), bottles)).toBe(false);
    expect(storedCompleted(meditate, draft([], true), [])).toBe(true);
    expect(storedCompleted(meditate, draft([], false), [])).toBe(false);
  });
});

describe("labels", () => {
  it("formats amounts to at most two decimals", () => {
    expect(formatAmount(15)).toBe("15");
    expect(formatAmount(2.5)).toBe("2.5");
    expect(formatAmount(1 / 3)).toBe("0.33");
  });

  it("names weekdays in order", () => {
    expect(weekdaysLabel([0, 2, 4])).toBe("Mon · Wed · Fri");
    expect(weekdaysLabel([6, 5])).toBe("Sat · Sun");
  });

  it("subtitles each kind of habit", () => {
    expect(habitSubtitle(gym, { fraction: 0.5, done: 2, total: 4, complete: false })).toBe("2/4 this week");
    expect(habitSubtitle(dsa, { fraction: 0.8, done: 12, total: 15, complete: false })).toBe("12/15 questions");
    expect(habitSubtitle(swim, null)).toBe("Mon · Wed · Fri");
    expect(habitSubtitle(read, null)).toBe("20 pages a day");
    expect(habitSubtitle(meditate, null)).toBeNull();
    expect(habitSubtitle(dsa, null)).toBeNull();
    const pushups = makeHabit({ schedule: "weekly", tracking: "amount", target: 100 });
    expect(habitSubtitle(pushups, { fraction: 0.425, done: 42.5, total: 100, complete: false })).toBe("42.5/100");
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/lib/schedule.test.ts`
Expected: FAIL — `Failed to resolve import "./schedule" from "src/lib/schedule.test.ts". Does the file exist?`

- [ ] **Step 4: Write `src/lib/schedule.ts`**

Create `src/lib/schedule.ts`:

```ts
/**
 * When a habit is due, and how a day or a week of it is scored.
 *
 * Daily and weekday habits score a day. Weekly habits score a Monday–Sunday
 * week. Week maths runs on ISO strings and `weekStart()`, never on Date
 * arithmetic across time zones, so no offset can move a day into the wrong week.
 *
 * Types come from `@/lib/data/types`, never `@/lib/data`: that barrel pulls in
 * the Supabase client, and this file has to load in unit tests.
 */
import type { EntryDraft, Habit, HabitEntry, Subtask } from "@/lib/data/types";
import { WEEKDAY_LABELS, fromISODate, weekDays, type ISODate } from "@/lib/dates";
import { dayProgress, derivedCompleted, type DayProgress } from "@/lib/progress";

export type EntryLookup = (date: ISODate) => HabitEntry | undefined;

/** 0 = Monday … 6 = Sunday — the numbering `weekStart()` uses. */
export function weekdayIndex(date: ISODate): number {
  return (fromISODate(date).getDay() + 6) % 7;
}

export function isWeekly(habit: Habit): boolean {
  return habit.schedule === "weekly";
}

/**
 * Whether this day is scored for the habit. A weekly habit is never due on one
 * particular day — its week is what gets scored.
 */
export function isDue(habit: Habit, date: ISODate): boolean {
  if (habit.schedule === "daily") return true;
  if (habit.schedule === "weekdays") return habit.weekdays.includes(weekdayIndex(date));
  return false;
}

/** A weekday habit on a day it isn't scheduled for. It can still be logged. */
export function isOffDay(habit: Habit, date: ISODate): boolean {
  return habit.schedule === "weekdays" && !habit.weekdays.includes(weekdayIndex(date));
}

/** Ticked subtasks that still exist, in subtask order. */
function tickedSubtasks(entry: HabitEntry | undefined, subtasks: Subtask[]): Subtask[] {
  const ticked = new Set(entry?.completed_subtasks ?? []);
  return subtasks.filter((subtask) => ticked.has(subtask.id));
}

/**
 * One day of a habit. An amount habit scores its number against the per-day
 * target and ignores subtasks; every other habit scores as it always has.
 */
export function dayProgressFor(habit: Habit, entry: HabitEntry | undefined, subtasks: Subtask[]): DayProgress {
  if (habit.tracking !== "amount") return dayProgress(entry, subtasks);
  const done = entry?.amount ?? 0;
  const total = habit.target ?? 1;
  return { fraction: Math.min(done / total, 1), done, total, complete: done >= total };
}

/** Whether anything that counts toward the habit was logged that day. */
export function didAnything(habit: Habit, entry: HabitEntry | undefined, subtasks: Subtask[]): boolean {
  if (!entry) return false;
  if (habit.tracking === "amount") return (entry.amount ?? 0) > 0;
  if (subtasks.length > 0) return tickedSubtasks(entry, subtasks).length > 0;
  return entry.completed;
}

/**
 * The Monday–Sunday week starting `weekStartISO`: the amounts summed against
 * the weekly target, or the distinct subtasks ticked across the week, or the
 * days completed against a times-per-week target.
 */
export function weekProgress(
  habit: Habit,
  weekStartISO: ISODate,
  lookup: EntryLookup,
  subtasks: Subtask[],
): DayProgress {
  const days = weekDays(weekStartISO);
  let done: number;
  let total: number;

  if (habit.tracking === "amount") {
    done = days.reduce((sum, date) => sum + (lookup(date)?.amount ?? 0), 0);
    total = habit.target ?? 1;
  } else if (subtasks.length > 0) {
    // Distinct subtasks: Chest on Monday and again on Thursday is still one.
    const seen = new Set<string>();
    for (const date of days) {
      for (const subtask of tickedSubtasks(lookup(date), subtasks)) seen.add(subtask.id);
    }
    done = seen.size;
    total = subtasks.length;
  } else {
    done = days.filter((date) => lookup(date)?.completed).length;
    total = habit.target ?? 1;
  }

  return { fraction: total > 0 ? Math.min(done / total, 1) : 0, done, total, complete: done >= total };
}

/** The first day of the week the subtask was ticked, or null. */
export function firstDayTicked(weekStartISO: ISODate, lookup: EntryLookup, subtaskId: string): ISODate | null {
  return weekDays(weekStartISO).find((date) => lookup(date)?.completed_subtasks.includes(subtaskId)) ?? null;
}

export type CellState = {
  /** Fill, 0–1. Weekly rows fill fully on any day something was done. */
  fraction: number;
  complete: boolean;
  /** Text to print instead of a check: an amount, split initials, or "2/3". */
  label: string | null;
  kind: "check" | "label" | "logged" | "empty";
};

/**
 * What one grid cell shows. A weekly habit's day is never "missed": it is
 * either a day something was done (full fill and a mark) or an empty day.
 */
export function cellState(habit: Habit, entry: HabitEntry | undefined, subtasks: Subtask[]): CellState {
  const weekly = isWeekly(habit);
  const progress = dayProgressFor(habit, entry, subtasks);
  const did = didAnything(habit, entry, subtasks);
  const fraction = weekly ? (did ? 1 : 0) : progress.fraction;
  const complete = weekly ? did : progress.complete;

  let label: string | null = null;
  if (habit.tracking === "amount") {
    const amount = entry?.amount ?? 0;
    label = amount > 0 ? formatAmount(amount) : null;
  } else if (weekly && subtasks.length > 0) {
    const initials = tickedSubtasks(entry, subtasks)
      .map((subtask) => subtask.name.trim().charAt(0).toUpperCase())
      .join("");
    label = initials || null;
  } else if (!complete && progress.total > 0 && progress.done > 0) {
    label = `${progress.done}/${progress.total}`;
  }

  const kind = label ? "label" : complete ? "check" : entry ? "logged" : "empty";
  return { fraction, complete, label, kind };
}

/**
 * The `completed` flag a save should store. A weekly day is "completed" when
 * something was done on it; the week itself is scored by `weekProgress`.
 */
export function storedCompleted(
  habit: Habit,
  draft: Pick<EntryDraft, "completed" | "completed_subtasks" | "amount">,
  subtasks: Subtask[],
): boolean {
  if (habit.tracking === "amount") {
    const amount = draft.amount ?? 0;
    return isWeekly(habit) ? amount > 0 : amount >= (habit.target ?? 1);
  }
  if (isWeekly(habit) && subtasks.length > 0) {
    const live = new Set(subtasks.map((subtask) => subtask.id));
    return draft.completed_subtasks.some((id) => live.has(id));
  }
  return derivedCompleted(draft.completed_subtasks, subtasks, draft.completed);
}

/** 15 → "15", 2.5 → "2.5", 1/3 → "0.33". */
export function formatAmount(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** [0, 2, 4] → "Mon · Wed · Fri". */
export function weekdaysLabel(days: number[]): string {
  return [...days]
    .sort((a, b) => a - b)
    .map((day) => WEEKDAY_LABELS[day])
    .join(" · ");
}

/**
 * The line under a habit's name: this week's progress for a weekly habit
 * ("2/4 this week", "12/15 questions"), the days of a weekday habit, or a
 * daily amount's target ("20 pages a day").
 */
export function habitSubtitle(habit: Habit, week: DayProgress | null): string | null {
  if (isWeekly(habit) && week) {
    const what = habit.tracking === "amount" ? habit.unit : "this week";
    return [`${formatAmount(week.done)}/${formatAmount(week.total)}`, what].filter(Boolean).join(" ");
  }
  if (habit.schedule === "weekdays") return weekdaysLabel(habit.weekdays);
  if (habit.schedule === "daily" && habit.tracking === "amount" && habit.target !== null) {
    return [formatAmount(habit.target), habit.unit, "a day"].filter(Boolean).join(" ");
  }
  return null;
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/lib/schedule.test.ts`
Expected: PASS — `Test Files  1 passed (1)`.

- [ ] **Step 6: Run the checks**

Run: `npx tsc --noEmit` — Expected: no output.
Run: `npm run lint` — Expected: `✔ No ESLint warnings or errors`
Run: `npm test` — Expected: `Test Files  2 passed (2)`.

- [ ] **Step 7: Commit**

```bash
git add src/lib/testFixtures.ts src/lib/schedule.ts src/lib/schedule.test.ts
git commit -m "$(cat <<'EOF'
Score habits by day or by week

schedule.ts decides when a habit is due and scores a day (with amounts)
or a Monday–Sunday week (amount totals, distinct subtasks, or ticked
days against a times-per-week target). cellState says what a grid cell
prints, and storedCompleted what a save stores.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Day totals, month percentages and streaks by schedule

**Files:**
- Modify: `src/lib/schedule.ts` (import block; append list B at the end)
- Test: `src/lib/schedule.totals.test.ts`

**Interfaces:**
- Consumes (Task 2): `isDue`, `isWeekly`, `dayProgressFor`, `weekProgress`, `EntryLookup`; fixtures from `src/lib/testFixtures.ts`.
- Consumes (existing): `habitColor` from `@/lib/colors`; `currentStreak`, `bestStreak` from `@/lib/stats`; `addDays`, `weekStart` from `@/lib/dates`.
- Produces (in `src/lib/schedule.ts`, list B):
  - `type DaySegment = { habitId: string; color: string; share: number }`
  - `type DayTotal = { fraction: number; done: number; due: number; segments: DaySegment[] }`
  - `dayTotal(habits: Habit[], date: ISODate, entryMap: Record<string, Record<ISODate, HabitEntry>>, subtasksByHabit: Record<string, Subtask[]>): DayTotal`
  - `monthPercent(habit: Habit, monthDaysISO: ISODate[], lookup: EntryLookup, subtasks: Subtask[], todayISO: ISODate): number` — integer 0–100
  - `streaks(habit: Habit, lookup: EntryLookup, entryDates: ISODate[], subtasks: Subtask[], todayISO: ISODate): { current: number; best: number; unit: "day" | "week" }`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/schedule.totals.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { habitColor } from "./colors";
import type { HabitEntry } from "./data/types";
import { addDays, monthDays, type ISODate } from "./dates";
import { dayTotal, monthPercent, streaks } from "./schedule";
import { dsa, gym, gymSplits, lookupFrom, makeEntry, meditate, read, swim } from "./testFixtures";

const DECEMBER = monthDays(2026, 11);
const JANUARY = monthDays(2027, 0);

/** The shape the grid holds: habitId → date → entry. */
function entryMapOf(entries: HabitEntry[]): Record<string, Record<ISODate, HabitEntry>> {
  const map: Record<string, Record<ISODate, HabitEntry>> = {};
  for (const entry of entries) (map[entry.habit_id] ??= {})[entry.date] = entry;
  return map;
}

const datesOf = (entries: HabitEntry[]) => entries.map((entry) => entry.date);

/** Completed tick entries for one habit on the given dates. */
const done = (habitId: string, ...dates: ISODate[]) =>
  dates.map((date) => makeEntry(habitId, date, { completed: true }));

/** Chest Mon, Back Tue, Legs Thu, Shoulders Sat of the week starting `monday`. */
function fullGymWeek(monday: ISODate): HabitEntry[] {
  return [
    makeEntry("gym", monday, { completed_subtasks: ["gym-chest"] }),
    makeEntry("gym", addDays(monday, 1), { completed_subtasks: ["gym-back"] }),
    makeEntry("gym", addDays(monday, 3), { completed_subtasks: ["gym-legs"] }),
    makeEntry("gym", addDays(monday, 5), { completed_subtasks: ["gym-shoulders"] }),
  ];
}

describe("dayTotal", () => {
  const habits = [meditate, read, swim, dsa];
  const map = entryMapOf([
    makeEntry("meditate", "2026-12-16", { completed: true }),
    makeEntry("read", "2026-12-16", { amount: 10 }),
    makeEntry("dsa", "2026-12-16", { amount: 5 }),
    makeEntry("meditate", "2026-12-17", { completed: true }),
    makeEntry("swim", "2026-12-17", { completed: true }), // Thursday: an off-day swim
  ]);

  it("divides Wed 16 Dec among the three habits due (Meditate, Read, Swim)", () => {
    const total = dayTotal(habits, "2026-12-16", map, {});
    expect(total.due).toBe(3);
    expect(total.done).toBe(1);
    expect(total.fraction).toBeCloseTo(0.5, 5);
    expect(total.segments).toEqual([
      { habitId: "meditate", color: habitColor(meditate.color), share: 1 / 3 },
      { habitId: "read", color: habitColor(read.color), share: 0.5 * (1 / 3) },
    ]);
  });

  it("leaves the off-day swim and every weekly habit out of Thu 17 Dec", () => {
    const total = dayTotal(habits, "2026-12-17", map, {});
    expect(total.due).toBe(2);
    expect(total.done).toBe(1);
    expect(total.fraction).toBeCloseTo(0.5, 5);
    expect(total.segments.map((segment) => segment.habitId)).toEqual(["meditate"]);
  });

  it("draws nothing on a day with no habit due", () => {
    expect(dayTotal([dsa, gym], "2026-12-16", map, { gym: gymSplits })).toEqual({
      fraction: 0,
      done: 0,
      due: 0,
      segments: [],
    });
  });
});

describe("monthPercent", () => {
  it("averages a daily habit over the days so far (2 of 4 → 50)", () => {
    const entries = done("meditate", "2026-12-01", "2026-12-02");
    expect(monthPercent(meditate, DECEMBER, lookupFrom(entries), [], "2026-12-04")).toBe(50);
  });

  it("gives a daily amount fractional credit (20 + 10 of 20 pages → 75)", () => {
    const entries = [
      makeEntry("read", "2026-12-01", { amount: 20 }),
      makeEntry("read", "2026-12-02", { amount: 10 }),
    ];
    expect(monthPercent(read, DECEMBER, lookupFrom(entries), [], "2026-12-02")).toBe(75);
  });

  it("averages a weekday habit over its scheduled days only (4 of 5 → 80)", () => {
    // Up to Fri 11 Dec, Swim was due Wed 2, Fri 4, Mon 7, Wed 9, Fri 11.
    const entries = done("swim", "2026-12-02", "2026-12-04", "2026-12-07", "2026-12-09", "2026-12-10");
    expect(monthPercent(swim, DECEMBER, lookupFrom(entries), [], "2026-12-11")).toBe(80);
  });

  it("averages a weekly habit over its weeks, leaving out an unfinished current week", () => {
    const entries = [
      makeEntry("dsa", "2026-12-01", { amount: 8 }), // week of Nov 30: 15 → 1.0
      makeEntry("dsa", "2026-12-03", { amount: 7 }),
      makeEntry("dsa", "2026-12-08", { amount: 5 }), // week of Dec 7: 9 → 0.6
      makeEntry("dsa", "2026-12-10", { amount: 4 }),
      makeEntry("dsa", "2026-12-14", { amount: 4 }), // week of Dec 14: 9 so far
      makeEntry("dsa", "2026-12-16", { amount: 5 }),
    ];
    expect(monthPercent(dsa, DECEMBER, lookupFrom(entries), [], "2026-12-17")).toBe(80);

    // Finishing this week brings it in: (1 + 0.6 + 1) / 3 → 87.
    const finished = [...entries, makeEntry("dsa", "2026-12-17", { amount: 6 })];
    expect(monthPercent(dsa, DECEMBER, lookupFrom(finished), [], "2026-12-17")).toBe(87);
  });

  it("counts a week that crosses into January in both months", () => {
    const entries = [makeEntry("dsa", "2026-12-29", { amount: 8 }), makeEntry("dsa", "2027-01-02", { amount: 7 })];
    // December: five ended weeks, only the last one complete → 20.
    expect(monthPercent(dsa, DECEMBER, lookupFrom(entries), [], "2027-01-05")).toBe(20);
    // January: the week of Dec 28 complete; the week of Jan 4 is unfinished and left out → 100.
    expect(monthPercent(dsa, JANUARY, lookupFrom(entries), [], "2027-01-05")).toBe(100);
  });

  it("returns 0 when nothing in the month can be counted yet", () => {
    expect(monthPercent(meditate, DECEMBER, lookupFrom([]), [], "2026-11-30")).toBe(0);
    expect(monthPercent(dsa, DECEMBER, lookupFrom([]), [], "2026-11-29")).toBe(0);
  });
});

describe("streaks", () => {
  it("counts daily runs, with an unlogged today not breaking the run", () => {
    const entries = done(
      "meditate",
      "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05",
      "2026-12-14", "2026-12-15", "2026-12-16",
    );
    expect(streaks(meditate, lookupFrom(entries), datesOf(entries), [], "2026-12-17")).toEqual({
      current: 3,
      best: 5,
      unit: "day",
    });
  });

  it("needs a daily amount to reach its target to count", () => {
    const entries = [makeEntry("read", "2026-12-15", { amount: 20 }), makeEntry("read", "2026-12-16", { amount: 12 })];
    expect(streaks(read, lookupFrom(entries), datesOf(entries), [], "2026-12-17")).toEqual({
      current: 0,
      best: 1,
      unit: "day",
    });
  });

  it("walks a Mon/Wed/Fri habit over scheduled days only", () => {
    const entries = done("swim", "2026-12-04", "2026-12-07", "2026-12-09", "2026-12-11", "2026-12-14", "2026-12-16");
    // Thu 17 is not a swim day, so the walk starts from Wed 16.
    expect(streaks(swim, lookupFrom(entries), datesOf(entries), [], "2026-12-17")).toEqual({
      current: 6,
      best: 6,
      unit: "day",
    });
  });

  it("skips a scheduled today that isn't done yet, and counts it once it is", () => {
    const twoDays = done("swim", "2026-12-14", "2026-12-16");
    expect(streaks(swim, lookupFrom(twoDays), datesOf(twoDays), [], "2026-12-18").current).toBe(2);
    const threeDays = done("swim", "2026-12-14", "2026-12-16", "2026-12-18");
    expect(streaks(swim, lookupFrom(threeDays), datesOf(threeDays), [], "2026-12-18").current).toBe(3);
  });

  it("breaks on a missed scheduled day", () => {
    const entries = done("swim", "2026-12-11", "2026-12-14");
    // Wed 16 was due and not done.
    expect(streaks(swim, lookupFrom(entries), datesOf(entries), [], "2026-12-17")).toEqual({
      current: 0,
      best: 2,
      unit: "day",
    });
  });

  it("neither counts nor breaks on an off-day log", () => {
    const entries = done("swim", "2026-12-14", "2026-12-15", "2026-12-16"); // Tue 15 is off
    expect(streaks(swim, lookupFrom(entries), datesOf(entries), [], "2026-12-17")).toEqual({
      current: 2,
      best: 2,
      unit: "day",
    });
  });

  it("counts complete weeks, and an unfinished current week doesn't break the run", () => {
    const entries = [
      ...fullGymWeek("2026-11-30"),
      ...fullGymWeek("2026-12-07"),
      makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] }),
    ];
    expect(streaks(gym, lookupFrom(entries), datesOf(entries), gymSplits, "2026-12-17")).toEqual({
      current: 2,
      best: 2,
      unit: "week",
    });
  });

  it("adds the current week once it is complete", () => {
    const entries = [
      ...fullGymWeek("2026-11-30"),
      ...fullGymWeek("2026-12-07"),
      makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] }),
      makeEntry("gym", "2026-12-15", { completed_subtasks: ["gym-back"] }),
      makeEntry("gym", "2026-12-16", { completed_subtasks: ["gym-legs"] }),
      makeEntry("gym", "2026-12-17", { completed_subtasks: ["gym-shoulders"] }),
    ];
    expect(streaks(gym, lookupFrom(entries), datesOf(entries), gymSplits, "2026-12-17")).toEqual({
      current: 3,
      best: 3,
      unit: "week",
    });
  });

  it("breaks on an incomplete week that has ended", () => {
    const entries = [
      ...fullGymWeek("2026-11-30"),
      makeEntry("gym", "2026-12-07", { completed_subtasks: ["gym-chest"] }),
      makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] }),
    ];
    expect(streaks(gym, lookupFrom(entries), datesOf(entries), gymSplits, "2026-12-17")).toEqual({
      current: 0,
      best: 1,
      unit: "week",
    });
  });

  it("scores weekly amounts by their total", () => {
    const entries = [
      makeEntry("dsa", "2026-12-08", { amount: 10 }),
      makeEntry("dsa", "2026-12-11", { amount: 5 }),
      makeEntry("dsa", "2026-12-15", { amount: 9 }),
    ];
    expect(streaks(dsa, lookupFrom(entries), datesOf(entries), [], "2026-12-17")).toEqual({
      current: 1,
      best: 1,
      unit: "week",
    });
  });

  it("returns zeros with no entries", () => {
    expect(streaks(gym, lookupFrom([]), [], gymSplits, "2026-12-17")).toEqual({ current: 0, best: 0, unit: "week" });
    expect(streaks(swim, lookupFrom([]), [], [], "2026-12-17")).toEqual({ current: 0, best: 0, unit: "day" });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/lib/schedule.totals.test.ts`
Expected: FAIL — `TypeError: … dayTotal is not a function` (and the same for `monthPercent` and `streaks`).

- [ ] **Step 3: Extend the import block of `src/lib/schedule.ts`**

Replace:

```ts
import type { EntryDraft, Habit, HabitEntry, Subtask } from "@/lib/data/types";
import { WEEKDAY_LABELS, fromISODate, weekDays, type ISODate } from "@/lib/dates";
import { dayProgress, derivedCompleted, type DayProgress } from "@/lib/progress";
```

With:

```ts
import type { EntryDraft, Habit, HabitEntry, Subtask } from "@/lib/data/types";
import { habitColor } from "@/lib/colors";
import { WEEKDAY_LABELS, addDays, fromISODate, weekDays, weekStart, type ISODate } from "@/lib/dates";
import { dayProgress, derivedCompleted, type DayProgress } from "@/lib/progress";
import { bestStreak, currentStreak } from "@/lib/stats";
```

- [ ] **Step 4: Append list B to the end of `src/lib/schedule.ts`**

```ts
// --- totals across habits, and over time ---------------------------------------

export type DaySegment = { habitId: string; color: string; share: number };
export type DayTotal = { fraction: number; done: number; due: number; segments: DaySegment[] };

/**
 * How much of one day got done, over the habits due that day. Each due habit
 * owns 1/due of the bar, scaled by its own fraction, so the stack height is the
 * day's completion and each band shows who earned it. Weekly habits are never
 * due on a day, so they never appear here; a day with nothing due has no bar.
 */
export function dayTotal(
  habits: Habit[],
  date: ISODate,
  entryMap: Record<string, Record<ISODate, HabitEntry>>,
  subtasksByHabit: Record<string, Subtask[]>,
): DayTotal {
  const due = habits.filter((habit) => isDue(habit, date));
  if (due.length === 0) return { fraction: 0, done: 0, due: 0, segments: [] };

  const share = 1 / due.length;
  let sum = 0;
  let done = 0;
  const segments: DaySegment[] = [];
  for (const habit of due) {
    const progress = dayProgressFor(habit, entryMap[habit.id]?.[date], subtasksByHabit[habit.id] ?? []);
    sum += progress.fraction;
    if (progress.complete) done += 1;
    if (progress.fraction > 0) {
      segments.push({ habitId: habit.id, color: habitColor(habit.color), share: progress.fraction * share });
    }
  }
  return { fraction: sum / due.length, done, due: due.length, segments };
}

/**
 * A habit's month as a 0–100 integer.
 *
 * Daily and weekday habits average their day fractions over the scheduled days
 * so far. Weekly habits average their week fractions over the weeks that touch
 * the month, so a week across two months counts in both. The current week only
 * counts once it is complete: on a Tuesday it can't be a bad week yet.
 */
export function monthPercent(
  habit: Habit,
  monthDaysISO: ISODate[],
  lookup: EntryLookup,
  subtasks: Subtask[],
  todayISO: ISODate,
): number {
  let fractions: number[];
  if (isWeekly(habit)) {
    const weeks = [...new Set(monthDaysISO.map(weekStart))].filter((week) => week <= todayISO);
    fractions = weeks
      .map((week) => ({ week, progress: weekProgress(habit, week, lookup, subtasks) }))
      .filter(({ week, progress }) => addDays(week, 6) < todayISO || progress.complete)
      .map(({ progress }) => progress.fraction);
  } else {
    fractions = monthDaysISO
      .filter((date) => date <= todayISO && isDue(habit, date))
      .map((date) => dayProgressFor(habit, lookup(date), subtasks).fraction);
  }
  if (fractions.length === 0) return 0;
  return Math.round((fractions.reduce((sum, f) => sum + f, 0) / fractions.length) * 100);
}

/** The nearest scheduled day before (-1) or after (1) `date`. Needs at least one weekday. */
function stepScheduled(habit: Habit, date: ISODate, direction: -1 | 1): ISODate {
  let cursor = addDays(date, direction);
  while (!isDue(habit, cursor)) cursor = addDays(cursor, direction);
  return cursor;
}

/** The longest chain in `sorted` where each item is `next` of the one before it. */
function longestRun(sorted: ISODate[], next: (date: ISODate) => ISODate): number {
  let best = 0;
  let run = 0;
  let prev: ISODate | null = null;
  for (const date of sorted) {
    run = prev !== null && next(prev) === date ? run + 1 : 1;
    if (run > best) best = run;
    prev = date;
  }
  return best;
}

/**
 * Current and best runs: of complete days (daily), of complete scheduled days
 * (weekdays — off-day logs neither count nor break), or of complete weeks
 * (weekly). The present never breaks a run: an unfinished scheduled today is
 * skipped, and so is an unfinished current week.
 */
export function streaks(
  habit: Habit,
  lookup: EntryLookup,
  entryDates: ISODate[],
  subtasks: Subtask[],
  todayISO: ISODate,
): { current: number; best: number; unit: "day" | "week" } {
  if (isWeekly(habit)) {
    if (entryDates.length === 0) return { current: 0, best: 0, unit: "week" };
    const first = weekStart(entryDates.reduce((min, date) => (date < min ? date : min)));
    const thisWeek = weekStart(todayISO);
    const complete = new Set<ISODate>();
    for (let week = first; week <= thisWeek; week = addDays(week, 7)) {
      if (weekProgress(habit, week, lookup, subtasks).complete) complete.add(week);
    }
    let cursor = complete.has(thisWeek) ? thisWeek : addDays(thisWeek, -7);
    let current = 0;
    while (complete.has(cursor)) {
      current += 1;
      cursor = addDays(cursor, -7);
    }
    const best = longestRun([...complete].sort(), (week) => addDays(week, 7));
    return { current, best, unit: "week" };
  }

  const complete = new Set(
    entryDates.filter((date) => isDue(habit, date) && dayProgressFor(habit, lookup(date), subtasks).complete),
  );
  if (habit.schedule === "daily") {
    return { current: currentStreak(complete, todayISO), best: bestStreak(complete), unit: "day" };
  }
  if (habit.weekdays.length === 0 || complete.size === 0) return { current: 0, best: 0, unit: "day" };

  let cursor = isDue(habit, todayISO) ? todayISO : stepScheduled(habit, todayISO, -1);
  if (cursor === todayISO && !complete.has(cursor)) cursor = stepScheduled(habit, cursor, -1);
  let current = 0;
  while (complete.has(cursor)) {
    current += 1;
    cursor = stepScheduled(habit, cursor, -1);
  }
  const best = longestRun([...complete].sort(), (date) => stepScheduled(habit, date, 1));
  return { current, best, unit: "day" };
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/lib/schedule.totals.test.ts`
Expected: PASS — `Test Files  1 passed (1)`.

- [ ] **Step 6: Run the checks**

Run: `npx tsc --noEmit` — Expected: no output.
Run: `npm run lint` — Expected: `✔ No ESLint warnings or errors`
Run: `npm test` — Expected: `Test Files  3 passed (3)`.

- [ ] **Step 7: Commit**

```bash
git add src/lib/schedule.ts src/lib/schedule.totals.test.ts
git commit -m "$(cat <<'EOF'
Total days over due habits, and count streaks by scheduled day or week

dayTotal divides a day only among the habits due on it. monthPercent
averages scheduled days, or the weeks touching the month, and leaves an
unfinished current week out. Streaks walk scheduled days for weekday
habits and whole weeks for weekly ones.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Save habit settings in both stores and the hook

**Files:**
- Modify: `src/lib/data/types.ts` (`HabitStore.createHabit`, new `updateHabitSettings`)
- Modify: `src/lib/data/localStore.ts` (`createHabit`, new `updateHabitSettings`)
- Modify: `src/lib/data/supabaseStore.ts` (import, `createHabit`, new `updateHabitSettings`)
- Modify: `src/lib/hooks/useHabitData.ts` (import, `addHabit`, new `updateHabitSettings`, return value)

**Interfaces:**
- Consumes (Task 1): `HabitSettings`, `DEFAULT_SETTINGS`, `normalizeHabit`.
- Produces:
  - `HabitStore.createHabit(name: string, color: string, imagePath?: string | null, settings?: HabitSettings): Promise<Habit>` — without `settings`, the habit is daily + check.
  - `HabitStore.updateHabitSettings(id: string, settings: HabitSettings): Promise<void>`
  - `useHabitData().addHabit(name: string, color?: string, imagePath?: string | null, settings?: HabitSettings): Promise<Habit | null>`
  - `useHabitData().updateHabitSettings(id: string, settings: HabitSettings): Promise<void>` — optimistic, reverts and calls `onError("Could not save the habit settings.")` on failure.

- [ ] **Step 1: Extend the `HabitStore` interface**

In `src/lib/data/types.ts`, replace:

```ts
  listHabits(): Promise<Habit[]>;
  createHabit(name: string, color: string, imagePath?: string | null): Promise<Habit>;
  renameHabit(id: string, name: string): Promise<void>;
```

With:

```ts
  listHabits(): Promise<Habit[]>;
  /** Without settings, the habit is due daily and takes a single tick. */
  createHabit(
    name: string,
    color: string,
    imagePath?: string | null,
    settings?: HabitSettings,
  ): Promise<Habit>;
  /** Schedule, tracking, target and unit, saved together. History is re-scored, not rewritten. */
  updateHabitSettings(id: string, settings: HabitSettings): Promise<void>;
  renameHabit(id: string, name: string): Promise<void>;
```

- [ ] **Step 2: Implement both methods in the local store**

In `src/lib/data/localStore.ts`, replace:

```ts
  async createHabit(name, color: string, imagePath: string | null = null) {
```

With:

```ts
  async createHabit(name, color: string, imagePath: string | null = null, settings = DEFAULT_SETTINGS) {
```

Replace (inside the same method):

```ts
      is_active: true,
      ...DEFAULT_SETTINGS,
```

With:

```ts
      is_active: true,
      ...settings,
```

Then insert this method directly above the line `  async deleteHabit(id) {`:

```ts
  async updateHabitSettings(id, settings) {
    const userId = currentUserId();
    const db = read();
    const habit = db.habits.find((h) => h.id === id && h.user_id === userId);
    if (!habit) throw new StoreError("That habit no longer exists.");
    const { schedule, weekdays, tracking, target, unit } = settings;
    Object.assign(habit, { schedule, weekdays, tracking, target, unit, updated_at: now() });
    write(db);
  },

```

- [ ] **Step 3: Implement both methods in the Supabase store**

In `src/lib/data/supabaseStore.ts`, replace:

```ts
import {
  StoreError,
  type EntryDraft,
  type Habit,
  type HabitEntry,
  type HabitStore,
  type Subtask,
} from "./types";
```

With:

```ts
import {
  StoreError,
  type EntryDraft,
  type Habit,
  type HabitEntry,
  type HabitSettings,
  type HabitStore,
  type Subtask,
} from "./types";
```

Replace:

```ts
  async createHabit(name, color: string, imagePath: string | null = null) {
    const userId = await requireUserId();
    const existing = await this.listHabits();
    const position = existing.reduce((max, h) => Math.max(max, h.position), -1) + 1;
    const { data, error } = await supabaseClient()
      .from("habits")
      .insert({ user_id: userId, name, position, color, image_path: imagePath })
```

With:

```ts
  async createHabit(name, color: string, imagePath: string | null = null, settings?: HabitSettings) {
    const userId = await requireUserId();
    const existing = await this.listHabits();
    const position = existing.reduce((max, h) => Math.max(max, h.position), -1) + 1;
    const { data, error } = await supabaseClient()
      .from("habits")
      // Absent settings fall to the column defaults: a daily tick habit.
      .insert({ user_id: userId, name, position, color, image_path: imagePath, ...settings })
```

Then insert this method directly above the line `  async listSubtasks() {`:

```ts
  async updateHabitSettings(id, settings) {
    const { schedule, weekdays, tracking, target, unit } = settings;
    const { error } = await supabaseClient()
      .from("habits")
      .update({ schedule, weekdays, tracking, target, unit })
      .eq("id", id);
    if (error) fail("Could not save the habit settings", error);
  },

```

- [ ] **Step 4: Expose both in `useHabitData`**

In `src/lib/hooks/useHabitData.ts`, replace:

```ts
import {
  entryPhotoPaths,
  store,
  type EntryDraft,
  type Habit,
  type HabitEntry,
  type Subtask,
} from "@/lib/data";
```

With:

```ts
import {
  entryPhotoPaths,
  store,
  type EntryDraft,
  type Habit,
  type HabitEntry,
  type HabitSettings,
  type Subtask,
} from "@/lib/data";
```

Replace:

```ts
  const addHabit = useCallback(
    async (name: string, color?: string, imagePath?: string | null) => {
      try {
        const habit = await store.createHabit(
          name.trim(),
          color ?? nextColorForPosition(habits.length),
          imagePath ?? null,
        );
```

With:

```ts
  const addHabit = useCallback(
    async (name: string, color?: string, imagePath?: string | null, settings?: HabitSettings) => {
      try {
        const habit = await store.createHabit(
          name.trim(),
          color ?? nextColorForPosition(habits.length),
          imagePath ?? null,
          settings,
        );
```

Insert this block directly above the line `  const setHabitImage = useCallback(`:

```ts
  // Settings change how history is scored, never what is stored in it, so the
  // optimistic update is the whole story: every view re-scores from `habits`.
  const updateHabitSettings = useCallback(
    async (id: string, settings: HabitSettings) => {
      const previous = habits;
      setHabits((current) => current.map((h) => (h.id === id ? { ...h, ...settings } : h)));
      try {
        await store.updateHabitSettings(id, settings);
      } catch (error) {
        setHabits(previous);
        onError(errorMessage(error, "Could not save the habit settings."));
      }
    },
    [habits, onError],
  );

```

In the returned object, replace:

```ts
    renameHabit,
    recolorHabit,
```

With:

```ts
    renameHabit,
    recolorHabit,
    updateHabitSettings,
```

- [ ] **Step 5: Run the checks**

Run: `npx tsc --noEmit` — Expected: no output.
Run: `npm run lint` — Expected: `✔ No ESLint warnings or errors`
Run: `npm test` — Expected: `Test Files  3 passed (3)`.

- [ ] **Step 6: Commit**

```bash
git add src/lib/data/types.ts src/lib/data/localStore.ts src/lib/data/supabaseStore.ts src/lib/hooks/useHabitData.ts
git commit -m "$(cat <<'EOF'
Save a habit's schedule and tracking settings

createHabit takes optional settings, and updateHabitSettings writes the
five together in both stores. The hook applies a change optimistically
and reverts with a toast if the backend refuses it.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Settings helpers, `ScheduleEditor`, and Manage habits

**Files:**
- Modify: `src/lib/schedule.ts` (import line; append list C)
- Test: `src/lib/schedule.settings.test.ts`
- Create: `src/components/habits/ScheduleEditor.tsx`
- Modify: `src/components/habits/HabitManager.tsx`
- Modify: `src/components/HabitTracker.tsx` (one prop)

**Interfaces:**
- Consumes (Task 1): `HabitSettings`, `Schedule`, `Tracking`, `DEFAULT_SETTINGS`.
- Consumes (Task 2): `formatAmount`, `weekdaysLabel`.
- Consumes (Task 4): `useHabitData().addHabit(name, color?, imagePath?, settings?)`, `useHabitData().updateHabitSettings(id, settings)`.
- Produces (in `src/lib/schedule.ts`, list C):
  - `targetLabel(settings: HabitSettings, hasSubtasks: boolean): string | null` — one of `"Total per week"`, `"Times per week"`, `"Per day"`, or `null`
  - `settingsProblem(settings: HabitSettings, hasSubtasks: boolean): string | null`
  - `cleanSettings(settings: HabitSettings, hasSubtasks: boolean): HabitSettings`
- Produces (components):
  - `ScheduleEditor(props: { value: HabitSettings; onChange: (next: HabitSettings) => void; hasSubtasks: boolean; label: string }): JSX.Element`
  - `HabitManager` props: `onAdd: (name: string, color: string, imagePath: string | null, settings: HabitSettings) => void` and new `onUpdateSettings: (id: string, settings: HabitSettings) => void`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/schedule.settings.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { HabitSettings } from "./data/types";
import { cleanSettings, settingsProblem, targetLabel } from "./schedule";

const DAILY_TICK: HabitSettings = { schedule: "daily", weekdays: [], tracking: "check", target: null, unit: null };
const READ: HabitSettings = { schedule: "daily", weekdays: [], tracking: "amount", target: 20, unit: "pages" };
const SWIM: HabitSettings = { schedule: "weekdays", weekdays: [0, 2, 4], tracking: "check", target: null, unit: null };
const DSA: HabitSettings = { schedule: "weekly", weekdays: [], tracking: "amount", target: 15, unit: "questions" };
const GYM: HabitSettings = { schedule: "weekly", weekdays: [], tracking: "workout", target: null, unit: null };
const STRETCH: HabitSettings = { schedule: "weekly", weekdays: [], tracking: "check", target: 3, unit: null };

describe("targetLabel", () => {
  it("labels the target by what it counts", () => {
    expect(targetLabel(DAILY_TICK, false)).toBeNull();
    expect(targetLabel(READ, false)).toBe("Per day");
    expect(targetLabel({ ...SWIM, tracking: "amount" }, false)).toBe("Per day");
    expect(targetLabel(DSA, false)).toBe("Total per week");
    expect(targetLabel(DSA, true)).toBe("Total per week");
    expect(targetLabel(STRETCH, false)).toBe("Times per week");
    expect(targetLabel(GYM, false)).toBe("Times per week");
  });

  it("hides the target on a weekly habit with subtasks: each subtask once is the goal", () => {
    expect(targetLabel(GYM, true)).toBeNull();
    expect(targetLabel(STRETCH, true)).toBeNull();
  });
});

describe("settingsProblem", () => {
  it("accepts the spec's habits", () => {
    expect(settingsProblem(READ, false)).toBeNull();
    expect(settingsProblem(SWIM, false)).toBeNull();
    expect(settingsProblem(DSA, false)).toBeNull();
    expect(settingsProblem(GYM, true)).toBeNull();
    expect(settingsProblem(STRETCH, false)).toBeNull();
  });

  it("needs at least one day for a weekday habit", () => {
    expect(settingsProblem({ ...SWIM, weekdays: [] }, false)).toBe("Pick at least one day.");
  });

  it("needs a target above 0 for an amount", () => {
    expect(settingsProblem({ ...DSA, target: null }, false)).toBe("Set a target above 0.");
    expect(settingsProblem({ ...READ, target: 0 }, false)).toBe("Set a target above 0.");
  });

  it("keeps times per week a whole number from 1 to 7", () => {
    const message = "Times per week must be 1 to 7.";
    expect(settingsProblem({ ...STRETCH, target: null }, false)).toBe(message);
    expect(settingsProblem({ ...STRETCH, target: 0 }, false)).toBe(message);
    expect(settingsProblem({ ...STRETCH, target: 8 }, false)).toBe(message);
    expect(settingsProblem({ ...STRETCH, target: 2.5 }, false)).toBe(message);
    expect(settingsProblem({ ...STRETCH, target: 7 }, false)).toBeNull();
    expect(settingsProblem({ ...STRETCH, target: null }, true)).toBeNull();
  });

  it("caps the unit at 24 characters", () => {
    expect(settingsProblem({ ...DSA, unit: "q".repeat(25) }, false)).toBe("Keep the unit to 24 characters.");
    expect(settingsProblem({ ...DSA, unit: "q".repeat(24) }, false)).toBeNull();
  });
});

describe("cleanSettings", () => {
  it("keeps weekdays only for a weekday schedule, sorted and unique", () => {
    expect(cleanSettings({ ...SWIM, weekdays: [4, 0, 2, 0] }, false).weekdays).toEqual([0, 2, 4]);
    expect(cleanSettings({ ...DAILY_TICK, weekdays: [1] }, false).weekdays).toEqual([]);
  });

  it("keeps the target only where the form shows it", () => {
    expect(cleanSettings({ ...DAILY_TICK, target: 5 }, false).target).toBeNull();
    expect(cleanSettings({ ...GYM, target: 3 }, true).target).toBeNull();
    expect(cleanSettings(STRETCH, false).target).toBe(3);
    expect(cleanSettings(DSA, false).target).toBe(15);
  });

  it("keeps a trimmed unit only for an amount", () => {
    expect(cleanSettings({ ...DSA, unit: "  questions " }, false).unit).toBe("questions");
    expect(cleanSettings({ ...DSA, unit: "   " }, false).unit).toBeNull();
    expect(cleanSettings({ ...STRETCH, unit: "sessions" }, false).unit).toBeNull();
  });

  it("returns the five settings and nothing else", () => {
    expect(cleanSettings(DSA, false)).toEqual(DSA);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/lib/schedule.settings.test.ts`
Expected: FAIL — `TypeError: … targetLabel is not a function` (and the same for `settingsProblem` and `cleanSettings`).

- [ ] **Step 3: Add `HabitSettings` to the type import in `src/lib/schedule.ts`**

Replace:

```ts
import type { EntryDraft, Habit, HabitEntry, Subtask } from "@/lib/data/types";
```

With:

```ts
import type { EntryDraft, Habit, HabitEntry, HabitSettings, Subtask } from "@/lib/data/types";
```

- [ ] **Step 4: Append list C to the end of `src/lib/schedule.ts`**

```ts
// --- the settings form ------------------------------------------------------------

/** What the target input is called for these settings, or null when they have no target. */
export function targetLabel(settings: HabitSettings, hasSubtasks: boolean): string | null {
  const weekly = settings.schedule === "weekly";
  const amount = settings.tracking === "amount";
  // A weekly habit with subtasks is done once each subtask has a tick.
  if (weekly && !amount && hasSubtasks) return null;
  if (weekly && amount) return "Total per week";
  if (weekly) return "Times per week";
  if (amount) return "Per day";
  return null;
}

/** Why these settings can't be saved, worded for the form, or null when they can. */
export function settingsProblem(settings: HabitSettings, hasSubtasks: boolean): string | null {
  if (settings.schedule === "weekdays" && settings.weekdays.length === 0) return "Pick at least one day.";
  if (settings.tracking === "amount" && !(settings.target !== null && settings.target > 0)) {
    return "Set a target above 0.";
  }
  if (settings.schedule === "weekly" && settings.tracking !== "amount" && !hasSubtasks) {
    const times = settings.target;
    if (times === null || !Number.isInteger(times) || times < 1 || times > 7) {
      return "Times per week must be 1 to 7.";
    }
  }
  if ((settings.unit ?? "").trim().length > 24) return "Keep the unit to 24 characters.";
  return null;
}

/** The settings as they should be stored: nothing kept that these settings don't use. */
export function cleanSettings(settings: HabitSettings, hasSubtasks: boolean): HabitSettings {
  const unit = settings.unit?.trim();
  return {
    schedule: settings.schedule,
    weekdays:
      settings.schedule === "weekdays" ? [...new Set(settings.weekdays)].sort((a, b) => a - b) : [],
    tracking: settings.tracking,
    target: targetLabel(settings, hasSubtasks) !== null ? settings.target : null,
    unit: settings.tracking === "amount" && unit ? unit : null,
  };
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/lib/schedule.settings.test.ts`
Expected: PASS — `Test Files  1 passed (1)`.

- [ ] **Step 6: Create `ScheduleEditor`**

Create `src/components/habits/ScheduleEditor.tsx`:

```tsx
"use client";

import type { HabitSettings, Schedule, Tracking } from "@/lib/data";
import { WEEKDAY_LABELS } from "@/lib/dates";
import { settingsProblem, targetLabel, weekdaysLabel } from "@/lib/schedule";

const SCHEDULES: { key: Schedule; label: string; hint: string }[] = [
  { key: "daily", label: "Daily", hint: "Due every day" },
  { key: "weekly", label: "Weekly", hint: "Scored by the Monday–Sunday week" },
  { key: "weekdays", label: "Days", hint: "Due on the days you pick" },
];

const TRACKING: { key: Tracking; label: string; hint: string }[] = [
  { key: "check", label: "Tick", hint: "Done or not, or one tick per subtask" },
  { key: "amount", label: "Amount", hint: "A number against a target, e.g. 15 questions" },
  { key: "workout", label: "Workout", hint: "Ticks, plus a log of exercises and sets" },
];

/** Mon · Wed · Fri — the first guess when "Days" is picked with none chosen. */
const DEFAULT_DAYS = [0, 2, 4];

const fieldClass =
  "rounded-sm border border-line-strong bg-surface px-2.5 py-1.5 text-[14.5px] text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent";

/** A weekly tick habit needs a count; start it at once a week rather than at an error. */
function withCount(next: HabitSettings, hasSubtasks: boolean): HabitSettings {
  return targetLabel(next, hasSubtasks) === "Times per week" && next.target === null
    ? { ...next, target: 1 }
    : next;
}

/** One line on how the habit will be scored, shown while the settings are valid. */
function scheduleHint(settings: HabitSettings, hasSubtasks: boolean): string {
  if (settings.schedule === "weekly") {
    if (settings.tracking === "amount") return "The week is done once its total reaches the target.";
    return hasSubtasks
      ? "The week is done once each subtask has a tick on some day."
      : "The week is done after that many ticked days.";
  }
  const days =
    settings.schedule === "weekdays"
      ? `Due on ${weekdaysLabel(settings.weekdays)}. Other days are hatched in the grid, and you can still log them.`
      : null;
  const day =
    settings.tracking === "amount"
      ? "A day is done once its amount reaches the target."
      : hasSubtasks
        ? "Each subtask is an equal share of the day."
        : "One tick a day.";
  return days ? `${days} ${day}` : day;
}

/**
 * When a habit is due and what one day of it records. Fully controlled: the
 * caller holds the settings and decides when they are saved.
 */
export function ScheduleEditor({
  value,
  onChange,
  hasSubtasks,
  label,
}: {
  value: HabitSettings;
  onChange: (next: HabitSettings) => void;
  hasSubtasks: boolean;
  label: string;
}) {
  const target = targetLabel(value, hasSubtasks);
  const problem = settingsProblem(value, hasSubtasks);
  const perWeek = target === "Times per week";

  const setSchedule = (schedule: Schedule) => {
    const weekdays =
      schedule === "weekdays" && value.weekdays.length === 0 ? DEFAULT_DAYS : value.weekdays;
    onChange(withCount({ ...value, schedule, weekdays }, hasSubtasks));
  };

  const setTracking = (tracking: Tracking) =>
    onChange(withCount({ ...value, tracking }, hasSubtasks));

  const toggleDay = (day: number) =>
    onChange({
      ...value,
      weekdays: value.weekdays.includes(day)
        ? value.weekdays.filter((d) => d !== day)
        : [...value.weekdays, day].sort((a, b) => a - b),
    });

  return (
    <fieldset className="space-y-2.5">
      <legend className="sr-only">{label}</legend>

      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label={`${label}: when`}
          options={SCHEDULES}
          value={value.schedule}
          onChange={setSchedule}
        />
        <Segmented
          label={`${label}: what to track`}
          options={TRACKING}
          value={value.tracking}
          onChange={setTracking}
        />
      </div>

      {value.schedule === "weekdays" && (
        <div role="group" aria-label={`${label}: days`} className="flex flex-wrap gap-1">
          {WEEKDAY_LABELS.map((name, day) => {
            const on = value.weekdays.includes(day);
            return (
              <button
                key={name}
                type="button"
                aria-pressed={on}
                onClick={() => toggleDay(day)}
                className={`h-8 min-w-[44px] rounded-sm border px-2 text-[13px] font-medium transition-colors duration-150 ${
                  on
                    ? "border-accent bg-accent-tint text-accent-strong"
                    : "border-line-strong bg-surface text-muted hover:text-ink"
                }`}
              >
                {name}
              </button>
            );
          })}
        </div>
      )}

      {(target !== null || value.tracking === "amount") && (
        <div className="flex flex-wrap items-end gap-2">
          {target !== null && (
            <label className="block space-y-1">
              <span className="block text-[12.5px] text-muted">{target}</span>
              <input
                type="number"
                inputMode={perWeek ? "numeric" : "decimal"}
                min={perWeek ? 1 : 0}
                max={perWeek ? 7 : undefined}
                step={perWeek ? 1 : "any"}
                value={value.target ?? ""}
                onChange={(event) =>
                  onChange({
                    ...value,
                    target: event.target.value === "" ? null : Number(event.target.value),
                  })
                }
                className={`${fieldClass} tabular w-[96px]`}
              />
            </label>
          )}
          {value.tracking === "amount" && (
            <label className="block space-y-1">
              <span className="block text-[12.5px] text-muted">Unit</span>
              <input
                type="text"
                maxLength={24}
                placeholder="e.g. questions"
                value={value.unit ?? ""}
                onChange={(event) => onChange({ ...value, unit: event.target.value || null })}
                className={`${fieldClass} w-[168px]`}
              />
            </label>
          )}
        </div>
      )}

      <p className={`text-[13px] leading-relaxed ${problem ? "text-danger" : "text-muted"}`}>
        {problem ?? scheduleHint(value, hasSubtasks)}
      </p>
    </fieldset>
  );
}

function Segmented<K extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { key: K; label: string; hint: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-sm border border-line-strong bg-sunken p-0.5"
    >
      {options.map((option) => {
        const active = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={active}
            title={option.hint}
            onClick={() => onChange(option.key)}
            className={`rounded-xs px-2.5 py-1 text-[13.5px] font-medium transition-colors duration-150 ${
              active
                ? "bg-surface text-ink shadow-[0_1px_2px_rgba(38,35,31,0.08)]"
                : "text-muted hover:text-ink"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 7: Wire settings into `HabitManager` — imports, props and new-habit state**

In `src/components/habits/HabitManager.tsx`, replace:

```tsx
import { ArrowDownIcon, ArrowUpIcon, CloseIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";
import type { Habit, Subtask } from "@/lib/data";
import { habitColor, nextColorForPosition } from "@/lib/colors";
import { ColorPicker } from "./ColorPicker";
import { ImagePicker } from "./ImagePicker";
```

With:

```tsx
import { ArrowDownIcon, ArrowUpIcon, CloseIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";
import { DEFAULT_SETTINGS, type Habit, type HabitSettings, type Subtask } from "@/lib/data";
import { habitColor, nextColorForPosition } from "@/lib/colors";
import { cleanSettings, formatAmount, settingsProblem, weekdaysLabel } from "@/lib/schedule";
import { ColorPicker } from "./ColorPicker";
import { ImagePicker } from "./ImagePicker";
import { ScheduleEditor } from "./ScheduleEditor";
```

Replace:

```tsx
  onRename,
  onRecolor,
  onSetHabitImage,
```

With:

```tsx
  onRename,
  onRecolor,
  onUpdateSettings,
  onSetHabitImage,
```

Replace:

```tsx
  onAdd: (name: string, color: string, imagePath: string | null) => void;
  onRename: (id: string, name: string) => void;
  onRecolor: (id: string, color: string) => void;
```

With:

```tsx
  onAdd: (name: string, color: string, imagePath: string | null, settings: HabitSettings) => void;
  onRename: (id: string, name: string) => void;
  onRecolor: (id: string, color: string) => void;
  onUpdateSettings: (id: string, settings: HabitSettings) => void;
```

Replace:

```tsx
  const [newImage, setNewImage] = useState<string | null>(null);
```

With:

```tsx
  const [newImage, setNewImage] = useState<string | null>(null);
  const [newSettings, setNewSettings] = useState<HabitSettings>(DEFAULT_SETTINGS);
```

Replace:

```tsx
  const submitNew = () => {
    const name = newName.trim();
    if (!name) return;
    onAdd(name, newColor, newImage);
    setNewName("");
    setNewImage(null);
    setNewColor(nextColorForPosition(habits.length + 1));
  };
```

With:

```tsx
  // A new habit has no subtasks yet, so its settings are checked without them.
  const newProblem = settingsProblem(newSettings, false);

  const submitNew = () => {
    const name = newName.trim();
    if (!name || newProblem) return;
    onAdd(name, newColor, newImage, cleanSettings(newSettings, false));
    setNewName("");
    setNewImage(null);
    setNewColor(nextColorForPosition(habits.length + 1));
    setNewSettings(DEFAULT_SETTINGS);
  };
```

- [ ] **Step 8: Wire settings into `HabitManager` — header, add form, habit rows**

Replace:

```tsx
            <p className="text-[14px] text-muted">Every habit shows on every day.</p>
```

With:

```tsx
            <p className="text-[14px] text-muted">A habit is daily, weekly, or due on set days.</p>
```

Replace:

```tsx
              <Button variant="primary" type="submit" disabled={!newName.trim()}>
                <PlusIcon className="h-[16px] w-[16px]" />
                Add
              </Button>
            </div>
            <ColorPicker
              value={newColor}
              onChange={setNewColor}
              label="Colour for the new habit"
            />
          </form>
```

With:

```tsx
              <Button
                variant="primary"
                type="submit"
                disabled={!newName.trim() || newProblem !== null}
              >
                <PlusIcon className="h-[16px] w-[16px]" />
                Add
              </Button>
            </div>
            <ColorPicker
              value={newColor}
              onChange={setNewColor}
              label="Colour for the new habit"
            />
            <ScheduleEditor
              value={newSettings}
              onChange={setNewSettings}
              hasSubtasks={false}
              label="Schedule for the new habit"
            />
          </form>
```

Replace:

```tsx
                    {subtasks.length === 0
                      ? "Colour and subtasks"
                      : `Colour · ${subtasks.length} subtask${subtasks.length === 1 ? "" : "s"}`}
```

With:

```tsx
                    {settingsSummary(habit, subtasks.length)}
```

Replace:

```tsx
                    <div className="anim-fade mt-3 ml-5 space-y-4 border-l border-line pl-4">
                      <ColorPicker
                        value={habit.color}
                        onChange={(key) => onRecolor(habit.id, key)}
                        label={`Colour for ${habit.name}`}
                      />
                      <SubtaskEditor
                        habit={habit}
                        subtasks={subtasks}
                        color={color}
                        onAdd={onAddSubtask}
                        onRename={onRenameSubtask}
                        onSetImage={onSetSubtaskImage}
                        onDelete={onDeleteSubtask}
                      />
                    </div>
```

With:

```tsx
                    <div className="anim-fade mt-3 ml-5 space-y-4 border-l border-line pl-4">
                      <HabitSettingsPanel
                        key={habit.id}
                        habit={habit}
                        hasSubtasks={subtasks.length > 0}
                        onSave={(settings) => onUpdateSettings(habit.id, settings)}
                      />
                      <ColorPicker
                        value={habit.color}
                        onChange={(key) => onRecolor(habit.id, key)}
                        label={`Colour for ${habit.name}`}
                      />
                      {/* An amount habit records a number; subtasks would be ignored. */}
                      {habit.tracking !== "amount" && (
                        <SubtaskEditor
                          habit={habit}
                          subtasks={subtasks}
                          color={color}
                          weekly={habit.schedule === "weekly"}
                          onAdd={onAddSubtask}
                          onRename={onRenameSubtask}
                          onSetImage={onSetSubtaskImage}
                          onDelete={onDeleteSubtask}
                        />
                      )}
                    </div>
```

- [ ] **Step 9: Wire settings into `HabitManager` — subtask footnote and the settings panel**

Replace:

```tsx
function SubtaskEditor({
  habit,
  subtasks,
  color,
  onAdd,
  onRename,
  onSetImage,
  onDelete,
}: {
  habit: Habit;
  subtasks: Subtask[];
  color: string;
  onAdd: (habitId: string, name: string, imagePath: string | null) => void;
```

With:

```tsx
function SubtaskEditor({
  habit,
  subtasks,
  color,
  weekly,
  onAdd,
  onRename,
  onSetImage,
  onDelete,
}: {
  habit: Habit;
  subtasks: Subtask[];
  color: string;
  /** Weekly subtasks are each due once a week, not shares of a day. */
  weekly: boolean;
  onAdd: (habitId: string, name: string, imagePath: string | null) => void;
```

Replace:

```tsx
      <p className="text-[13px] leading-relaxed text-muted">
        {subtasks.length === 0
          ? "With no subtasks, a day is a single tick."
          : `Each of the ${subtasks.length} counts for ${Math.round(100 / subtasks.length)}% of the day.`}
      </p>
```

With:

```tsx
      <p className="text-[13px] leading-relaxed text-muted">
        {weekly
          ? subtasks.length === 0
            ? "With no subtasks, the week counts ticked days."
            : `The week is done once each of the ${subtasks.length} has a tick on some day.`
          : subtasks.length === 0
            ? "With no subtasks, a day is a single tick."
            : `Each of the ${subtasks.length} counts for ${Math.round(100 / subtasks.length)}% of the day.`}
      </p>
```

Then insert these three functions directly above the line `function IconButton({`:

```tsx
/**
 * A local copy of one habit's settings with an explicit Save: a change
 * re-scores the habit's whole history, so it shouldn't happen on every click
 * of a segmented control.
 */
function HabitSettingsPanel({
  habit,
  hasSubtasks,
  onSave,
}: {
  habit: Habit;
  hasSubtasks: boolean;
  onSave: (settings: HabitSettings) => void;
}) {
  const saved = settingsOf(habit);
  const [draft, setDraft] = useState<HabitSettings>(saved);
  const next = cleanSettings(draft, hasSubtasks);
  const changed = JSON.stringify(next) !== JSON.stringify(cleanSettings(saved, hasSubtasks));
  const problem = settingsProblem(draft, hasSubtasks);

  return (
    <div className="space-y-2">
      <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">
        Schedule
      </p>
      <ScheduleEditor
        value={draft}
        onChange={setDraft}
        hasSubtasks={hasSubtasks}
        label={`Schedule for ${habit.name}`}
      />
      <Button
        variant="secondary"
        size="sm"
        disabled={!changed || problem !== null}
        onClick={() => onSave(next)}
      >
        Save settings
      </Button>
    </div>
  );
}

function settingsOf(habit: Habit): HabitSettings {
  return {
    schedule: habit.schedule,
    weekdays: habit.weekdays,
    tracking: habit.tracking,
    target: habit.target,
    unit: habit.unit,
  };
}

/** "Weekly · 4 subtasks", "Mon · Wed · Fri · Tick", "Weekly · 15 questions". */
function settingsSummary(habit: Habit, subtaskCount: number): string {
  const when =
    habit.schedule === "daily"
      ? "Daily"
      : habit.schedule === "weekly"
        ? "Weekly"
        : weekdaysLabel(habit.weekdays);
  const what =
    habit.tracking === "amount"
      ? [habit.target !== null ? formatAmount(habit.target) : null, habit.unit]
          .filter(Boolean)
          .join(" ") || "Amount"
      : subtaskCount > 0
        ? `${subtaskCount} subtask${subtaskCount === 1 ? "" : "s"}`
        : habit.tracking === "workout"
          ? "Workout"
          : "Tick";
  return `${when} · ${what}`;
}

```

- [ ] **Step 10: Pass `onUpdateSettings` from `HabitTracker`**

In `src/components/HabitTracker.tsx`, replace:

```tsx
        onRecolor={data.recolorHabit}
```

With:

```tsx
        onRecolor={data.recolorHabit}
        onUpdateSettings={data.updateHabitSettings}
```

- [ ] **Step 11: Run the checks**

Run: `npx tsc --noEmit` — Expected: no output.
Run: `npm run lint` — Expected: `✔ No ESLint warnings or errors`
Run: `npm test` — Expected: `Test Files  4 passed (4)`.

- [ ] **Step 12: Commit**

```bash
git add src/lib/schedule.ts src/lib/schedule.settings.test.ts \
  src/components/habits/ScheduleEditor.tsx src/components/habits/HabitManager.tsx \
  src/components/HabitTracker.tsx
git commit -m "$(cat <<'EOF'
Pick a schedule, tracking type and target in Manage habits

The add form and each habit's panel gain Daily · Weekly · Days, Tick ·
Amount · Workout, and a target and unit labelled by what they count.
Invalid settings say why and can't be saved. Amount habits hide their
subtasks.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: The grid shows schedules — off days, weekly marks, week pills, due-only chart

**Files:**
- Modify: `src/components/calendar/HabitCell.tsx` (whole file)
- Modify: `src/components/calendar/CalendarGrid.tsx` (imports, day totals, week info, label column, cell props, chart label)
- Modify: `src/components/calendar/DayTotalChart.tsx` (types, props, title)
- Modify: `src/app/globals.css` (add `.habit-offday`)

**Interfaces:**
- Consumes (Task 2): `cellState`, `CellState`, `formatAmount`, `isWeekly`, `isOffDay`, `weekProgress`, `weekdayIndex`, `habitSubtitle`.
- Consumes (Task 3): `dayTotal`, `DayTotal`, `DaySegment`.
- Produces:
  - `HabitCell` props (phase 1): `{ habit: Habit; subtasks: Subtask[]; date: ISODate; entry?: HabitEntry; mode: GridMode; isToday: boolean; isFuture: boolean; isWeekend: boolean; offDay: boolean; weekResult: DayProgress | null; onOpen: (habitId: string, date: ISODate) => void }`
  - `DayTotalChart` props: `{ days: ISODate[]; totals: Record<string, DayTotal>; todayISO: ISODate; height: number }` (no `habitCount`)
  - `DayTotalChart.tsx` re-exports `DaySegment`, `DayTotal` from `@/lib/schedule`.
  - CSS class `.habit-offday` (hatched background image) for any off-day surface.

- [ ] **Step 1: Add the off-day hatch to `globals.css`**

In `src/app/globals.css`, replace:

```css
.group:hover .habit-hover-empty {
  background-color: color-mix(in srgb, var(--habit-color) 12%, var(--color-surface));
}
```

With:

```css
.group:hover .habit-hover-empty {
  background-color: color-mix(in srgb, var(--habit-color) 12%, var(--color-surface));
}

/* A weekday habit on a day it isn't scheduled for: hatched, so the eye reads
 * "not this day" rather than "missed". Only a background image, so it layers
 * under whatever colour the cell already has, and a mark logged anyway still
 * sits on top of it. */
.habit-offday {
  background-image: repeating-linear-gradient(
    -45deg,
    color-mix(in srgb, var(--color-line-strong) 70%, transparent) 0 1px,
    transparent 1px 7px
  );
}
```

- [ ] **Step 2: Replace `HabitCell.tsx`**

Replace the whole of `src/components/calendar/HabitCell.tsx` with:

```tsx
"use client";

import { memo } from "react";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { NoteMarkdown } from "@/components/entries/NoteMarkdown";
import { entryPhotoPaths, type Habit, type HabitEntry, type Subtask } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { formatLongDate, type ISODate } from "@/lib/dates";
import type { DayProgress } from "@/lib/progress";
import { cellState, formatAmount, isWeekly, type CellState } from "@/lib/schedule";
import { CheckIcon } from "@/components/ui/icons";

/**
 * "compact" is the month-at-a-glance grid: one mark per day.
 * "detailed" keeps the same rows and columns but opens each cell up to show the
 * photo and note that were attached to it.
 */
export type GridMode = "compact" | "detailed";

type Props = {
  habit: Habit;
  subtasks: Subtask[];
  date: ISODate;
  entry?: HabitEntry;
  mode: GridMode;
  isToday: boolean;
  isFuture: boolean;
  isWeekend: boolean;
  /** A weekday habit on a day it isn't scheduled for. */
  offDay: boolean;
  /** Set only on the Sunday cell of a weekly habit for a week that has started. */
  weekResult: DayProgress | null;
  onOpen: (habitId: string, date: ISODate) => void;
};

/** What a screen reader hears about the day, in the habit's own terms. */
function describe(habit: Habit, cell: CellState, entry: HabitEntry | undefined, subtasks: Subtask[]): string {
  const amount = entry?.amount ?? 0;
  if (habit.tracking === "amount" && amount > 0) {
    const logged = [formatAmount(amount), habit.unit].filter(Boolean).join(" ");
    return cell.complete && !isWeekly(habit) ? `${logged}, completed` : `${logged} logged`;
  }
  if (isWeekly(habit) && subtasks.length > 0 && cell.label) {
    const names = subtasks
      .filter((subtask) => entry?.completed_subtasks.includes(subtask.id))
      .map((subtask) => subtask.name);
    return `${names.join(", ")} done`;
  }
  if (cell.complete) return "Completed";
  if (cell.label) return `${cell.label} subtasks done`;
  if (entry) return "Logged, not completed";
  return isWeekly(habit) ? "Nothing logged" : "Not completed";
}

function HabitCellBase({
  habit,
  subtasks,
  date,
  entry,
  mode,
  isToday,
  isFuture,
  isWeekend,
  offDay,
  weekResult,
  onOpen,
}: Props) {
  const color = habitColor(habit.color);
  const cell = cellState(habit, entry, subtasks);
  const pct = Math.round(cell.fraction * 100);
  const note = entry?.note?.trim() ?? "";
  const hasNote = Boolean(note);
  const photos = entry ? entryPhotoPaths(entry) : [];
  const hasPhoto = photos.length > 0;
  const detailed = mode === "detailed";
  // An amount habit ignores its subtasks, so it doesn't draw them either.
  const showSubtasks = habit.tracking !== "amount" && subtasks.length > 0 && Boolean(entry);

  const extras = [
    offDay && "not a scheduled day",
    hasPhoto && (photos.length === 1 ? "has a photo" : `has ${photos.length} photos`),
    hasNote && "has a note",
    weekResult &&
      (weekResult.complete
        ? "week complete"
        : `week at ${formatAmount(weekResult.done)} of ${formatAmount(weekResult.total)}`),
  ]
    .filter(Boolean)
    .join(", ");

  const shell = [
    "group relative flex w-full border-b border-r border-line transition-colors duration-150",
    detailed ? "flex-col items-stretch gap-1.5 p-1.5 text-left" : "h-[72px] items-center justify-center",
    (isWeekend || offDay) && cell.fraction === 0 && !isToday ? "bg-page" : "",
    offDay ? "habit-offday" : "",
    // A ring per cell stacks into a ladder of boxes. Rails on the left and
    // right edges instead, so the column reads as one continuous band.
    isToday
      ? "bg-accent-tint shadow-[inset_1px_0_0_var(--color-accent),inset_-1px_0_0_var(--color-accent)]"
      : "",
    isFuture && !entry ? "opacity-55" : "",
  ].join(" ");

  const mark =
    cell.kind === "check" ? (
      <CheckIcon className="anim-mark h-[18px] w-[18px]" style={{ color }} />
    ) : cell.kind === "label" ? (
      <span className="tabular text-[12px] font-semibold" style={{ color }}>
        {cell.label}
      </span>
    ) : cell.kind === "logged" ? (
      <span className="h-[7px] w-[7px] rounded-full bg-line-strong" aria-hidden="true" />
    ) : (
      <span
        className="h-[7px] w-[7px] rounded-full bg-transparent transition-colors duration-150 group-hover:bg-line-strong"
        aria-hidden="true"
      />
    );

  const dots = (hasPhoto || hasNote) && (
    <span className="flex items-center gap-[3px]" aria-hidden="true">
      {hasPhoto && (
        <span className="h-[4px] w-[4px] rounded-full" style={{ backgroundColor: color }} />
      )}
      {hasNote && (
        <span
          className="h-[4px] w-[4px] rounded-full opacity-45"
          style={{ backgroundColor: color }}
        />
      )}
    </span>
  );

  // A weekly habit's week result rides on its Sunday: a tick, or how far it got.
  const pill = weekResult && (
    <span
      className="tabular pointer-events-none absolute left-1/2 top-[4px] flex h-[15px] -translate-x-1/2 items-center rounded-full px-[4px] text-[10px] font-semibold leading-none"
      style={
        weekResult.complete
          ? { backgroundColor: color, color: "#fff" }
          : {
              backgroundColor: "var(--color-surface)",
              color,
              boxShadow: `inset 0 0 0 1px ${color}`,
            }
      }
      aria-hidden="true"
    >
      {weekResult.complete ? (
        <CheckIcon className="h-[11px] w-[11px]" />
      ) : (
        `${formatAmount(weekResult.done)}/${formatAmount(weekResult.total)}`
      )}
    </span>
  );

  return (
    <button
      type="button"
      onClick={() => onOpen(habit.id, date)}
      aria-label={`${habit.name}, ${formatLongDate(date)}. ${describe(habit, cell, entry, subtasks)}${
        extras ? `, ${extras}` : ""
      }.`}
      aria-pressed={cell.complete}
      className={shell}
      style={{ ["--habit-color" as string]: color }}
    >
      {/* Fill sits behind the content so the button keeps its own hover colour.
          Tones are mixed against the theme surface, so one hex works everywhere. */}
      <span
        className={`pointer-events-none absolute inset-0 transition-colors duration-150 ${
          cell.fraction >= 1
            ? "habit-fill-full habit-hover-full"
            : cell.fraction > 0
              ? "habit-hover-full"
              : "habit-hover-empty"
        }`}
        style={
          cell.fraction > 0 && cell.fraction < 1
            ? {
                background: `linear-gradient(to top,
                  color-mix(in srgb, var(--habit-color) 26%, var(--color-surface)) ${pct}%,
                  color-mix(in srgb, var(--habit-color) 9%, var(--color-surface)) ${pct}%)`,
              }
            : undefined
        }
        aria-hidden="true"
      />

      {detailed ? (
        <>
          <span className="relative flex min-h-[20px] items-center justify-between">
            {mark}
            {dots}
          </span>

          {hasPhoto && (
            // The cell shows the first photo and says how many more there are;
            // the whole set is one click away in the entry.
            <span className="relative block overflow-hidden rounded-xs border border-line/70 bg-sunken">
              <EntryPhoto
                path={photos[0]}
                alt={`${habit.name} on ${formatLongDate(date)}`}
                className="h-[68px] w-full"
              />
              {photos.length > 1 && (
                <span className="absolute bottom-[3px] right-[3px] rounded-full bg-[rgba(12,12,14,0.7)] px-1.5 py-[1px] text-[11px] font-medium text-white">
                  +{photos.length - 1}
                </span>
              )}
            </span>
          )}

          {showSubtasks && (
            <span className="relative flex flex-wrap gap-1" aria-hidden="true">
              {subtasks.map((subtask) => {
                const done = (entry?.completed_subtasks ?? []).includes(subtask.id);
                return (
                  <span
                    key={subtask.id}
                    title={subtask.name}
                    className="h-[3px] flex-1 min-w-[10px] rounded-full"
                    style={{
                      backgroundColor: done
                        ? color
                        : `color-mix(in srgb, ${color} 28%, var(--color-surface))`,
                    }}
                  />
                );
              })}
            </span>
          )}

          {hasNote && (
            <NoteMarkdown
              text={note}
              compact
              className="relative line-clamp-4 text-[13px] leading-[1.45] text-ink-soft"
            />
          )}
        </>
      ) : (
        <>
          <span className="relative flex items-center justify-center">{mark}</span>
          {(hasPhoto || hasNote) && (
            <span className="absolute bottom-[5px] right-[5px]">{dots}</span>
          )}
        </>
      )}

      {pill}
    </button>
  );
}

export const HabitCell = memo(HabitCellBase);
```

- [ ] **Step 3: Point `DayTotalChart` at the schedule types and the due count**

In `src/components/calendar/DayTotalChart.tsx`, replace:

```tsx
import { useMemo } from "react";
import { dayOfMonth, type ISODate } from "@/lib/dates";
```

With:

```tsx
import { useMemo } from "react";
import { dayOfMonth, type ISODate } from "@/lib/dates";
import type { DayTotal } from "@/lib/schedule";
```

Replace:

```tsx
export type DaySegment = { habitId: string; color: string; share: number };
export type DayTotal = { fraction: number; done: number; segments: DaySegment[] };
```

With:

```tsx
export type { DaySegment, DayTotal } from "@/lib/schedule";
```

Replace:

```tsx
/**
 * One bar per day, stacked out of the habits that contributed to it, with a
 * line riding along the tops. Each habit's slice is worth 1/habits of the day,
 * scaled by how much of that habit got done, so the stack height is the day's
 * overall completion and each band shows who earned it.
 */
export function DayTotalChart({
  days,
  totals,
  habitCount,
  todayISO,
  height,
}: {
  days: ISODate[];
  totals: Record<string, DayTotal>;
  habitCount: number;
  todayISO: ISODate;
  height: number;
}) {
```

With:

```tsx
/**
 * One bar per day, stacked out of the habits that contributed to it, with a
 * line riding along the tops. Each habit due that day owns 1/due of it, scaled
 * by how much of that habit got done, so the stack height is the day's overall
 * completion and each band shows who earned it.
 */
export function DayTotalChart({
  days,
  totals,
  todayISO,
  height,
}: {
  days: ISODate[];
  totals: Record<string, DayTotal>;
  todayISO: ISODate;
  height: number;
}) {
```

Replace:

```tsx
          const { fraction = 0, done = 0, segments = [] } = totals[date] ?? {};
```

With:

```tsx
          const { fraction = 0, done = 0, due = 0, segments = [] } = totals[date] ?? {};
```

Replace:

```tsx
              title={`${dayOfMonth(date)}: ${pct}% — ${done} of ${habitCount} habits complete`}
```

With:

```tsx
              title={
                due === 0
                  ? `${dayOfMonth(date)}: no habits due`
                  : `${dayOfMonth(date)}: ${pct}% — ${done} of ${due} habits complete`
              }
```

- [ ] **Step 4: Update `CalendarGrid` imports**

In `src/components/calendar/CalendarGrid.tsx`, replace:

```tsx
import {
  dayOfMonth,
  daysBetween,
  formatMonthShort,
  isWeekend,
  monthKey,
  today,
  weekdayShort,
  type ISODate,
} from "@/lib/dates";
import { dayProgress } from "@/lib/progress";
import {
  DayTotalChart,
  MAX_CHART_HEIGHT,
  MIN_CHART_HEIGHT,
  TrendBadge,
  consistencyTrend,
  type DaySegment,
} from "./DayTotalChart";
import { habitColor } from "@/lib/colors";
import { useSettings } from "@/lib/store/settings";
```

With:

```tsx
import {
  dayOfMonth,
  daysBetween,
  formatMonthShort,
  isWeekend,
  monthKey,
  today,
  weekStart,
  weekdayShort,
  type ISODate,
} from "@/lib/dates";
import type { DayProgress } from "@/lib/progress";
import {
  dayTotal,
  habitSubtitle,
  isOffDay,
  isWeekly,
  weekProgress,
  weekdayIndex,
  type DayTotal,
} from "@/lib/schedule";
import {
  DayTotalChart,
  MAX_CHART_HEIGHT,
  MIN_CHART_HEIGHT,
  TrendBadge,
  consistencyTrend,
} from "./DayTotalChart";
import { useSettings } from "@/lib/store/settings";
```

- [ ] **Step 5: Compute day totals over due habits, and the weekly pills and subtitles**

In `src/components/calendar/CalendarGrid.tsx`, replace:

```tsx
  // How much of the whole day got done, averaged over every habit. A habit
  // that is half-finished contributes half, same as everywhere else.
  const dayTotals = useMemo(() => {
    const totals: Record<
      string,
      { fraction: number; done: number; segments: DaySegment[] }
    > = {};
    const share = habits.length ? 1 / habits.length : 0;

    for (const date of days) {
      let sum = 0;
      let done = 0;
      const segments: DaySegment[] = [];
      for (const habit of habits) {
        const progress = dayProgress(entryMap[habit.id]?.[date], subtasksByHabit[habit.id] ?? []);
        sum += progress.fraction;
        if (progress.complete) done += 1;
        // Each habit owns an equal slice of the day, scaled by how much of it
        // was done — so the stack shows who earned the height.
        if (progress.fraction > 0) {
          segments.push({
            habitId: habit.id,
            color: habitColor(habit.color),
            share: progress.fraction * share,
          });
        }
      }
      totals[date] = { fraction: habits.length ? sum / habits.length : 0, done, segments };
    }
    return totals;
  }, [days, habits, entryMap, subtasksByHabit]);
```

With:

```tsx
  // How much of each day got done, over the habits due that day. A habit that
  // is half-finished contributes half, same as everywhere else; weekly habits
  // are never due on one day, so they sit out of the chart.
  const dayTotals = useMemo(() => {
    const totals: Record<ISODate, DayTotal> = {};
    for (const date of days) totals[date] = dayTotal(habits, date, entryMap, subtasksByHabit);
    return totals;
  }, [days, habits, entryMap, subtasksByHabit]);

  // Weekly habits are scored by the week: a pill on the Sunday of every week
  // that has started, and this week's progress under the habit's name.
  const weekInfo = useMemo(() => {
    const pills: Record<string, Record<ISODate, DayProgress>> = {};
    const subtitles: Record<string, string | null> = {};
    for (const habit of habits) {
      if (!isWeekly(habit)) {
        subtitles[habit.id] = habitSubtitle(habit, null);
        continue;
      }
      const subtasks = subtasksByHabit[habit.id] ?? [];
      const lookup = (date: ISODate) => entryMap[habit.id]?.[date];
      subtitles[habit.id] = habitSubtitle(habit, weekProgress(habit, weekStart(todayISO), lookup, subtasks));
      const byDate: Record<ISODate, DayProgress> = {};
      for (const date of days) {
        const monday = weekStart(date);
        if (weekdayIndex(date) === 6 && monday <= todayISO) {
          byDate[date] = weekProgress(habit, monday, lookup, subtasks);
        }
      }
      pills[habit.id] = byDate;
    }
    return { pills, subtitles };
  }, [days, habits, entryMap, subtasksByHabit, todayISO]);
```

- [ ] **Step 6: Show the subtitle in the habit column and pass the new cell props**

Replace:

```tsx
              <span className="truncate text-[14.5px] font-medium text-ink" title={habit.name}>
                {habit.name}
              </span>
            </div>
            {days.map((date) => (
              <HabitCell
                key={date}
                habitId={habit.id}
                habitName={habit.name}
                colorKey={habit.color}
                subtasks={subtasksByHabit[habit.id] ?? []}
                date={date}
                entry={entryMap[habit.id]?.[date]}
                mode={mode}
                isToday={date === todayISO}
                isFuture={date > todayISO}
                isWeekend={isWeekend(date)}
                onOpen={onOpenCell}
              />
            ))}
```

With:

```tsx
              <span className="min-w-0">
                <span className="block truncate text-[14.5px] font-medium text-ink" title={habit.name}>
                  {habit.name}
                </span>
                {weekInfo.subtitles[habit.id] && (
                  <span className="tabular block truncate text-[12px] text-muted">
                    {weekInfo.subtitles[habit.id]}
                  </span>
                )}
              </span>
            </div>
            {days.map((date) => (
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
              />
            ))}
```

- [ ] **Step 7: Update the chart label and drop `habitCount`**

Replace:

```tsx
              <p className="text-[12px] text-muted">across {habits.length} habits</p>
```

With:

```tsx
              <p className="text-[12px] text-muted">of the habits due each day</p>
```

Replace:

```tsx
              totals={dayTotals}
              habitCount={habits.length}
              todayISO={todayISO}
```

With:

```tsx
              totals={dayTotals}
              todayISO={todayISO}
```

- [ ] **Step 8: Run the checks**

Run: `npx tsc --noEmit` — Expected: no output.
Run: `npm run lint` — Expected: `✔ No ESLint warnings or errors`
Run: `npm test` — Expected: `Test Files  4 passed (4)`.

- [ ] **Step 9: Commit**

```bash
git add src/components/calendar/HabitCell.tsx src/components/calendar/CalendarGrid.tsx \
  src/components/calendar/DayTotalChart.tsx src/app/globals.css
git commit -m "$(cat <<'EOF'
Show schedules in the grid: off days, weekly marks and week pills

Weekday habits hatch their off days. Weekly rows mark only days with
something done (a tick, the amount, or split initials), carry a week
pill on each started Sunday, and show this week's progress under the
name. The day-total chart divides each day over the habits due on it.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 7: `AmountInput`, the debounce hook, and amounts in the entry dialog

**Files:**
- Modify: `src/components/ui/icons.tsx` (add `MinusIcon`)
- Create: `src/components/entries/AmountInput.tsx`
- Modify: `src/components/entries/EntryDialog.tsx` (imports, state, save, amount section, weekly footnote)

**Interfaces:**
- Consumes (Task 2): `storedCompleted`, `formatAmount`, `isWeekly`.
- Produces:
  - `MinusIcon({ className?, style? })` in `src/components/ui/icons.tsx` — path `M4.5 10h11`
  - `AmountInput(props: { value: number; onChange: (value: number) => void; unit: string | null; label: string; step?: number; compact?: boolean }): JSX.Element` — − button, number input (`inputMode="decimal"`, `min 0`, `step "any"`, empty at 0), + button, unit text. Values clamp to ≥ 0 and round to 2 dp. Buttons are 44px (`h-11 w-11`), or 32px with `compact`.
  - `useDebouncedAmount(saved: number, commit: (value: number) => void, delay?: number): readonly [value: number, change: (value: number) => void]` — default delay 600 ms; flushes a pending value on unmount; follows `saved` while nothing is pending. (Phase 2 uses it; Phase 1 only defines it.)
  - `EntryDialog` saves `amount` for amount habits and `completed: storedCompleted(...)` for every habit.

- [ ] **Step 1: Add `MinusIcon`**

In `src/components/ui/icons.tsx`, append after the `PlusIcon` function:

```tsx

export function MinusIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M4.5 10h11" {...stroke} />
    </svg>
  );
}
```

- [ ] **Step 2: Create `AmountInput.tsx`**

Create `src/components/entries/AmountInput.tsx`:

```tsx
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MinusIcon, PlusIcon } from "@/components/ui/icons";

/** Never below zero, rounded to 2 dp: the only amounts the app stores. */
function clampAmount(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * − / number / + for an amount habit. The field is empty at 0 so the
 * placeholder shows, and a typed value replaces it outright.
 */
export function AmountInput({
  value,
  onChange,
  unit,
  label,
  step = 1,
  compact = false,
}: {
  value: number;
  onChange: (value: number) => void;
  unit: string | null;
  label: string;
  step?: number;
  compact?: boolean;
}) {
  const button = `flex shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink disabled:opacity-35 ${
    compact ? "h-8 w-8" : "h-11 w-11"
  }`;
  const icon = compact ? "h-[15px] w-[15px]" : "h-[18px] w-[18px]";

  return (
    <div className={`flex items-center ${compact ? "gap-1" : "gap-1.5"}`}>
      <button
        type="button"
        className={button}
        aria-label={`Decrease ${label}`}
        disabled={value <= 0}
        onClick={() => onChange(clampAmount(value - step))}
      >
        <MinusIcon className={icon} />
      </button>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        value={value === 0 ? "" : value}
        placeholder="0"
        aria-label={label}
        onChange={(event) => onChange(clampAmount(Number(event.target.value)))}
        className={`tabular rounded-sm border border-line-strong bg-surface text-center text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
          compact ? "h-8 w-[56px] text-[14px]" : "h-11 w-[72px] text-[16px] font-medium"
        }`}
      />
      <button
        type="button"
        className={button}
        aria-label={`Increase ${label}`}
        onClick={() => onChange(clampAmount(value + step))}
      >
        <PlusIcon className={icon} />
      </button>
      {unit && (
        <span className={`text-muted ${compact ? "text-[13px]" : "text-[14.5px]"}`}>{unit}</span>
      )}
    </div>
  );
}

/**
 * A local amount that saves itself after `delay` ms without a change, so five
 * taps on + send one write. A change still pending when the control goes away
 * is saved then, not lost. While nothing is pending, the value follows `saved`,
 * so an Undo or a save from elsewhere shows up here.
 */
export function useDebouncedAmount(
  saved: number,
  commit: (value: number) => void,
  delay = 600,
): readonly [value: number, change: (value: number) => void] {
  const [value, setValue] = useState(saved);
  const pending = useRef<{ timer: number; value: number } | null>(null);
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    if (!pending.current) setValue(saved);
  }, [saved]);

  const change = useCallback(
    (next: number) => {
      setValue(next);
      if (pending.current) window.clearTimeout(pending.current.timer);
      const timer = window.setTimeout(() => {
        pending.current = null;
        commitRef.current(next);
      }, delay);
      pending.current = { timer, value: next };
    },
    [delay],
  );

  useEffect(
    () => () => {
      const waiting = pending.current;
      if (!waiting) return;
      window.clearTimeout(waiting.timer);
      pending.current = null;
      commitRef.current(waiting.value);
    },
    [],
  );

  return [value, change] as const;
}
```

- [ ] **Step 3: Update `EntryDialog` imports and state**

In `src/components/entries/EntryDialog.tsx`, replace:

```tsx
import { derivedCompleted } from "@/lib/progress";
import { NotesEditor } from "./NotesEditor";
```

With:

```tsx
import { formatAmount, isWeekly, storedCompleted } from "@/lib/schedule";
import { AmountInput } from "./AmountInput";
import { NotesEditor } from "./NotesEditor";
```

Replace:

```tsx
  const [note, setNote] = useState(entry?.note ?? "");
```

With:

```tsx
  const [note, setNote] = useState(entry?.note ?? "");
  const [amount, setAmount] = useState(entry?.amount ?? 0);
```

Replace:

```tsx
  const hasSubtasks = subtasks.length > 0;
```

With:

```tsx
  const hasSubtasks = subtasks.length > 0;
  const isAmount = habit.tracking === "amount";
  const goal = [formatAmount(habit.target ?? 1), habit.unit].filter(Boolean).join(" ");
```

- [ ] **Step 4: Save the amount and the schedule-aware `completed` flag**

Replace:

```tsx
    const ok = await onSave({
      habit_id: habit.id,
      date,
      completed: derivedCompleted(doneSubtasks, subtasks, completed),
      completed_subtasks: doneSubtasks,
      note: trimmed ? trimmed : null,
      photo_paths: photos,
      subtask_photos: keptSubtaskPhotos,
      // Carried through untouched until the dialog can edit them.
      amount: entry?.amount ?? null,
      workout: entry?.workout ?? [],
    });
```

With:

```tsx
    // An amount habit stores its number. Any other habit keeps whatever an
    // earlier amount setting left on the entry, so switching back loses nothing.
    const savedAmount = isAmount ? (amount > 0 ? amount : null) : (entry?.amount ?? null);
    const ok = await onSave({
      habit_id: habit.id,
      date,
      completed: storedCompleted(
        habit,
        { completed, completed_subtasks: doneSubtasks, amount: savedAmount },
        subtasks,
      ),
      completed_subtasks: doneSubtasks,
      note: trimmed ? trimmed : null,
      photo_paths: photos,
      subtask_photos: keptSubtaskPhotos,
      amount: savedAmount,
      // The workout log isn't editable yet; carry it through untouched.
      workout: entry?.workout ?? [],
    });
```

- [ ] **Step 5: Render the amount section, and word the subtask footnote for weekly habits**

Replace:

```tsx
          {hasSubtasks ? (
            <section className="space-y-2">
```

With:

```tsx
          {isAmount ? (
            <section className="space-y-2.5">
              <div className="flex items-baseline justify-between">
                <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Amount
                </h3>
                {habit.target !== null && (
                  <p className="tabular text-[13.5px] text-muted">
                    {isWeekly(habit) ? "Week target" : "Target"}{" "}
                    <span className="font-semibold" style={{ color }}>
                      {goal}
                    </span>
                  </p>
                )}
              </div>
              <AmountInput
                value={amount}
                onChange={setAmount}
                unit={habit.unit}
                label={`${habit.name} amount`}
              />
              <p className="text-[13.5px] text-muted">
                {isWeekly(habit)
                  ? "Adds to this week's total."
                  : habit.target !== null && amount >= habit.target
                    ? "Target reached — this day counts as complete."
                    : "The day counts as complete once the amount reaches the target."}
              </p>
            </section>
          ) : hasSubtasks ? (
            <section className="space-y-2">
```

Replace:

```tsx
              <p className="text-[13.5px] text-muted">
                {allDone
                  ? "All subtasks done — this day counts as complete."
                  : "Each subtask is worth an equal share of the day."}
              </p>
```

With:

```tsx
              <p className="text-[13.5px] text-muted">
                {isWeekly(habit)
                  ? "Tick what you did today. The week is complete once each one has a tick."
                  : allDone
                    ? "All subtasks done — this day counts as complete."
                    : "Each subtask is worth an equal share of the day."}
              </p>
```

- [ ] **Step 6: Run the checks**

Run: `npx tsc --noEmit` — Expected: no output.
Run: `npm run lint` — Expected: `✔ No ESLint warnings or errors`
Run: `npm test` — Expected: `Test Files  4 passed (4)`.

- [ ] **Step 7: Commit**

```bash
git add src/components/ui/icons.tsx src/components/entries/AmountInput.tsx src/components/entries/EntryDialog.tsx
git commit -m "$(cat <<'EOF'
Log amounts in the entry dialog

An amount habit's dialog shows − / number / + against its target instead
of a toggle or subtasks. Every save now stores the completed flag that
fits the habit's schedule. useDebouncedAmount is ready for the quick
controls in the next phase.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: Consistency, Weekly and Journal score by schedule

**Files:**
- Modify: `src/components/consistency/ConsistencyView.tsx` (whole file)
- Modify: `src/components/weekly/WeeklyView.tsx` (whole file)
- Modify: `src/components/journal/JournalView.tsx` (imports, `JournalEntry`, two new helpers, grouping, card amount)

**Interfaces:**
- Consumes (Task 2): `cellState`, `dayProgressFor`, `formatAmount`, `isOffDay`, `isWeekly`, `weekProgress`, `weekdaysLabel`.
- Consumes (Task 3): `monthPercent`, `streaks`.
- Produces (in `src/components/journal/JournalView.tsx`):
  - `type JournalEntry = HabitEntry & { habitName: string; habitColor: string; habitImage: string | null; habitUnit: string | null; workoutLines: string[] }`
  - `toJournalEntry(entry: HabitEntry, habit: Habit): JournalEntry` — sets `workoutLines: []`, and `amount: null` unless the habit is an amount habit. Task 18 fills `workoutLines` here.
  - `amountText(entry: JournalEntry): string | null` — e.g. `"4 questions"`
- Produces (views): Consistency uses `monthPercent`/`streaks` ("3 week streak"), weekly strips by week, hatched off days. Weekly view has a final "Week" column.

- [ ] **Step 1: Replace `ConsistencyView.tsx`**

Replace the whole of `src/components/consistency/ConsistencyView.tsx` with:

```tsx
"use client";

import { useMemo } from "react";
import type { Habit, HabitEntry, Subtask } from "@/lib/data";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { habitColor } from "@/lib/colors";
import {
  dayOfMonth,
  formatMonth,
  formatShortDate,
  today,
  weekStart,
  type ISODate,
} from "@/lib/dates";
import {
  dayProgressFor,
  formatAmount,
  isOffDay,
  monthPercent,
  streaks,
  weekProgress,
  weekdaysLabel,
} from "@/lib/schedule";

/** "weekly · 4 subtasks", "Mon · Wed · Fri", "weekly · 15 questions". */
function habitDetail(habit: Habit, subtaskCount: number): string | null {
  const when =
    habit.schedule === "weekly"
      ? "weekly"
      : habit.schedule === "weekdays"
        ? weekdaysLabel(habit.weekdays)
        : null;
  const what =
    habit.tracking === "amount"
      ? habit.target !== null
        ? [formatAmount(habit.target), habit.unit].filter(Boolean).join(" ")
        : null
      : subtaskCount > 0
        ? `${subtaskCount} subtasks`
        : null;
  return [when, what].filter(Boolean).join(" · ") || null;
}

/** Strip fill: solid when done, a rising bar when part-done. */
function fillStyle(fraction: number, color: string): React.CSSProperties | undefined {
  const pct = Math.round(fraction * 100);
  if (fraction >= 1) return { backgroundColor: color };
  if (fraction > 0) {
    return { background: `linear-gradient(to top, ${color} ${pct}%, var(--color-line) ${pct}%)` };
  }
  return undefined;
}

export function ConsistencyView({
  habits,
  monthDaysISO,
  entries,
  subtasksByHabit,
  year,
  month,
}: {
  habits: Habit[];
  monthDaysISO: ISODate[];
  entries: HabitEntry[];
  subtasksByHabit: Record<string, Subtask[]>;
  year: number;
  month: number;
}) {
  const todayISO = today();

  const entriesByHabit = useMemo(() => {
    const map = new Map<string, Map<ISODate, HabitEntry>>();
    for (const entry of entries) {
      const inner = map.get(entry.habit_id) ?? new Map<ISODate, HabitEntry>();
      inner.set(entry.date, entry);
      map.set(entry.habit_id, inner);
    }
    return map;
  }, [entries]);

  // The month cut at Monday boundaries: one strip segment per week for weekly
  // habits, sized by how many of its days fall in this month.
  const monthWeeks = useMemo(() => {
    const weeks: { start: ISODate; days: number }[] = [];
    for (const date of monthDaysISO) {
      const start = weekStart(date);
      const last = weeks[weeks.length - 1];
      if (last && last.start === start) last.days += 1;
      else weeks.push({ start, days: 1 });
    }
    return weeks;
  }, [monthDaysISO]);

  const anySubtasks = habits.some(
    (h) => h.tracking !== "amount" && (subtasksByHabit[h.id] ?? []).length > 0,
  );
  const anyWeekly = habits.some((h) => h.schedule === "weekly");

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <p className="pb-5 text-[14px] leading-relaxed text-muted">
        Completion is measured against the scheduled days elapsed in {formatMonth(year, month)}.
        Streaks look at your whole history.
        {anySubtasks && " A part-finished day earns its fraction; a streak needs the whole day."}
        {anyWeekly &&
          " Weekly habits score each Monday–Sunday week, and a week that runs into the next month counts in both."}
      </p>

      <ul className="divide-y divide-line border-y border-line">
        {habits.map((habit) => {
          const color = habitColor(habit.color);
          const subtasks = subtasksByHabit[habit.id] ?? [];
          const byDate = entriesByHabit.get(habit.id) ?? new Map<ISODate, HabitEntry>();
          const lookup = (date: ISODate) => byDate.get(date);

          const percent = monthPercent(habit, monthDaysISO, lookup, subtasks, todayISO);
          const streak = streaks(habit, lookup, [...byDate.keys()], subtasks, todayISO);
          const detail = habitDetail(habit, subtasks.length);

          return (
            <li key={habit.id} className="py-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="flex items-center gap-2 text-[15.5px] font-medium text-ink">
                  <HabitBadge imagePath={habit.image_path} color={color} size={20} />
                  {habit.name}
                  {detail && (
                    <span className="text-[13px] font-normal text-muted">{detail}</span>
                  )}
                </h3>
                <p className="tabular text-[14px] text-muted">
                  <span className="font-semibold text-ink">{percent}%</span>
                  <span className="px-2 text-line-strong">·</span>
                  {streak.current} {streak.unit} streak
                  <span className="px-2 text-line-strong">·</span>
                  best {streak.best}
                </p>
              </div>

              <div
                className="mt-3 flex gap-[3px]"
                role="img"
                aria-label={`${habit.name}: ${percent}% complete in ${formatMonth(year, month)}`}
              >
                {habit.schedule === "weekly"
                  ? monthWeeks.map(({ start, days }) => {
                      const started = start <= todayISO;
                      const week = weekProgress(habit, start, lookup, subtasks);
                      return (
                        <span
                          key={start}
                          title={`Week of ${formatShortDate(start)} — ${
                            !started
                              ? "upcoming"
                              : week.complete
                                ? "complete"
                                : `${formatAmount(week.done)}/${formatAmount(week.total)}`
                          }`}
                          className={`h-6 rounded-[2px] ${
                            !started
                              ? "border border-dashed border-line-strong/60"
                              : week.fraction === 0
                                ? "bg-line"
                                : ""
                          }`}
                          style={{ flex: days, ...(started ? fillStyle(week.fraction, color) : undefined) }}
                        />
                      );
                    })
                  : monthDaysISO.map((date) => {
                      const { fraction } = dayProgressFor(habit, byDate.get(date), subtasks);
                      const isFuture = date > todayISO;
                      const off = isOffDay(habit, date);
                      const pct = Math.round(fraction * 100);
                      return (
                        <span
                          key={date}
                          title={`${dayOfMonth(date)} — ${
                            fraction >= 1
                              ? "completed"
                              : fraction > 0
                                ? `${pct}%`
                                : off
                                  ? "not scheduled"
                                  : isFuture
                                    ? "upcoming"
                                    : "missed"
                          }`}
                          className={`h-6 flex-1 rounded-[2px] ${
                            fraction === 0 && off
                              ? "habit-offday bg-sunken"
                              : fraction === 0 && isFuture
                                ? "border border-dashed border-line-strong/60"
                                : fraction === 0
                                  ? "bg-line"
                                  : ""
                          }`}
                          style={fillStyle(fraction, color)}
                        />
                      );
                    })}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
```

- [ ] **Step 2: Give `JournalView` the amount, the unit and the entry builder**

In `src/components/journal/JournalView.tsx`, replace:

```tsx
import { entryPhotoPaths, type Habit, type HabitEntry } from "@/lib/data";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { formatLongDate, type ISODate } from "@/lib/dates";

export type JournalEntry = HabitEntry & {
  habitName: string;
  habitColor: string;
  habitImage: string | null;
};

/** An entry worth reading has something to read: a note or a photo. */
export function hasContent(entry: HabitEntry): boolean {
  return Boolean(entry.note?.trim()) || entryPhotoPaths(entry).length > 0;
}
```

With:

```tsx
import { entryPhotoPaths, type Habit, type HabitEntry } from "@/lib/data";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { habitColor } from "@/lib/colors";
import { formatLongDate, type ISODate } from "@/lib/dates";
import { formatAmount } from "@/lib/schedule";

export type JournalEntry = HabitEntry & {
  habitName: string;
  habitColor: string;
  habitImage: string | null;
  /** What the habit counts in, e.g. "questions". */
  habitUnit: string | null;
  /** One summary line per split of a workout entry; empty until the workout log exists. */
  workoutLines: string[];
};

/** An entry worth reading has something to read: a note or a photo. */
export function hasContent(entry: HabitEntry): boolean {
  return Boolean(entry.note?.trim()) || entryPhotoPaths(entry).length > 0;
}

/** An entry as a card shows it: with its habit's name, colour, picture and unit. */
export function toJournalEntry(entry: HabitEntry, habit: Habit): JournalEntry {
  return {
    ...entry,
    // A number left from an earlier amount setting stays stored, but unseen.
    amount: habit.tracking === "amount" ? entry.amount : null,
    habitName: habit.name,
    habitColor: habit.color,
    habitImage: habit.image_path,
    habitUnit: habit.unit,
    workoutLines: [],
  };
}

/** "4 questions", or null when there is no amount to show. */
export function amountText(entry: JournalEntry): string | null {
  if (entry.amount === null || entry.amount <= 0) return null;
  return [formatAmount(entry.amount), entry.habitUnit].filter(Boolean).join(" ");
}
```

Replace:

```tsx
  const grouped = useMemo(() => {
    const names = new Map(habits.map((h) => [h.id, h.name]));
    const colors = new Map(habits.map((h) => [h.id, h.color as string]));
    const images = new Map(habits.map((h) => [h.id, h.image_path]));
    const relevant = entries
      .filter((entry) => hasContent(entry) || entry.completed)
      .filter((entry) => habitFilter === "all" || entry.habit_id === habitFilter)
      .filter((entry) => names.has(entry.habit_id))
      .sort((a, b) => b.date.localeCompare(a.date));

    // Written entries get a card. Bare completions collapse into one line so a
    // productive day doesn't bury the days that were actually written about.
    const byDate = new Map<ISODate, { written: JournalEntry[]; alsoDone: string[] }>();
    for (const entry of relevant) {
      const day = byDate.get(entry.date) ?? { written: [], alsoDone: [] };
      const habitName = names.get(entry.habit_id) ?? "";
      const habitColorKey = colors.get(entry.habit_id) ?? "";
      if (hasContent(entry)) {
        day.written.push({
          ...entry,
          habitName,
          habitColor: habitColorKey,
          habitImage: images.get(entry.habit_id) ?? null,
        });
      }
      else day.alsoDone.push(habitName);
      byDate.set(entry.date, day);
    }
    return [...byDate.entries()];
  }, [entries, habitFilter, habits]);
```

With:

```tsx
  const grouped = useMemo(() => {
    const byId = new Map(habits.map((h) => [h.id, h]));
    const relevant = entries
      .filter((entry) => hasContent(entry) || entry.completed)
      .filter((entry) => habitFilter === "all" || entry.habit_id === habitFilter)
      .sort((a, b) => b.date.localeCompare(a.date));

    // Written entries get a card. Bare completions collapse into one line so a
    // productive day doesn't bury the days that were actually written about.
    const byDate = new Map<ISODate, { written: JournalEntry[]; alsoDone: string[] }>();
    for (const entry of relevant) {
      const habit = byId.get(entry.habit_id);
      if (!habit) continue;
      const day = byDate.get(entry.date) ?? { written: [], alsoDone: [] };
      const item = toJournalEntry(entry, habit);
      if (hasContent(entry)) day.written.push(item);
      else {
        const amount = amountText(item);
        day.alsoDone.push(amount ? `${item.habitName} (${amount})` : item.habitName);
      }
      byDate.set(entry.date, day);
    }
    return [...byDate.entries()];
  }, [entries, habitFilter, habits]);
```

Replace (in `JournalCard`):

```tsx
  const photos = entryPhotoPaths(entry);
```

With:

```tsx
  const photos = entryPhotoPaths(entry);
  const amount = amountText(entry);
```

Replace (in `JournalCard`):

```tsx
        <span className="shrink-0 text-[13px] text-muted">
          {entry.completed ? "Completed" : "Logged"}
        </span>
      </div>
```

With:

```tsx
        <span className="shrink-0 text-[13px] text-muted">
          {entry.completed ? "Completed" : "Logged"}
        </span>
      </div>

      {amount && (
        <p
          className="tabular mt-1.5 text-[15px] font-semibold"
          style={{ color: habitColor(entry.habitColor) }}
        >
          {amount}
        </p>
      )}
```

- [ ] **Step 3: Replace `WeeklyView.tsx`**

Replace the whole of `src/components/weekly/WeeklyView.tsx` with:

```tsx
"use client";

import { useMemo } from "react";
import {
  JournalCard,
  hasContent,
  toJournalEntry,
  type JournalEntry,
} from "@/components/journal/JournalView";
import { CheckIcon } from "@/components/ui/icons";
import type { Habit, Subtask } from "@/lib/data";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { habitColor } from "@/lib/colors";
import type { EntryMap } from "@/lib/hooks/useHabitData";
import { formatLongDate, today, weekDays, weekdayShort, dayOfMonth, type ISODate } from "@/lib/dates";
import { cellState, formatAmount, isOffDay, isWeekly, weekProgress } from "@/lib/schedule";

export function WeeklyView({
  habits,
  weekStartISO,
  entryMap,
  subtasksByHabit,
  onOpenCell,
}: {
  habits: Habit[];
  weekStartISO: ISODate;
  entryMap: EntryMap;
  subtasksByHabit: Record<string, Subtask[]>;
  onOpenCell: (habitId: string, date: ISODate) => void;
}) {
  const days = useMemo(() => weekDays(weekStartISO), [weekStartISO]);
  const todayISO = today();

  const highlights = useMemo(() => {
    const rows: { date: ISODate; entries: JournalEntry[] }[] = [];
    for (const date of days) {
      const dayEntries: JournalEntry[] = [];
      for (const habit of habits) {
        const entry = entryMap[habit.id]?.[date];
        if (entry && hasContent(entry)) dayEntries.push(toJournalEntry(entry, habit));
      }
      if (dayEntries.length > 0) rows.push({ date, entries: dayEntries });
    }
    return rows;
  }, [days, entryMap, habits]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="overflow-x-auto quiet-scroll">
        <div
          className="grid min-w-[660px] overflow-hidden rounded-sm border border-line bg-surface"
          style={{
            gridTemplateColumns: "minmax(172px, 1.3fr) repeat(7, minmax(54px, 1fr)) minmax(64px, 0.9fr)",
          }}
        >
          <div className="border-b border-r border-line px-4 py-2.5 text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">
            Habit
          </div>
          {days.map((date) => (
            <div
              key={date}
              className={`flex flex-col items-center justify-center border-b border-r border-line py-2 ${
                date === todayISO ? "bg-accent-tint" : ""
              }`}
            >
              <span className="text-[11px] uppercase tracking-[0.06em] text-muted">
                {weekdayShort(date)}
              </span>
              <span
                className={`tabular text-[14px] ${
                  date === todayISO ? "font-semibold text-accent-strong" : "text-ink-soft"
                }`}
              >
                {dayOfMonth(date)}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-center border-b border-line py-2 text-[11px] uppercase tracking-[0.06em] text-muted">
            Week
          </div>

          {habits.map((habit) => {
            const color = habitColor(habit.color);
            const subtasks = subtasksByHabit[habit.id] ?? [];
            const weekly = isWeekly(habit);
            // Weekly habits are scored here, in the last column; their days only
            // show what was done, never a miss.
            const week = weekly
              ? weekProgress(habit, weekStartISO, (date) => entryMap[habit.id]?.[date], subtasks)
              : null;

            return (
              <div key={habit.id} className="contents">
                <div className="flex items-center gap-2 border-b border-r border-line px-4 py-2">
                  <HabitBadge imagePath={habit.image_path} color={habit.color} size={20} />
                  <span className="truncate text-[14.5px] font-medium text-ink">{habit.name}</span>
                </div>
                {days.map((date) => {
                  const entry = entryMap[habit.id]?.[date];
                  const cell = cellState(habit, entry, subtasks);
                  const off = isOffDay(habit, date);
                  const pct = Math.round(cell.fraction * 100);
                  const logged =
                    cell.label && habit.tracking === "amount"
                      ? [cell.label, habit.unit].filter(Boolean).join(" ")
                      : cell.label;
                  const state = logged
                    ? `${logged} logged`
                    : cell.complete
                      ? "Completed"
                      : entry
                        ? "Logged, not completed"
                        : weekly
                          ? "Nothing logged"
                          : "Not completed";
                  return (
                    <button
                      key={date}
                      type="button"
                      onClick={() => onOpenCell(habit.id, date)}
                      aria-label={`${habit.name}, ${formatLongDate(date)}. ${state}${
                        off ? ", not a scheduled day" : ""
                      }.`}
                      aria-pressed={cell.complete}
                      className={`relative flex h-12 items-center justify-center border-b border-r border-line transition-colors duration-150 hover:bg-sunken ${
                        off ? "habit-offday" : ""
                      }`}
                      style={
                        cell.fraction >= 1
                          ? { backgroundColor: `color-mix(in srgb, ${color} 26%, var(--color-surface))` }
                          : cell.fraction > 0
                            ? {
                                background: `linear-gradient(to top, color-mix(in srgb, ${color} 26%, var(--color-surface)) ${pct}%, color-mix(in srgb, ${color} 9%, var(--color-surface)) ${pct}%)`,
                              }
                            : undefined
                      }
                    >
                      {cell.kind === "check" ? (
                        <CheckIcon className="h-[18px] w-[18px]" style={{ color }} />
                      ) : cell.kind === "label" ? (
                        <span className="tabular text-[12.5px] font-semibold" style={{ color }}>
                          {cell.label}
                        </span>
                      ) : cell.kind === "empty" && (weekly || off) ? null : (
                        <span
                          className="h-[7px] w-[7px] rounded-full bg-line-strong/70"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
                <div
                  className="flex h-12 items-center justify-center gap-1 border-b border-line px-2"
                  title={
                    week
                      ? week.complete
                        ? "Week complete"
                        : `${formatAmount(week.done)} of ${formatAmount(week.total)} this week`
                      : undefined
                  }
                >
                  {week && (
                    <>
                      <span className="tabular text-[13px] font-semibold" style={{ color }}>
                        {formatAmount(week.done)}/{formatAmount(week.total)}
                      </span>
                      {week.complete && (
                        <CheckIcon className="h-[15px] w-[15px]" style={{ color }} />
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <section className="mt-9">
        <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">
          This week
        </h3>
        {highlights.length === 0 ? (
          <p className="mt-3 rounded-sm border border-dashed border-line-strong px-5 py-8 text-center text-[15px] text-muted">
            No photos or notes this week yet.
          </p>
        ) : (
          <ol className="mt-4 space-y-7">
            {highlights.map(({ date, entries }) => (
              <li key={date}>
                <h4 className="pb-2 text-[15px] font-semibold tracking-[-0.01em] text-ink">
                  {formatLongDate(date)}
                </h4>
                <ul className="grid gap-3 border-l border-line pl-4 sm:grid-cols-2">
                  {entries.map((entry) => (
                    <li key={entry.id}>
                      <JournalCard entry={entry} onOpen={onOpenCell} compact />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

export { hasContent };
```

- [ ] **Step 4: Run the checks**

Run: `npx tsc --noEmit` — Expected: no output.
Run: `npm run lint` — Expected: `✔ No ESLint warnings or errors`
Run: `npm test` — Expected: `Test Files  4 passed (4)`.

- [ ] **Step 5: Commit**

```bash
git add src/components/consistency/ConsistencyView.tsx src/components/weekly/WeeklyView.tsx \
  src/components/journal/JournalView.tsx
git commit -m "$(cat <<'EOF'
Score Consistency, Weekly and Journal by schedule

Consistency averages scheduled days or weeks, counts streaks in days or
weeks, and draws weekly habits as one segment per week. The weekly view
hatches off days and adds a Week column with done/total. Journal and
weekly cards show an amount as "4 questions".

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 9: Demo data for the new schedules, and the Phase 1 checkpoint

**Files:**
- Modify: `src/lib/seed.ts` (whole file)

**Interfaces:**
- Consumes (Task 2): `storedCompleted`, `weekdayIndex`.
- Consumes (Task 4): `store.createHabit(name, color, imagePath, settings?)`.
- Produces: `seedDemoData(days = 38)` creates seven habits:
  - **Gym** — weekly + workout, splits Chest/Back/Legs/Shoulders, one split per gym day in that order
  - **Read** — daily amount, target 20 "pages"
  - **DSA** — weekly amount, target 15 "questions", 1–4 a day
  - **Swim** — weekdays Mon/Wed/Fri, with the odd off-day Saturday swim
  - **Drink water** — daily, subtasks Morning/Afternoon/Evening bottle (part-finished days)
  - **Meditation**, **Sleep before 11 PM** — daily ticks

  Every entry carries `amount` and `workout: []`. Task 18 adds sets to the Gym branch.

- [ ] **Step 1: Replace `src/lib/seed.ts`**

Replace the whole file with:

```ts
/**
 * Development-only demo data, so the grid, journal, weekly, and consistency
 * views can be looked at with realistic content. Never exposed in production
 * builds — the entry point is guarded by NODE_ENV in the UI.
 */
import { store, type HabitSettings, type Subtask } from "@/lib/data";
import { COLOR_PRESETS } from "@/lib/colors";
import { addDays, today } from "@/lib/dates";
import { storedCompleted, weekdayIndex } from "@/lib/schedule";

const HABITS = ["Gym", "Read", "DSA", "Swim", "Drink water", "Meditation", "Sleep before 11 PM"];

// One habit per schedule and tracking type. Anything not listed is a daily tick.
const SETTINGS: Record<string, HabitSettings> = {
  // Four splits, each once a week, on whichever day suits.
  Gym: { schedule: "weekly", weekdays: [], tracking: "workout", target: null, unit: null },
  Read: { schedule: "daily", weekdays: [], tracking: "amount", target: 20, unit: "pages" },
  // A weekly total, done on whichever days suit.
  DSA: { schedule: "weekly", weekdays: [], tracking: "amount", target: 15, unit: "questions" },
  Swim: { schedule: "weekdays", weekdays: [0, 2, 4], tracking: "check", target: null, unit: null },
};

const SUBTASKS: Record<string, string[]> = {
  Gym: ["Chest", "Back", "Legs", "Shoulders"],
  // A daily habit with subtasks, so part-finished days show up in the grid.
  "Drink water": ["Morning bottle", "Afternoon bottle", "Evening bottle"],
};

// Rough weekly rhythms — how likely each habit is to get done, by weekday.
const CADENCE: Record<string, number[]> = {
  Gym: [0.85, 0.75, 0.3, 0.75, 0.55, 0.65, 0.2],
  Read: [0.7, 0.75, 0.6, 0.8, 0.5, 0.85, 0.9],
  DSA: [0.85, 0.8, 0.75, 0.8, 0.6, 0.35, 0.25],
  // Mon/Wed/Fri, plus the odd Saturday swim on a day it isn't due.
  Swim: [0.85, 0, 0.8, 0, 0.75, 0.2, 0],
  "Drink water": [0.95, 0.9, 0.95, 0.9, 0.85, 0.7, 0.75],
  Meditation: [0.6, 0.55, 0.6, 0.5, 0.45, 0.7, 0.8],
  "Sleep before 11 PM": [0.7, 0.65, 0.6, 0.55, 0.2, 0.25, 0.7],
};

const NOTES: Record<string, string[]> = {
  Gym: [
    "Chest day — bench finally moved past the plateau.",
    "Back: rows felt strong, pull-ups still grinding.",
    "Legs. Increased squat weight to 80kg.",
    "Short session, 25 minutes, but showed up.",
  ],
  Read: [
    "Finished 40 pages. The middle section drags.",
    "Read on the balcony before the heat set in.",
    "Two chapters. Took notes on the argument in ch. 7.",
  ],
  DSA: [
    "Two graph problems. Union-find finally clicked.",
    "Sliding window set. Got 3 of 4 without hints.",
    "Reviewed yesterday's mistakes instead of new problems.",
  ],
  Swim: ["40 lengths at a steady pace.", "Drills today — kick sets and catch-up stroke."],
  Meditation: ["Ten minutes, mostly restless.", "Twenty minutes. Much calmer afterwards."],
  "Drink water": ["Three full bottles.", "Kept the bottle on the desk — that's the whole trick."],
  "Sleep before 11 PM": ["Lights out at 10:40.", "Close — 11:10, but no screens after 10."],
};

/** A small generated image, so photo handling can be exercised without assets. */
function makePhoto(label: string, seed: number): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 420;
  const ctx = canvas.getContext("2d")!;
  const hue = (seed * 47) % 360;
  ctx.fillStyle = `hsl(${hue}, 24%, 82%)`;
  ctx.fillRect(0, 0, 640, 420);
  ctx.fillStyle = `hsl(${(hue + 40) % 360}, 30%, 62%)`;
  for (let i = 0; i < 5; i += 1) {
    ctx.fillRect(60 + i * 110, 420 - 60 - ((seed * (i + 3)) % 240), 70, 400);
  }
  ctx.fillStyle = "rgba(35,30,26,0.75)";
  ctx.font = "600 28px system-ui, sans-serif";
  ctx.fillText(label, 40, 62);
  return new Promise((resolve) =>
    canvas.toBlob(
      (blob) => resolve(new File([blob!], `${label.toLowerCase().replace(/\W+/g, "-")}.jpg`, { type: "image/jpeg" })),
      "image/jpeg",
      0.82,
    ),
  );
}

// Deterministic pseudo-random so a reseed looks the same.
function rand(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export async function seedDemoData(days = 38) {
  const habits = await Promise.all(
    HABITS.map((name, i) =>
      store.createHabit(name, COLOR_PRESETS[i % COLOR_PRESETS.length].hex, null, SETTINGS[name]),
    ),
  );

  const subtasksByHabit: Record<string, Subtask[]> = {};
  for (const habit of habits) {
    const created: Subtask[] = [];
    for (const name of SUBTASKS[habit.name] ?? []) created.push(await store.createSubtask(habit.id, name));
    subtasksByHabit[habit.id] = created;
  }
  const start = addDays(today(), -(days - 1));
  let photoBudget = 6;
  let seed = 1;
  // Gym splits already trained this week; the next gym day takes the first one left.
  let splitsDone = new Set<string>();

  for (let dayIndex = 0; dayIndex < days; dayIndex += 1) {
    const date = addDays(start, dayIndex);
    const weekday = weekdayIndex(date);
    if (weekday === 0) splitsDone = new Set();

    for (const habit of habits) {
      seed += 1;
      const chance = CADENCE[habit.name]?.[weekday] ?? 0.6;
      if (rand(seed) > chance) continue;

      const subtasks = subtasksByHabit[habit.id] ?? [];
      let doneSubtasks = subtasks.map((s) => s.id);
      let amount: number | null = null;

      if (habit.schedule === "weekly" && subtasks.length > 0) {
        // One split per gym day, in order, until the week has all four.
        const next = subtasks.find((s) => !splitsDone.has(s.id));
        if (!next) continue;
        splitsDone.add(next.id);
        doneSubtasks = [next.id];
      } else if (habit.tracking === "amount") {
        doneSubtasks = [];
        amount =
          habit.schedule === "weekly"
            ? 1 + Math.floor(rand(seed + 2.1) * 4) // a few questions toward the week
            : rand(seed + 2.1) < 0.7
              ? (habit.target ?? 1) // the day's pages, read in full
              : 5 + Math.floor(rand(seed + 2.3) * 12); // a short day
      } else if (subtasks.length > 0 && rand(seed + 1.4) < 0.35) {
        // Habits with subtasks land on a partial day now and then.
        const keep = 1 + Math.floor(rand(seed + 1.7) * (subtasks.length - 1));
        doneSubtasks = doneSubtasks.slice(0, keep);
      }

      const noteOptions = NOTES[habit.name] ?? [];
      const wantsNote = noteOptions.length > 0 && rand(seed + 0.3) < 0.28;
      const wantsPhoto = photoBudget > 0 && rand(seed + 0.6) < 0.06;

      let photoPath: string | null = null;
      if (wantsPhoto) {
        photoBudget -= 1;
        const file = await makePhoto(`${habit.name} · ${date}`, seed);
        photoPath = await store.uploadPhoto(file, habit.id, date);
      }

      await store.upsertEntry({
        habit_id: habit.id,
        date,
        completed: storedCompleted(
          habit,
          { completed: true, completed_subtasks: doneSubtasks, amount },
          subtasks,
        ),
        completed_subtasks: doneSubtasks,
        note: wantsNote ? noteOptions[Math.floor(rand(seed + 0.9) * noteOptions.length)] : null,
        photo_paths: photoPath ? [photoPath] : [],
        subtask_photos: {},
        amount,
        workout: [],
      });
    }
  }
}
```

- [ ] **Step 2: Run the checks**

Run: `npx tsc --noEmit` — Expected: no output.
Run: `npm run lint` — Expected: `✔ No ESLint warnings or errors`
Run: `npm test` — Expected: `Test Files  4 passed (4)`.

- [ ] **Step 3: Commit**

```bash
git add src/lib/seed.ts
git commit -m "$(cat <<'EOF'
Seed a weekly Gym, a weekly DSA total and a Mon/Wed/Fri swim

Demo data now covers every schedule and tracking type: Gym trains one
split per session, DSA adds a few questions a day toward 15, Read logs
pages against 20 a day, and Swim keeps Mon/Wed/Fri with the odd Saturday
off-day swim.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 4: Phase 1 checkpoint — full checks**

Run each command and confirm the expected result before you continue:

1. `npm test` — Expected: `Test Files  4 passed (4)` (`normalize`, `schedule`, `schedule.totals`, `schedule.settings`), `0 failed`.
2. `npx tsc --noEmit` — Expected: no output.
3. `npm run lint` — Expected: `✔ No ESLint warnings or errors`.
4. `npm run build` — Expected: `✓ Compiled successfully` and the route table. Run the build before the dev server, because both write `.next`.

- [ ] **Step 5: Phase 1 checkpoint — start the app in DEMO MODE**

Run (in the background, and keep it running for the walkthrough):

```bash
NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100
```

Expected: `Local: http://localhost:3100` and `Ready`. The empty variables override `.env`, so the app uses the localStorage store. Never run these checks against the real Supabase project.

- [ ] **Step 6: Phase 1 checkpoint — browser walkthrough at desktop width (1280px)**

Open `http://localhost:3100`. The page must show the amber "Demo mode — data is stored in this browser" banner. If it doesn't, stop: the server is talking to Supabase.

The dates below assume today is **Thu 17 Dec 2026**. On another day, read them relative to today.

1. **Old data still loads.** If this browser already holds a demo account from before this branch and you know its password, sign in to it first. Every habit shows as before (daily, single tick) and no error toast appears. Sign out.
2. **Fresh account and seed.** Click "Create one", enter `phase1@example.com` / `phase1-demo`, click "Create account", then click "Load demo data". The toast reads "Demo data loaded." and seven habit rows appear: Gym, Read, DSA, Swim, Drink water, Meditation, Sleep before 11 PM.
3. **Grid — Gym (weekly, splits).** Under "Gym" the label reads `n/4 this week`, with n the splits done Mon 14 – Thu 17. Gym cells show only letters (`C`, `B`, `L`, `S`) on gym days. Empty Gym days have no grey dot and no "missed" styling.
4. **Grid — week pills.** The Gym and DSA cells on **Sun 13 Dec** and earlier Sundays carry a pill: a solid ✓ when the week was complete, else `3/4` or `11/15`. **Sun 20 Dec** carries a pill too, because its week has started. **Sun 27 Dec** has no pill.
5. **Grid — DSA (weekly amount).** The label reads `n/15 questions`. DSA cells show numbers from 1 to 4, filled fully.
6. **Grid — Swim (Mon/Wed/Fri).** The label reads `Mon · Wed · Fri`. Tue, Thu, Sat and Sun cells are hatched with diagonal lines. A Saturday swim, if seeded, shows a ✓ on top of the hatching.
7. **Grid — Read (daily amount).** The label reads `20 pages a day`. Cells show `20` on a full fill, or a smaller number (5–16) on a part fill.
8. **Grid — Drink water.** Some cells show `1/3` or `2/3` over a part fill.
9. **Day-total chart.** The label column reads "Day total / of the habits due each day". Hover the bar for Thu 17: the tooltip reads `17: …% — x of 4 habits complete` (Read, Drink water, Meditation, Sleep). Hover Wed 16: `… of 5 habits complete` (Swim is due). No bar ever holds the Gym or DSA colour.
10. **Amount in the dialog (weekly).** Click today's DSA cell. The dialog shows an "AMOUNT" section with − / field / + and "Week target **15 questions**", and no Completed toggle. Click + three times (the field reads 3), then Save. The toast reads "Entry saved.", the cell shows `3` (or the old number + 3), and the DSA label and the Sun 20 pill both go up by 3.
11. **Amount in the dialog (daily).** Click today's Read cell. Type `20`. The help text reads "Target reached — this day counts as complete." Save. The cell shows `20` on a full fill, and today's chart bar grows.
12. **Weekly splits in the dialog.** Click today's Gym cell. The footnote reads "Tick what you did today. The week is complete once each one has a tick." Tick **Legs** and Save. The cell gains an `L` and the label count goes up by one (unless Legs was already done this week).
13. **Off-day log.** Click Swim on Thu 17 (hatched). Turn "Completed" on and Save. The cell shows a ✓ over the hatching. The Thu 17 chart tooltip still says `of 4 habits`.
14. **Detailed mode.** Switch to "Detailed". Gym cells show their letter and the four split bars. Read cells show no subtask bars. Switch back to "Compact".
15. **Consistency.** Click "Consistency". The intro ends with the sentence about Monday–Sunday weeks. The Gym row reads `…% · n week streak · best m`, and its strip has five segments for December: the weeks of Nov 30, Dec 7 and Dec 14 are filled to their fraction, and the weeks of Dec 21 and Dec 28 are dashed. Swim's strip hatches Tue/Thu/Sat/Sun. Read's detail reads `20 pages`, and Swim's reads `Mon · Wed · Fri`.
16. **Weekly.** Click "Weekly". The last column is headed "WEEK". Gym shows `n/4` and DSA shows `n/15`, each with a ✓ when complete. Daily rows leave that column blank. Swim's Tue/Thu cells are hatched, and empty DSA days have no dot.
17. **Journal.** Click "Journal". A day where DSA had no note lists it as `DSA (3 questions)` in the "Completed:" line. A Read card with a note shows `20 pages` in Read's colour under the habit name.
18. **Manage habits — the header and the summaries.** Click "Habits". The header line reads "A habit is daily, weekly, or due on set days." Each row's toggle reads, for example, `Weekly · 4 subtasks` (Gym), `Weekly · 15 questions` (DSA), `Mon · Wed · Fri · Tick` (Swim), `Daily · 20 pages` (Read).
19. **Manage habits — editing Swim.** Expand Swim. Under "SCHEDULE", "Days" is selected and Mon, Wed and Fri are pressed. "Save settings" is disabled. Press **Tue** and the button enables. Click it: the Swim label in the grid behind the drawer becomes `Mon · Tue · Wed · Fri`. Now un-press every day: the text turns red, reads "Pick at least one day.", and "Save settings" is disabled. Press Tue again and save, to leave Swim as `Mon · Tue · Wed · Fri`.
20. **Manage habits — amount hides subtasks.** Expand DSA. There is no "SUBTASKS" section. Expand Gym. "SUBTASKS" lists Chest, Back, Legs, Shoulders, with "The week is done once each of the 4 has a tick on some day."
21. **Manage habits — a new weekly habit.** In the add form, type `Stretch`, click **Weekly** (Tick stays selected), and set "Times per week" to `9`. The red line reads "Times per week must be 1 to 7." and Add is disabled. Change it to `3` and click Add. A Stretch row appears with the label `0/3 this week`.
22. **Manage habits — a new amount habit.** Type `Pushups`, click **Amount**. The red line reads "Set a target above 0." Enter `50` under "Per day" and `reps` under "Unit", then Add. The Pushups row reads `50 reps a day`.
23. **Persistence.** Reload the page. Every change above is still there.

- [ ] **Step 7: Phase 1 checkpoint — phone width (390px)**

In DevTools, turn on the device toolbar at 390 × 844 and reload.

1. Open "Habits". The add form's two segmented controls wrap onto separate lines. Nothing scrolls sideways inside the drawer.
2. Expand Swim. The seven day buttons wrap onto two lines, and each is at least 44px wide.
3. Close the drawer. In the grid, the habit column shows names and subtitles truncated with an ellipsis, not overflowing into the day cells.

- [ ] **Step 8: Phase 1 checkpoint — wrap up**

1. Stop the dev server (Ctrl+C, or kill the background process).
2. If any walkthrough step failed, fix the cause, re-run Step 4, and commit the fix with a message that names it (for example `Keep the week pill clear of the cell's mark`).
3. Run `git status`. Expected: `nothing to commit, working tree clean`.

---

## Phase 2: Quick ticks

This phase makes ticking a habit a one-tap action. A pure module, `src/lib/quick.ts`,
turns a tap (toggle, subtask, amount) into the next entry draft, or into "delete the
entry" when nothing is left worth keeping. The hook saves that draft optimistically
and hands back the previous snapshot, and every quick change raises a toast with
**Undo** for 5 s. At the end of the phase the app opens on a new **Today** tab (or on
the last tab used, which is now persisted), the header steps one day at a time in that
tab, and the grid ticks a plain habit in one tap. Habits with subtasks, amounts or a
workout open a small `QuickPopover` instead. A ⤢ corner button (or a 500 ms long-press
on touch) still opens the full entry dialog, and future cells still open the dialog.

Dates in this phase: today is **Thu 17 Dec 2026**. The week holding it runs
**Mon 14 Dec – Sun 20 Dec 2026**. (The spec's dry run calls 15 Dec a Monday. It is a
Tuesday, so every example here uses Mon 14 Dec.)

---

### Task 10: Quick-change logic, `quickSave` / `restoreEntry`, and the Undo toast

**Files:**
- Create: `src/lib/quick.ts`
- Test: `src/lib/quick.test.ts`
- Modify: `src/lib/hooks/useHabitData.ts` (imports; a ref next to `loadedRanges`; `saveEntry` and `removeEntry`; two new callbacks after the `subtasksByHabit` memo; the returned object)
- Modify: `src/components/ui/Toast.tsx` (whole file)

**Interfaces:**
- Consumes:
  - `storedCompleted(habit: Habit, draft: Pick<EntryDraft, "completed" | "completed_subtasks" | "amount">, subtasks: Subtask[]): boolean` and `formatAmount(n: number): string` from `@/lib/schedule` (Task 2).
  - `HabitEntry` / `EntryDraft` with `amount: number | null; workout: WorkoutBlock[]`, `WorkoutBlock`, `DEFAULT_SETTINGS` from `@/lib/data/types` (Task 1).
  - Existing `useHabitData` internals: `saveEntry(draft: EntryDraft): Promise<boolean>`, `removeEntry(habitId: string, date: ISODate): Promise<boolean>`, `entryPhotoPaths(entry): string[]`.
- Produces:
  ```ts
  // src/lib/quick.ts
  export type QuickChange =
    | { kind: "toggle" }
    | { kind: "subtask"; id: string }
    | { kind: "amount"; value: number };
  export function emptyDraft(habitId: string, date: ISODate): EntryDraft;
  export function draftFromEntry(entry: HabitEntry): EntryDraft;
  export function isEmptyDraft(draft: EntryDraft, subtasks: Subtask[]): boolean;
  export function applyQuick(habit: Habit, date: ISODate, entry: HabitEntry | undefined, subtasks: Subtask[], change: QuickChange): EntryDraft | null;
  /** Contract addition: the toast text for a quick change, e.g. "Gym · Legs done". */
  export function describeQuick(habit: Habit, previous: HabitEntry | undefined, subtasks: Subtask[], change: QuickChange): string;

  // useHabitData
  quickSave(habit: Habit, date: ISODate, change: QuickChange): Promise<{ ok: boolean; previous: HabitEntry | undefined }>;
  restoreEntry(habitId: string, date: ISODate, snapshot: HabitEntry | undefined): Promise<void>;

  // src/components/ui/Toast.tsx
  export type ToastTone = "info" | "error" | "success";
  export type ToastAction = { label: string; onClick: () => void };
  notify(message: string, tone?: ToastTone, action?: ToastAction): void;
  ```

- [ ] **Step 1: Write the failing tests for the draft helpers**

Create `src/lib/quick.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  type Habit,
  type HabitEntry,
  type Subtask,
  type WorkoutBlock,
} from "@/lib/data/types";
import { draftFromEntry, emptyDraft, isEmptyDraft } from "./quick";

const STAMP = "2026-12-01T08:00:00.000Z";

function habit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "h-read",
    user_id: "u-1",
    name: "Read",
    position: 0,
    is_active: true,
    color: "#3B82F6",
    image_path: null,
    ...DEFAULT_SETTINGS,
    created_at: STAMP,
    updated_at: STAMP,
    ...overrides,
  };
}

function entry(overrides: Partial<HabitEntry> = {}): HabitEntry {
  return {
    id: "e-1",
    habit_id: "h-read",
    user_id: "u-1",
    date: "2026-12-17",
    completed: false,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout: [],
    created_at: STAMP,
    updated_at: STAMP,
    ...overrides,
  };
}

function subtask(id: string, name: string, position: number, habitId = "h-gym"): Subtask {
  return {
    id,
    habit_id: habitId,
    user_id: "u-1",
    name,
    position,
    image_path: null,
    created_at: STAMP,
    updated_at: STAMP,
  };
}

const read = habit();
const gym = habit({ id: "h-gym", name: "Gym", schedule: "weekly", tracking: "workout" });
const splits = [
  subtask("s-chest", "Chest", 0),
  subtask("s-back", "Back", 1),
  subtask("s-legs", "Legs", 2),
  subtask("s-shoulders", "Shoulders", 3),
];
const dsa = habit({
  id: "h-dsa",
  name: "DSA",
  schedule: "weekly",
  tracking: "amount",
  target: 15,
  unit: "questions",
});
const pages = habit({ id: "h-pages", name: "Pages", tracking: "amount", target: 20, unit: "pages" });
const bench: WorkoutBlock = {
  subtask_id: "s-chest",
  exercise_id: "x-bench",
  sets: [{ weight: 60, reps: 10 }],
};

describe("emptyDraft", () => {
  it("starts with nothing ticked, typed or attached", () => {
    expect(emptyDraft("h-read", "2026-12-17")).toEqual({
      habit_id: "h-read",
      date: "2026-12-17",
      completed: false,
      completed_subtasks: [],
      note: null,
      photo_paths: [],
      subtask_photos: {},
      amount: null,
      workout: [],
    });
  });
});

describe("draftFromEntry", () => {
  it("keeps the day's content and drops the row metadata", () => {
    const saved = entry({
      completed: true,
      note: "Chapter 4",
      photo_paths: ["u-1/h-read/2026-12-17-a.jpg"],
    });
    const draft = draftFromEntry(saved);
    expect(draft).toEqual({
      habit_id: "h-read",
      date: "2026-12-17",
      completed: true,
      completed_subtasks: [],
      note: "Chapter 4",
      photo_paths: ["u-1/h-read/2026-12-17-a.jpg"],
      subtask_photos: {},
      amount: null,
      workout: [],
    });
    expect(draft).not.toHaveProperty("id");
    expect(draft).not.toHaveProperty("user_id");
  });

  it("copies the arrays, so editing the draft never touches the stored entry", () => {
    const saved = entry({ habit_id: "h-gym", completed_subtasks: ["s-chest"] });
    const draft = draftFromEntry(saved);
    draft.completed_subtasks.push("s-back");
    expect(saved.completed_subtasks).toEqual(["s-chest"]);
  });
});

describe("isEmptyDraft", () => {
  const blank = emptyDraft("h-gym", "2026-12-14");

  it("is empty with nothing ticked, typed or attached", () => {
    expect(isEmptyDraft(blank, splits)).toBe(true);
    expect(isEmptyDraft({ ...blank, note: "   " }, splits)).toBe(true);
    expect(isEmptyDraft({ ...blank, amount: 0 }, splits)).toBe(true);
  });

  it("ignores ticks left over from a deleted split", () => {
    expect(isEmptyDraft({ ...blank, completed_subtasks: ["s-arms"] }, splits)).toBe(true);
  });

  it("keeps anything that was ticked, typed, logged or photographed", () => {
    expect(isEmptyDraft({ ...blank, completed: true }, splits)).toBe(false);
    expect(isEmptyDraft({ ...blank, completed_subtasks: ["s-chest"] }, splits)).toBe(false);
    expect(isEmptyDraft({ ...blank, amount: 4 }, splits)).toBe(false);
    expect(isEmptyDraft({ ...blank, workout: [bench] }, splits)).toBe(false);
    expect(isEmptyDraft({ ...blank, note: "Bench felt heavy" }, splits)).toBe(false);
    expect(isEmptyDraft({ ...blank, photo_paths: ["u-1/h-gym/2026-12-14-a.jpg"] }, splits)).toBe(
      false,
    );
  });

  it("counts a photo filed under a deleted split, so a delete never loses a photo", () => {
    expect(
      isEmptyDraft({ ...blank, subtask_photos: { "s-arms": "u-1/h-gym/2026-12-14-b.jpg" } }, splits),
    ).toBe(false);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/lib/quick.test.ts`
Expected: FAIL with `Failed to resolve import "./quick" from "src/lib/quick.test.ts"`.

- [ ] **Step 3: Write the draft helpers**

Create `src/lib/quick.ts`:

```ts
import type { EntryDraft, HabitEntry, Subtask } from "@/lib/data/types";
import type { ISODate } from "@/lib/dates";

/** What one tap in the Today view or the grid asks for. */
export type QuickChange =
  | { kind: "toggle" }
  | { kind: "subtask"; id: string }
  | { kind: "amount"; value: number };

export function emptyDraft(habitId: string, date: ISODate): EntryDraft {
  return {
    habit_id: habitId,
    date,
    completed: false,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout: [],
  };
}

/** The saved entry as a draft — only the columns an upsert writes, arrays copied. */
export function draftFromEntry(entry: HabitEntry): EntryDraft {
  return {
    habit_id: entry.habit_id,
    date: entry.date,
    completed: entry.completed,
    completed_subtasks: [...entry.completed_subtasks],
    note: entry.note,
    photo_paths: [...entry.photo_paths],
    subtask_photos: { ...entry.subtask_photos },
    amount: entry.amount,
    workout: entry.workout,
  };
}

/**
 * Nothing in the draft is worth a row. Ticks left over from a deleted subtask
 * don't count, but every photo does — even one filed under a deleted subtask —
 * because deleting the entry deletes every photo it points at.
 */
export function isEmptyDraft(draft: EntryDraft, subtasks: Subtask[]): boolean {
  const live = new Set(subtasks.map((s) => s.id));
  return (
    !draft.completed &&
    !draft.completed_subtasks.some((id) => live.has(id)) &&
    !((draft.amount ?? 0) > 0) &&
    draft.workout.length === 0 &&
    !draft.note?.trim() &&
    draft.photo_paths.length === 0 &&
    Object.keys(draft.subtask_photos).length === 0
  );
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/lib/quick.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Write the failing tests for `applyQuick` and `describeQuick`**

In `src/lib/quick.test.ts`, replace the import line

```ts
import { draftFromEntry, emptyDraft, isEmptyDraft } from "./quick";
```

with

```ts
import { applyQuick, describeQuick, draftFromEntry, emptyDraft, isEmptyDraft } from "./quick";
```

and append at the end of the file:

```ts
describe("applyQuick", () => {
  it("ticks a plain habit that has no entry yet", () => {
    expect(applyQuick(read, "2026-12-17", undefined, [], { kind: "toggle" })).toEqual({
      ...emptyDraft("h-read", "2026-12-17"),
      completed: true,
    });
  });

  it("deletes a bare tick when it is unticked", () => {
    const ticked = entry({ completed: true });
    expect(applyQuick(read, "2026-12-17", ticked, [], { kind: "toggle" })).toBeNull();
  });

  it("keeps the note and photos when a tick is undone", () => {
    const written = entry({
      completed: true,
      note: "Chapter 4",
      photo_paths: ["u-1/h-read/2026-12-17-a.jpg"],
    });
    expect(applyQuick(read, "2026-12-17", written, [], { kind: "toggle" })).toMatchObject({
      completed: false,
      note: "Chapter 4",
      photo_paths: ["u-1/h-read/2026-12-17-a.jpg"],
    });
  });

  it("never edits the stored entry in place", () => {
    const monday = entry({
      habit_id: "h-gym",
      date: "2026-12-14",
      completed: true,
      completed_subtasks: ["s-chest"],
    });
    applyQuick(gym, "2026-12-14", monday, splits, { kind: "subtask", id: "s-back" });
    expect(monday.completed_subtasks).toEqual(["s-chest"]);
  });

  it("marks a weekly workout day done when one split is ticked", () => {
    expect(
      applyQuick(gym, "2026-12-14", undefined, splits, { kind: "subtask", id: "s-chest" }),
    ).toMatchObject({ completed: true, completed_subtasks: ["s-chest"] });
  });

  it("deletes the day when its only split is unticked", () => {
    const monday = entry({
      habit_id: "h-gym",
      date: "2026-12-14",
      completed: true,
      completed_subtasks: ["s-chest"],
    });
    expect(
      applyQuick(gym, "2026-12-14", monday, splits, { kind: "subtask", id: "s-chest" }),
    ).toBeNull();
  });

  it("keeps a logged workout when its split is unticked", () => {
    const monday = entry({
      habit_id: "h-gym",
      date: "2026-12-14",
      completed: true,
      completed_subtasks: ["s-chest"],
      workout: [bench],
    });
    expect(
      applyQuick(gym, "2026-12-14", monday, splits, { kind: "subtask", id: "s-chest" }),
    ).toMatchObject({ completed: false, completed_subtasks: [], workout: [bench] });
  });

  it("needs every subtask before a daily habit counts as done", () => {
    const stretch = habit({ id: "h-stretch", name: "Stretch" });
    const parts = [
      subtask("p-warm", "Warm up", 0, "h-stretch"),
      subtask("p-hips", "Hips", 1, "h-stretch"),
      subtask("p-back", "Back", 2, "h-stretch"),
    ];
    const two = entry({ habit_id: "h-stretch", completed_subtasks: ["p-warm", "p-hips"] });
    expect(
      applyQuick(stretch, "2026-12-17", undefined, parts, { kind: "subtask", id: "p-warm" }),
    ).toMatchObject({ completed: false, completed_subtasks: ["p-warm"] });
    expect(
      applyQuick(stretch, "2026-12-17", two, parts, { kind: "subtask", id: "p-back" }),
    ).toMatchObject({ completed: true, completed_subtasks: ["p-warm", "p-hips", "p-back"] });
  });

  it("stores an amount and scores it against the weekly or the daily target", () => {
    expect(applyQuick(dsa, "2026-12-14", undefined, [], { kind: "amount", value: 4 })).toMatchObject(
      { amount: 4, completed: true },
    );
    expect(
      applyQuick(pages, "2026-12-17", undefined, [], { kind: "amount", value: 12 }),
    ).toMatchObject({ amount: 12, completed: false });
    expect(
      applyQuick(pages, "2026-12-17", undefined, [], { kind: "amount", value: 20 }),
    ).toMatchObject({ amount: 20, completed: true });
  });

  it("deletes the day when the amount goes back to 0 and nothing else is there", () => {
    const monday = entry({ habit_id: "h-dsa", date: "2026-12-14", completed: true, amount: 4 });
    expect(applyQuick(dsa, "2026-12-14", monday, [], { kind: "amount", value: 0 })).toBeNull();
  });

  it("clears the amount but keeps a note", () => {
    const monday = entry({
      habit_id: "h-dsa",
      date: "2026-12-14",
      completed: true,
      amount: 4,
      note: "Two graph problems",
    });
    expect(applyQuick(dsa, "2026-12-14", monday, [], { kind: "amount", value: 0 })).toMatchObject({
      amount: null,
      completed: false,
      note: "Two graph problems",
    });
  });
});

describe("describeQuick", () => {
  it("says what a plain tick did", () => {
    expect(describeQuick(read, undefined, [], { kind: "toggle" })).toBe("Read done");
    expect(describeQuick(read, entry({ completed: true }), [], { kind: "toggle" })).toBe(
      "Read unticked",
    );
  });

  it("names the split that changed", () => {
    expect(describeQuick(gym, undefined, splits, { kind: "subtask", id: "s-legs" })).toBe(
      "Gym · Legs done",
    );
    const monday = entry({ habit_id: "h-gym", date: "2026-12-14", completed_subtasks: ["s-chest"] });
    expect(describeQuick(gym, monday, splits, { kind: "subtask", id: "s-chest" })).toBe(
      "Gym · Chest unticked",
    );
  });

  it("prints the amount with its unit", () => {
    expect(describeQuick(dsa, undefined, [], { kind: "amount", value: 5 })).toBe(
      "DSA · 5 questions",
    );
    expect(
      describeQuick(dsa, entry({ habit_id: "h-dsa", amount: 5 }), [], { kind: "amount", value: 0 }),
    ).toBe("DSA · cleared");
    const water = habit({ id: "h-water", name: "Water", tracking: "amount", target: 3 });
    expect(describeQuick(water, undefined, [], { kind: "amount", value: 2.5 })).toBe("Water · 2.5");
  });
});
```

- [ ] **Step 6: Run the tests to verify the new ones fail**

Run: `npx vitest run src/lib/quick.test.ts`
Expected: FAIL — the 7 earlier tests pass; every `applyQuick` and `describeQuick` test fails with `TypeError: … applyQuick is not a function` (or `describeQuick is not a function`).

- [ ] **Step 7: Write `applyQuick` and `describeQuick`**

In `src/lib/quick.ts`, replace the two import lines at the top

```ts
import type { EntryDraft, HabitEntry, Subtask } from "@/lib/data/types";
import type { ISODate } from "@/lib/dates";
```

with

```ts
import type { EntryDraft, Habit, HabitEntry, Subtask } from "@/lib/data/types";
import type { ISODate } from "@/lib/dates";
import { formatAmount, storedCompleted } from "@/lib/schedule";
```

and append at the end of the file:

```ts
/**
 * The entry one tap leaves behind, or `null` when the tap emptied it and the
 * row should go. An untick only takes the tick away: the note, photos, amount
 * and workout stay. A row is only deleted once nothing at all is left, so no
 * grey "logged, not completed" dot is left behind in the grid.
 */
export function applyQuick(
  habit: Habit,
  date: ISODate,
  entry: HabitEntry | undefined,
  subtasks: Subtask[],
  change: QuickChange,
): EntryDraft | null {
  const next = entry ? draftFromEntry(entry) : emptyDraft(habit.id, date);

  if (change.kind === "toggle") {
    next.completed = !next.completed;
  } else if (change.kind === "subtask") {
    next.completed_subtasks = next.completed_subtasks.includes(change.id)
      ? next.completed_subtasks.filter((id) => id !== change.id)
      : [...next.completed_subtasks, change.id];
  } else {
    next.amount = change.value > 0 ? change.value : null;
  }

  next.completed = storedCompleted(habit, next, subtasks);
  return isEmptyDraft(next, subtasks) ? null : next;
}

/** Toast text for a quick change: "Read done", "Gym · Legs unticked", "DSA · 5 questions". */
export function describeQuick(
  habit: Habit,
  previous: HabitEntry | undefined,
  subtasks: Subtask[],
  change: QuickChange,
): string {
  if (change.kind === "toggle") {
    return `${habit.name} ${previous?.completed ? "unticked" : "done"}`;
  }
  if (change.kind === "subtask") {
    const name = subtasks.find((s) => s.id === change.id)?.name ?? "Subtask";
    const wasTicked = previous?.completed_subtasks.includes(change.id) ?? false;
    return `${habit.name} · ${name} ${wasTicked ? "unticked" : "done"}`;
  }
  if (change.value <= 0) return `${habit.name} · cleared`;
  return `${habit.name} · ${formatAmount(change.value)}${habit.unit ? ` ${habit.unit}` : ""}`;
}
```

- [ ] **Step 8: Run the tests to verify they pass**

Run: `npx vitest run src/lib/quick.test.ts`
Expected: PASS (21 tests).

- [ ] **Step 9: Read entries through a ref in `useHabitData`**

Why: `quickSave` must build on the latest entry, and a debounced amount commit can fire from a closure one render old. Also, `saveEntry` today depends on `entries`, so it gets a new identity on every save. Every callback built on it (`quickSave`, then `HabitTracker.handleQuick`, then the grid's `onActivate`) would also change on every save, and every memoised grid cell would re-render. A ref removes both problems.

In `src/lib/hooks/useHabitData.ts`, change the imports. Before:

```ts
import { nextColorForPosition } from "@/lib/colors";
import type { ISODate } from "@/lib/dates";
```

After:

```ts
import { nextColorForPosition } from "@/lib/colors";
import type { ISODate } from "@/lib/dates";
import { applyQuick, draftFromEntry, emptyDraft, type QuickChange } from "@/lib/quick";
```

Add the ref under the two existing refs. Before:

```ts
  const loadedAll = useRef(false);
  const loadedRanges = useRef(new Set<string>());
```

After:

```ts
  const loadedAll = useRef(false);
  const loadedRanges = useRef(new Set<string>());
  // Writes read the latest entries through this, so a callback made one render
  // ago still builds on what is on screen, and the callbacks stay stable.
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
```

Replace the whole `saveEntry` and `removeEntry` callbacks (from `const saveEntry = useCallback(` down to the `);` that closes `removeEntry`) with:

```ts
  const saveEntry = useCallback(
    async (draft: EntryDraft): Promise<boolean> => {
      const k = key(draft.habit_id, draft.date);
      const previous = entriesRef.current[k];
      const optimistic: HabitEntry = {
        id: previous?.id ?? `pending-${k}`,
        user_id: previous?.user_id ?? "",
        created_at: previous?.created_at ?? new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...draft,
      };
      setEntries((current) => ({ ...current, [k]: optimistic }));
      try {
        const saved = await store.upsertEntry(draft);
        setEntries((current) => ({ ...current, [k]: saved }));
        return true;
      } catch (error) {
        setEntries((current) => {
          const next = { ...current };
          if (previous) next[k] = previous;
          else delete next[k];
          return next;
        });
        onError(errorMessage(error, "Could not save the entry."));
        return false;
      }
    },
    [onError],
  );

  const removeEntry = useCallback(
    async (habitId: string, date: ISODate): Promise<boolean> => {
      const k = key(habitId, date);
      const previous = entriesRef.current[k];
      setEntries((current) => {
        const next = { ...current };
        delete next[k];
        return next;
      });
      try {
        if (previous) {
          await Promise.all(
            entryPhotoPaths(previous).map((path) => store.removePhoto(path).catch(() => {})),
          );
        }
        await store.deleteEntry(habitId, date);
        return true;
      } catch (error) {
        if (previous) setEntries((current) => ({ ...current, [k]: previous }));
        onError(errorMessage(error, "Could not delete the entry."));
        return false;
      }
    },
    [onError],
  );
```

The only changes from today are `entriesRef.current[k]` in place of `entries[k]`, and `[onError]` in place of `[entries, onError]`.

- [ ] **Step 10: Add `quickSave` and `restoreEntry`**

In the same file, insert this block right after the `subtasksByHabit` memo (after its closing `}, [subtasks]);`) and before `return {`:

```ts
  /**
   * One tap from the Today view or the grid. It resolves against the latest
   * entry, so quick taps build on each other, and returns the entry as it was
   * before, for Undo.
   */
  const quickSave = useCallback(
    async (
      habit: Habit,
      date: ISODate,
      change: QuickChange,
    ): Promise<{ ok: boolean; previous: HabitEntry | undefined }> => {
      const previous = entriesRef.current[key(habit.id, date)];
      const draft = applyQuick(habit, date, previous, subtasksByHabit[habit.id] ?? [], change);
      if (draft) return { ok: await saveEntry(draft), previous };
      if (!previous) return { ok: true, previous };
      // applyQuick only empties an entry that holds no photos, so this delete
      // never takes a photo with it.
      return { ok: await removeEntry(habit.id, date), previous };
    },
    [removeEntry, saveEntry, subtasksByHabit],
  );

  /** Undo for quickSave: put the snapshot back, or remove what the tap created. */
  const restoreEntry = useCallback(
    async (habitId: string, date: ISODate, snapshot: HabitEntry | undefined) => {
      if (snapshot) {
        await saveEntry(draftFromEntry(snapshot));
        return;
      }
      const current = entriesRef.current[key(habitId, date)];
      if (!current) return;
      // Photos added in the dialog since the tap stay. Only the tap is undone.
      if (entryPhotoPaths(current).length > 0) {
        await saveEntry({
          ...emptyDraft(habitId, date),
          photo_paths: current.photo_paths,
          subtask_photos: current.subtask_photos,
        });
        return;
      }
      await removeEntry(habitId, date);
    },
    [removeEntry, saveEntry],
  );
```

Then add both to the returned object. Before:

```ts
    saveEntry,
    removeEntry,
```

After:

```ts
    saveEntry,
    removeEntry,
    quickSave,
    restoreEntry,
```

- [ ] **Step 11: Give toasts an optional action button**

Replace the whole of `src/components/ui/Toast.tsx` with:

```tsx
"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

export type ToastTone = "info" | "error" | "success";
export type ToastAction = { label: string; onClick: () => void };
type Toast = { id: number; message: string; tone: ToastTone; action?: ToastAction };

const ToastContext = createContext<{
  notify: (message: string, tone?: ToastTone, action?: ToastAction) => void;
} | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

const toneStyles: Record<ToastTone, string> = {
  info: "border-line-strong bg-surface text-ink",
  success: "border-accent-soft bg-accent-tint text-accent-strong",
  error: "border-[#e8cfca] bg-[#fdf3f1] text-danger",
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastTone = "info", action?: ToastAction) => {
      const id = nextId.current++;
      setToasts((current) => [...current, { id, message, tone, action }]);
      // An Undo needs a moment longer to reach for than a plain notice.
      window.setTimeout(() => dismiss(id), action ? 5000 : 4500);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end sm:p-6"
        role="status"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`anim-rise pointer-events-auto flex max-w-sm items-center gap-3 rounded-md border px-3.5 py-2.5 text-[14px] shadow-[0_2px_10px_rgba(38,35,31,0.07)] ${toneStyles[toast.tone]}`}
          >
            <span>{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick();
                  dismiss(toast.id);
                }}
                className="-my-1 -mr-1.5 ml-auto shrink-0 rounded-sm px-2 py-1 text-[13.5px] font-semibold text-accent-strong transition-colors duration-150 hover:bg-sunken"
              >
                {toast.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
```

- [ ] **Step 12: Run the checks**

Run: `npm test`
Expected: PASS — every test file, including `src/lib/quick.test.ts` (21 tests).

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: `✔ No ESLint warnings or errors`.

- [ ] **Step 13: Commit**

```bash
git add src/lib/quick.ts src/lib/quick.test.ts src/lib/hooks/useHabitData.ts src/components/ui/Toast.tsx
git commit -m "$(cat <<'EOF'
Add quick-tick saves with undo to the data hook

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 11: Remember the tab, add the Today and Lifts tabs, step the header by day

**Files:**
- Modify: `src/lib/store/settings.ts` (state type, defaults, one import)
- Modify: `src/components/ui/ViewSwitcher.tsx` (whole file)
- Modify: `src/components/calendar/CalendarHeader.tsx` (props, the right-hand toolbar)
- Modify: `src/components/HabitTracker.tsx` (imports, view state, a day state, header labels, `step`, `goToToday`, the initial grid scroll, `CalendarHeader` props)

**Interfaces:**
- Consumes: nothing new from earlier tasks.
- Produces:
  ```ts
  // src/lib/store/settings.ts — persisted with the rest
  view: ViewKey;                       // default "today"
  setView: (view: ViewKey) => void;

  // src/components/ui/ViewSwitcher.tsx
  export const VIEWS = ["today", "grid", "journal", "weekly", "consistency", "lifts"] as const;
  export type ViewKey = (typeof VIEWS)[number];
  export function ViewSwitcher(props: { value: ViewKey; onChange: (view: ViewKey) => void; hidden?: readonly ViewKey[] });

  // src/components/calendar/CalendarHeader.tsx
  hiddenViews?: readonly ViewKey[];    // passed straight to ViewSwitcher

  // src/components/HabitTracker.tsx (module scope)
  const HIDDEN_VIEWS: readonly ViewKey[];  // ["today", "lifts"] here; Task 12 makes it ["lifts"]
  function visibleView(saved: ViewKey, hidden: readonly ViewKey[]): ViewKey;
  //   saved view when it exists and is not hidden, else the first visible view
  // HabitTracker state: dayISO: ISODate (the day the Today view shows)
  ```

The Today tab stays hidden in this task, because `TodayView` arrives in Task 12. `visibleView` falls back to the first visible tab, so the app still opens on Grid here. After Task 12 the same rule opens it on Today, and Task 20's "a saved `lifts` falls back to `today`" falls out of the same function.

- [ ] **Step 1: Persist the current view in the settings store**

In `src/lib/store/settings.ts`, add the import. Before:

```ts
import type { GridMode } from "@/components/calendar/HabitCell";
```

After:

```ts
import type { GridMode } from "@/components/calendar/HabitCell";
import type { ViewKey } from "@/components/ui/ViewSwitcher";
```

Extend the state type. Before:

```ts
  gridMode: GridMode;
  /** Height of the day-total chart; dragged by its top edge. */
  chartHeight: number;
  setTheme: (theme: ThemeKey) => void;
  setFont: (font: FontKey) => void;
  setGridMode: (mode: GridMode) => void;
  setChartHeight: (height: number) => void;
};
```

After:

```ts
  gridMode: GridMode;
  /** Height of the day-total chart; dragged by its top edge. */
  chartHeight: number;
  /** The tab the app opens on next time. */
  view: ViewKey;
  setTheme: (theme: ThemeKey) => void;
  setFont: (font: FontKey) => void;
  setGridMode: (mode: GridMode) => void;
  setChartHeight: (height: number) => void;
  setView: (view: ViewKey) => void;
};
```

Extend the defaults. Before:

```ts
      chartHeight: 172,
      setTheme: (theme) => set({ theme }),
      setFont: (font) => set({ font }),
      setGridMode: (gridMode) => set({ gridMode }),
      setChartHeight: (chartHeight) => set({ chartHeight }),
```

After:

```ts
      chartHeight: 172,
      view: "today",
      setTheme: (theme) => set({ theme }),
      setFont: (font) => set({ font }),
      setGridMode: (gridMode) => set({ gridMode }),
      setChartHeight: (chartHeight) => set({ chartHeight }),
      setView: (view) => set({ view }),
```

A browser that saved settings before this change has no `view` key. Zustand's `persist` merges the saved state over these defaults, so that browser gets `"today"`.

- [ ] **Step 2: Add the Today and Lifts tabs, and let callers hide tabs**

Replace the whole of `src/components/ui/ViewSwitcher.tsx` with:

```tsx
"use client";

export const VIEWS = ["today", "grid", "journal", "weekly", "consistency", "lifts"] as const;
export type ViewKey = (typeof VIEWS)[number];

const LABELS: Record<ViewKey, string> = {
  today: "Today",
  grid: "Grid",
  journal: "Journal",
  weekly: "Weekly",
  consistency: "Consistency",
  lifts: "Lifts",
};

export function ViewSwitcher({
  value,
  onChange,
  hidden = [],
}: {
  value: ViewKey;
  onChange: (view: ViewKey) => void;
  /** Tabs not on offer right now, e.g. Lifts before any habit tracks a workout. */
  hidden?: readonly ViewKey[];
}) {
  return (
    <div
      role="tablist"
      aria-label="View"
      className="inline-flex rounded-sm border border-line-strong bg-sunken p-0.5"
    >
      {VIEWS.filter((view) => !hidden.includes(view)).map((view) => {
        const active = view === value;
        return (
          <button
            key={view}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(view)}
            className={`rounded-xs px-2.5 py-1.5 text-[14px] font-medium transition-colors duration-150 sm:px-3 ${
              active
                ? "bg-surface text-ink shadow-[0_1px_2px_rgba(38,35,31,0.08)]"
                : "text-muted hover:text-ink"
            }`}
          >
            {LABELS[view]}
          </button>
        );
      })}
    </div>
  );
}
```

The tab padding drops to `px-2.5` below `sm`, so five tabs still fit at 390px.

- [ ] **Step 3: Pass hidden views through the header**

In `src/components/calendar/CalendarHeader.tsx`, add the prop to the destructuring. Before:

```tsx
export function CalendarHeader({
  view,
  onViewChange,
  periodLabel,
```

After:

```tsx
export function CalendarHeader({
  view,
  onViewChange,
  hiddenViews,
  periodLabel,
```

Add it to the props type. Before:

```tsx
  view: ViewKey;
  onViewChange: (view: ViewKey) => void;
  periodLabel: string | null;
```

After:

```tsx
  view: ViewKey;
  onViewChange: (view: ViewKey) => void;
  hiddenViews?: readonly ViewKey[];
  periodLabel: string | null;
```

Let the toolbar wrap and pass the prop on. Before:

```tsx
        <div className="ml-auto flex items-center gap-2">
          {gridMode && <GridModeSwitcher value={gridMode} onChange={onGridModeChange} />}
          <ViewSwitcher value={view} onChange={onViewChange} />
```

After:

```tsx
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {gridMode && <GridModeSwitcher value={gridMode} onChange={onGridModeChange} />}
          <ViewSwitcher value={view} onChange={onViewChange} hidden={hiddenViews} />
```

- [ ] **Step 4: Read the view from settings in `HabitTracker`**

In `src/components/HabitTracker.tsx`, change the `ViewSwitcher` import. Before:

```tsx
import type { ViewKey } from "@/components/ui/ViewSwitcher";
```

After:

```tsx
import { VIEWS, type ViewKey } from "@/components/ui/ViewSwitcher";
```

Add `formatLongDate` to the `@/lib/dates` import. Before:

```tsx
  daysBetween,
  formatMonth,
```

After:

```tsx
  daysBetween,
  formatLongDate,
  formatMonth,
```

Add the hidden list and the fallback helper under the existing constants. Before:

```tsx
const CHUNK = 60;
const MAX_DAYS = 900;
```

After:

```tsx
const CHUNK = 60;
const MAX_DAYS = 900;

// Tabs not on offer yet. A saved tab that is hidden, or no longer exists,
// falls back to the first tab that is on offer.
const HIDDEN_VIEWS: readonly ViewKey[] = ["today", "lifts"];

function visibleView(saved: ViewKey, hidden: readonly ViewKey[]): ViewKey {
  if (VIEWS.includes(saved) && !hidden.includes(saved)) return saved;
  return VIEWS.find((view) => !hidden.includes(view)) ?? "grid";
}
```

Replace the local view state. Before:

```tsx
  const { gridMode, setGridMode } = useSettings();

  const [view, setView] = useState<ViewKey>("grid");
  const [target, setTarget] = useState<EntryTarget | null>(null);
```

After:

```tsx
  const { gridMode, setGridMode, view: savedView, setView } = useSettings();
  const view = visibleView(savedView, HIDDEN_VIEWS);

  const [target, setTarget] = useState<EntryTarget | null>(null);
```

`HabitTracker` mounts only after the client-side session check, so reading persisted settings here cannot cause a hydration mismatch. `gridMode` already works this way.

- [ ] **Step 5: Add the selected day and step it in the Today view**

Add the day state under the week state. Before:

```tsx
  const [weekStartISO, setWeekStartISO] = useState(() => weekStart(today()));
```

After:

```tsx
  const [weekStartISO, setWeekStartISO] = useState(() => weekStart(today()));
  // The day the Today view shows; its header arrows step one day.
  const [dayISO, setDayISO] = useState<ISODate>(() => today());
```

Replace the header label block and the start of `step`. Before:

```tsx
  const isWeekly = view === "weekly";
  const isGridLike = view === "grid" || view === "consistency";
  const periodLabel =
    view === "journal"
      ? null
      : isWeekly
        ? formatWeekRange(weekStartISO)
        : formatMonth(anchorYear, anchorMonth);

  const step = (delta: -1 | 1) => {
    if (isWeekly) {
```

After:

```tsx
  const isDayView = view === "today";
  const isWeekly = view === "weekly";
  const isGridLike = view === "grid" || view === "consistency";
  const periodLabel =
    view === "journal"
      ? null
      : isDayView
        ? formatLongDate(dayISO)
        : isWeekly
          ? formatWeekRange(weekStartISO)
          : formatMonth(anchorYear, anchorMonth);

  const step = (delta: -1 | 1) => {
    if (isDayView) {
      setDayISO((current) => addDays(current, delta));
      return;
    }
    if (isWeekly) {
```

Reset the day in `goToToday`. Before:

```tsx
    const now = today();
    setWeekStartISO(weekStart(now));
```

After:

```tsx
    const now = today();
    setDayISO(now);
    setWeekStartISO(weekStart(now));
```

- [ ] **Step 6: Centre the grid on today each time it opens**

Why: today the grid centres on today once, on first load. With Today as the start tab, the grid is not mounted at first load, so that one-time scroll does nothing. The grid would then open at the left edge of its window, 60 days back. The same thing already happens on every return to the grid from another tab, because the grid remounts at `scrollLeft` 0.

Before:

```tsx
  // Land on the current month the first time the grid has something to show.
  const didInitialScroll = useRef(false);
  useEffect(() => {
    if (didInitialScroll.current || data.loading || data.habits.length === 0) return;
    didInitialScroll.current = true;
    requestAnimationFrame(() => gridApi.current?.scrollToDate(today(), "auto", "center"));
  }, [data.loading, data.habits.length]);
```

After:

```tsx
  // Land on today each time the grid opens with something to show. It remounts
  // at scrollLeft 0 whenever you come back to it from another tab.
  const didInitialScroll = useRef(false);
  useEffect(() => {
    if (view !== "grid") {
      didInitialScroll.current = false;
      return;
    }
    if (didInitialScroll.current || data.loading || data.habits.length === 0) return;
    didInitialScroll.current = true;
    requestAnimationFrame(() => gridApi.current?.scrollToDate(today(), "auto", "center"));
  }, [view, data.loading, data.habits.length]);
```

- [ ] **Step 7: Wire the header**

In the `CalendarHeader` JSX, add `hiddenViews` and the day labels. Before:

```tsx
        view={view}
        onViewChange={setView}
        periodLabel={periodLabel}
```

After:

```tsx
        view={view}
        onViewChange={setView}
        hiddenViews={HIDDEN_VIEWS}
        periodLabel={periodLabel}
```

Before:

```tsx
        prevLabel={isWeekly ? "Previous week" : "Previous month"}
        nextLabel={isWeekly ? "Next week" : "Next month"}
```

After:

```tsx
        prevLabel={isDayView ? "Previous day" : isWeekly ? "Previous week" : "Previous month"}
        nextLabel={isDayView ? "Next day" : isWeekly ? "Next week" : "Next month"}
```

- [ ] **Step 8: Run the checks**

Run: `npm test`
Expected: PASS (no test changes in this task).

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: `✔ No ESLint warnings or errors`.

- [ ] **Step 9: Check the remembered tab in demo mode**

Run: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100`

Open `http://localhost:3100`. If the sign-in panel shows, create a demo account (for example `demo@example.com` / `demo1234`). If there are no habits, click **Load demo data**.

1. The tabs read **Grid · Journal · Weekly · Consistency**. No Today tab and no Lifts tab show yet. The app opens on Grid.
2. The grid opens with today's column (TODAY, 17) in the middle of the day area.
3. Click **Journal**, then reload the page. The app opens on Journal.
4. Click **Grid**. Today's column is in the middle again, not at the left edge 60 days back.
5. Reload. The app opens on Grid.

Stop the dev server (Ctrl+C).

- [ ] **Step 10: Commit**

```bash
git add src/lib/store/settings.ts src/components/ui/ViewSwitcher.tsx src/components/calendar/CalendarHeader.tsx src/components/HabitTracker.tsx
git commit -m "$(cat <<'EOF'
Remember the last tab and let the header step by day

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 12: Today view with Undo toasts

**Files:**
- Create: `src/components/entries/QuickControls.tsx` (contract addition: the chip and the debounced amount shared by `TodayView` and `QuickPopover`)
- Create: `src/components/today/TodayView.tsx`
- Modify: `src/components/entries/EntryDialog.tsx` (the `EntryTarget` type only)
- Modify: `src/components/HabitTracker.tsx` (imports, `HIDDEN_VIEWS`, `openCell`, new `handleQuick`, the Today render branch)

**Interfaces:**
- Consumes:
  - `quickSave`, `restoreEntry` from `useHabitData`; `describeQuick`, `QuickChange` from `@/lib/quick`; `notify(message, tone?, action?)` (Task 10).
  - From `@/lib/schedule` (Tasks 2–3): `isDue(habit, date): boolean`, `isOffDay(habit, date): boolean`, `isWeekly(habit): boolean`, `dayProgressFor(habit, entry, subtasks): DayProgress`, `weekProgress(habit, weekStartISO, lookup, subtasks): DayProgress`, `firstDayTicked(weekStartISO, lookup, subtaskId): ISODate | null`, `habitSubtitle(habit, week: DayProgress | null): string | null`, `formatAmount(n): string`, `dayTotal(habits, date, entryMap, subtasksByHabit): DayTotal` with `DayTotal = { fraction; done; due; segments }`.
  - From `src/components/entries/AmountInput.tsx` (Task 7): `AmountInput({ value, onChange, unit, label, step?, compact? })` and `useDebouncedAmount(saved: number, commit: (value: number) => void, delay = 600): readonly [number, (value: number) => void]`.
  - `HIDDEN_VIEWS`, `visibleView`, `dayISO` in `HabitTracker` (Task 11).
- Produces:
  ```ts
  // src/components/entries/EntryDialog.tsx
  export type EntryTarget = { habit: Habit; date: ISODate; focus?: string };

  // src/components/HabitTracker.tsx
  openCell(habitId: string, date: ISODate, focus?: string): void;
  handleQuick(habit: Habit, date: ISODate, change: QuickChange): Promise<void>;  // passed as onQuick

  // src/components/entries/QuickControls.tsx
  export function QuickChip(props: { label: string; done: boolean; soft?: boolean; color: string; onToggle: () => void }): JSX.Element;
  export function QuickAmount(props: {
    habit: Habit; date: ISODate; entry: HabitEntry | undefined; unit: string | null;
    onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void; compact?: boolean;
  }): JSX.Element;   // key it on the date: unmounting flushes a pending value to its own day
  export function amountUnit(habit: Habit): string | null;   // "of 20 pages" (daily target) or the unit (weekly)

  // src/components/today/TodayView.tsx
  export function TodayView(props: {
    habits: Habit[]; dateISO: ISODate;
    entryMap: Record<string, Record<ISODate, HabitEntry>>;
    subtasksByHabit: Record<string, Subtask[]>;
    onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
    onOpen: (habitId: string, date: ISODate, focus?: string) => void;
  }): JSX.Element;
  ```

- [ ] **Step 1: Let an entry target name the block to scroll to**

In `src/components/entries/EntryDialog.tsx`, before:

```tsx
export type EntryTarget = { habit: Habit; date: ISODate };
```

After:

```tsx
/** `focus` names a workout block to scroll to: a subtask id, or "day". */
export type EntryTarget = { habit: Habit; date: ISODate; focus?: string };
```

Nothing reads `focus` yet. Task 17 scrolls the dialog to `#workout-${focus}`.

- [ ] **Step 2: Write the shared quick controls**

Create `src/components/entries/QuickControls.tsx`:

```tsx
"use client";

import { useRef } from "react";
import { CheckIcon } from "@/components/ui/icons";
import type { Habit, HabitEntry } from "@/lib/data";
import type { ISODate } from "@/lib/dates";
import type { QuickChange } from "@/lib/quick";
import { formatAmount } from "@/lib/schedule";
import { AmountInput, useDebouncedAmount } from "./AmountInput";

/** "of 20 pages" for a daily target. A weekly target is not a per-day goal, so just the unit. */
export function amountUnit(habit: Habit): string | null {
  if (habit.schedule === "weekly" || habit.target === null) return habit.unit;
  return `of ${formatAmount(habit.target)}${habit.unit ? ` ${habit.unit}` : ""}`;
}

/** A subtask (or a lone "Done") as a pill that saves on tap. */
export function QuickChip({
  label,
  done,
  soft = false,
  color,
  onToggle,
}: {
  label: string;
  /** Ticked on this day. */
  done: boolean;
  /** Done on another day this week: shown as done, but this day is still open. */
  soft?: boolean;
  color: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      onClick={onToggle}
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-[13.5px] font-medium transition-colors duration-150"
      style={
        done
          ? {
              borderColor: color,
              backgroundColor: `color-mix(in srgb, ${color} 16%, var(--color-surface))`,
              color: "var(--color-ink)",
            }
          : soft
            ? {
                borderColor: `color-mix(in srgb, ${color} 45%, var(--color-surface))`,
                backgroundColor: `color-mix(in srgb, ${color} 6%, var(--color-surface))`,
                color: "var(--color-ink-soft)",
              }
            : {
                borderColor: "var(--color-line-strong)",
                backgroundColor: "var(--color-surface)",
                color: "var(--color-ink-soft)",
              }
      }
    >
      {(done || soft) && <CheckIcon className="h-[14px] w-[14px] shrink-0" style={{ color }} />}
      {label}
    </button>
  );
}

/**
 * The day's amount, saved 600 ms after the last change, so five taps on + are
 * one write. Key it on the date: unmounting flushes a pending value to the day
 * it was typed for.
 */
export function QuickAmount({
  habit,
  date,
  entry,
  unit,
  onQuick,
  compact,
}: {
  habit: Habit;
  date: ISODate;
  entry: HabitEntry | undefined;
  unit: string | null;
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  compact?: boolean;
}) {
  const saved = entry?.amount ?? 0;
  const savedRef = useRef(saved);
  savedRef.current = saved;

  const [value, change] = useDebouncedAmount(saved, (next) => {
    // A + then a − inside the window lands where it started: nothing to save.
    if (next !== savedRef.current) onQuick(habit, date, { kind: "amount", value: next });
  });

  return (
    <AmountInput
      value={value}
      onChange={change}
      unit={unit}
      label={`${habit.name} amount`}
      compact={compact}
    />
  );
}
```

- [ ] **Step 3: Write the Today view**

Create `src/components/today/TodayView.tsx`:

```tsx
"use client";

import { useMemo, useState } from "react";
import { QuickAmount, QuickChip, amountUnit } from "@/components/entries/QuickControls";
import { CheckIcon, ChevronRightIcon } from "@/components/ui/icons";
import type { Habit, HabitEntry, Subtask } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { formatWeekRange, today, weekStart, weekdayShort, type ISODate } from "@/lib/dates";
import type { QuickChange } from "@/lib/quick";
import {
  dayProgressFor,
  dayTotal,
  firstDayTicked,
  formatAmount,
  habitSubtitle,
  isDue,
  isOffDay,
  isWeekly,
  weekProgress,
} from "@/lib/schedule";

type QuickHandler = (habit: Habit, date: ISODate, change: QuickChange) => void;
type OpenHandler = (habitId: string, date: ISODate, focus?: string) => void;

const HEADING = "text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted";
const CARD =
  "cursor-pointer rounded-sm border border-line bg-surface px-3.5 py-3 transition-colors duration-150 hover:border-line-strong";

/** A tap on the card itself opens the entry; a tap on one of its controls doesn't. */
function openFromCard(event: React.MouseEvent, open: () => void) {
  if ((event.target as HTMLElement).closest("button, input")) return;
  open();
}

/**
 * One day as a checklist: what is due, what this week still needs, and the
 * weekday habits that are off. Every control saves straight away.
 */
export function TodayView({
  habits,
  dateISO,
  entryMap,
  subtasksByHabit,
  onQuick,
  onOpen,
}: {
  habits: Habit[];
  dateISO: ISODate;
  entryMap: Record<string, Record<ISODate, HabitEntry>>;
  subtasksByHabit: Record<string, Subtask[]>;
  onQuick: QuickHandler;
  onOpen: OpenHandler;
}) {
  const [showOff, setShowOff] = useState(false);
  const isToday = dateISO === today();

  const { due, weekly, off } = useMemo(() => {
    const groups = { due: [] as Habit[], weekly: [] as Habit[], off: [] as Habit[] };
    for (const habit of habits) {
      if (isWeekly(habit)) groups.weekly.push(habit);
      else if (isDue(habit, dateISO)) groups.due.push(habit);
      else if (isOffDay(habit, dateISO)) groups.off.push(habit);
    }
    return groups;
  }, [habits, dateISO]);

  // The same number the day-total chart draws for this day.
  const total = useMemo(
    () => dayTotal(habits, dateISO, entryMap, subtasksByHabit),
    [habits, dateISO, entryMap, subtasksByHabit],
  );

  const dayCard = (habit: Habit, offDay: boolean) => (
    <DayCard
      key={habit.id}
      habit={habit}
      dateISO={dateISO}
      entry={entryMap[habit.id]?.[dateISO]}
      subtasks={subtasksByHabit[habit.id] ?? []}
      offDay={offDay}
      onQuick={onQuick}
      onOpen={onOpen}
    />
  );

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 sm:py-8">
      <section>
        <div className="flex items-baseline justify-between gap-4 pb-3">
          <h3 className={HEADING}>{isToday ? "Due today" : "Due this day"}</h3>
          <p className="tabular text-[14px] text-muted">
            {total.due === 0 ? (
              "Nothing due"
            ) : (
              <>
                {isToday ? "Today" : "Day"}{" "}
                <span className="font-semibold text-ink">
                  {total.done}/{total.due}
                </span>{" "}
                · {Math.round(total.fraction * 100)}%
              </>
            )}
          </p>
        </div>
        {due.length === 0 ? (
          <p className="rounded-sm border border-dashed border-line-strong px-5 py-6 text-center text-[14.5px] text-muted">
            Nothing is due {isToday ? "today" : "on this day"}.
          </p>
        ) : (
          <ul className="space-y-2.5">{due.map((habit) => dayCard(habit, false))}</ul>
        )}
      </section>

      {weekly.length > 0 && (
        <section className="mt-8">
          <div className="flex items-baseline justify-between gap-4 pb-3">
            <h3 className={HEADING}>This week</h3>
            <p className="text-[13px] text-muted">{formatWeekRange(weekStart(dateISO))}</p>
          </div>
          <ul className="space-y-2.5">
            {weekly.map((habit) => (
              <WeekCard
                key={habit.id}
                habit={habit}
                dateISO={dateISO}
                isToday={isToday}
                entries={entryMap[habit.id]}
                subtasks={subtasksByHabit[habit.id] ?? []}
                onQuick={onQuick}
                onOpen={onOpen}
              />
            ))}
          </ul>
        </section>
      )}

      {off.length > 0 && (
        <section className="mt-8">
          <button
            type="button"
            aria-expanded={showOff}
            onClick={() => setShowOff((value) => !value)}
            className={`flex items-center gap-1 transition-colors duration-150 hover:text-ink ${HEADING}`}
          >
            {isToday ? "Not today" : "Not this day"} ({off.length})
            <ChevronRightIcon
              className={`h-[14px] w-[14px] transition-transform duration-150 ${showOff ? "rotate-90" : ""}`}
            />
          </button>
          {showOff && (
            <ul className="mt-3 space-y-2.5">{off.map((habit) => dayCard(habit, true))}</ul>
          )}
        </section>
      )}
    </div>
  );
}

/** A daily or weekday habit on the selected day. */
function DayCard({
  habit,
  dateISO,
  entry,
  subtasks,
  offDay,
  onQuick,
  onOpen,
}: {
  habit: Habit;
  dateISO: ISODate;
  entry: HabitEntry | undefined;
  subtasks: Subtask[];
  /** A weekday habit on a day it isn't scheduled for: still loggable, shown quieter. */
  offDay: boolean;
  onQuick: QuickHandler;
  onOpen: OpenHandler;
}) {
  const color = habitColor(habit.color);
  const progress = dayProgressFor(habit, entry, subtasks);
  const amount = habit.tracking === "amount";
  const chips = !amount && subtasks.length > 0;
  const subtitle = habitSubtitle(habit, null);
  const ring = <TickRing fraction={progress.fraction} complete={progress.complete} color={color} />;

  return (
    <li
      onClick={(event) => openFromCard(event, () => onOpen(habit.id, dateISO))}
      className={`${CARD} ${offDay ? "opacity-70" : ""}`}
    >
      <div className="flex items-center gap-3">
        {amount || chips ? (
          ring
        ) : (
          <button
            type="button"
            role="checkbox"
            aria-checked={progress.complete}
            aria-label={`${habit.name} done`}
            onClick={() => onQuick(habit, dateISO, { kind: "toggle" })}
            className="shrink-0 rounded-full"
          >
            {ring}
          </button>
        )}
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onOpen(habit.id, dateISO)}
            className="block max-w-full truncate text-left text-[15px] font-medium text-ink hover:underline"
          >
            {habit.name}
          </button>
          {subtitle && <p className="truncate text-[13px] text-muted">{subtitle}</p>}
        </div>
      </div>

      {amount && (
        <div className="mt-2.5 pl-14">
          <QuickAmount
            key={dateISO}
            habit={habit}
            date={dateISO}
            entry={entry}
            unit={amountUnit(habit)}
            onQuick={onQuick}
          />
        </div>
      )}
      {chips && (
        <div className="mt-2.5 flex flex-wrap gap-1.5 pl-14">
          {subtasks.map((subtask) => (
            <QuickChip
              key={subtask.id}
              label={subtask.name}
              done={entry?.completed_subtasks.includes(subtask.id) ?? false}
              color={color}
              onToggle={() => onQuick(habit, dateISO, { kind: "subtask", id: subtask.id })}
            />
          ))}
        </div>
      )}
      <LogLinks habit={habit} dateISO={dateISO} entry={entry} subtasks={subtasks} onOpen={onOpen} />
    </li>
  );
}

/** A weekly habit: the week's progress, and what the selected day added to it. */
function WeekCard({
  habit,
  dateISO,
  isToday,
  entries,
  subtasks,
  onQuick,
  onOpen,
}: {
  habit: Habit;
  dateISO: ISODate;
  isToday: boolean;
  entries: Record<ISODate, HabitEntry> | undefined;
  subtasks: Subtask[];
  onQuick: QuickHandler;
  onOpen: OpenHandler;
}) {
  const color = habitColor(habit.color);
  const start = weekStart(dateISO);
  const lookup = (date: ISODate) => entries?.[date];
  const week = weekProgress(habit, start, lookup, subtasks);
  const entry = entries?.[dateISO];
  const amount = habit.tracking === "amount";
  const pct = Math.round(week.fraction * 100);
  const dayWord = isToday ? "today" : weekdayShort(dateISO);

  return (
    <li onClick={(event) => openFromCard(event, () => onOpen(habit.id, dateISO))} className={CARD}>
      <div className="flex items-baseline justify-between gap-3">
        <button
          type="button"
          onClick={() => onOpen(habit.id, dateISO)}
          className="min-w-0 truncate text-left text-[15px] font-medium text-ink hover:underline"
        >
          {habit.name}
        </button>
        <p className="tabular flex shrink-0 items-center gap-1 text-[13.5px] text-muted">
          {week.complete && <CheckIcon className="h-[15px] w-[15px]" style={{ color }} />}
          <span className="font-semibold" style={{ color }}>
            {formatAmount(week.done)}/{formatAmount(week.total)}
          </span>
          {amount && habit.unit && <span>{habit.unit}</span>}
        </p>
      </div>

      <div
        className="mt-2 h-1 w-full overflow-hidden rounded-full"
        style={{ backgroundColor: `color-mix(in srgb, ${color} 22%, var(--color-surface))` }}
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${habit.name} this week`}
      >
        <div
          className="h-full rounded-full transition-[width] duration-200"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {amount ? (
          <QuickAmount
            key={dateISO}
            habit={habit}
            date={dateISO}
            entry={entry}
            unit={`${habit.unit ?? ""} ${dayWord}`.trim()}
            onQuick={onQuick}
          />
        ) : subtasks.length > 0 ? (
          subtasks.map((subtask) => {
            const mine = entry?.completed_subtasks.includes(subtask.id) ?? false;
            // Ticked earlier (or later) this week: done, and the chip says when.
            const other = mine ? null : firstDayTicked(start, lookup, subtask.id);
            return (
              <QuickChip
                key={subtask.id}
                label={other ? `${subtask.name} · ${weekdayShort(other)}` : subtask.name}
                done={mine}
                soft={other !== null}
                color={color}
                onToggle={() => onQuick(habit, dateISO, { kind: "subtask", id: subtask.id })}
              />
            );
          })
        ) : (
          <QuickChip
            label={`Done ${dayWord}`}
            done={entry?.completed ?? false}
            color={color}
            onToggle={() => onQuick(habit, dateISO, { kind: "toggle" })}
          />
        )}
      </div>
      <LogLinks habit={habit} dateISO={dateISO} entry={entry} subtasks={subtasks} onOpen={onOpen} />
    </li>
  );
}

/** "Log exercises ›" for each split of a workout habit ticked on the selected day. */
function LogLinks({
  habit,
  dateISO,
  entry,
  subtasks,
  onOpen,
}: {
  habit: Habit;
  dateISO: ISODate;
  entry: HabitEntry | undefined;
  subtasks: Subtask[];
  onOpen: OpenHandler;
}) {
  if (habit.tracking !== "workout" || !entry) return null;
  const ticked = subtasks.filter((s) => entry.completed_subtasks.includes(s.id));
  const links =
    subtasks.length === 0
      ? entry.completed
        ? [{ focus: "day", label: "Log exercises" }]
        : []
      : ticked.map((s) => ({
          focus: s.id,
          label: ticked.length === 1 ? "Log exercises" : `Log ${s.name}`,
        }));
  if (links.length === 0) return null;

  return (
    <div className="mt-2 flex flex-wrap justify-end gap-x-4 gap-y-1">
      {links.map((link) => (
        <button
          key={link.focus}
          type="button"
          onClick={() => onOpen(habit.id, dateISO, link.focus)}
          className="inline-flex items-center gap-0.5 text-[13.5px] font-medium text-accent-strong hover:underline"
        >
          {link.label}
          <ChevronRightIcon className="h-[14px] w-[14px]" />
        </button>
      ))}
    </div>
  );
}

/** 44px status ring: solid when complete, a pie slice when part-done. */
function TickRing({
  fraction,
  complete,
  color,
}: {
  fraction: number;
  complete: boolean;
  color: string;
}) {
  const pct = Math.round(fraction * 100);
  return (
    <span
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-150"
      style={
        complete
          ? { borderColor: color, backgroundColor: color, color: "#fff" }
          : {
              borderColor: pct > 0 ? color : "var(--color-line-strong)",
              background:
                pct > 0
                  ? `conic-gradient(color-mix(in srgb, ${color} 32%, var(--color-surface)) ${pct}%, var(--color-surface) ${pct}%)`
                  : "var(--color-surface)",
            }
      }
      aria-hidden="true"
    >
      {complete && <CheckIcon className="anim-mark h-[20px] w-[20px]" />}
    </span>
  );
}
```

- [ ] **Step 4: Show the Today tab and route quick changes in `HabitTracker`**

In `src/components/HabitTracker.tsx`, add the imports. Add this line after the `@/components/ui/ViewSwitcher` import:

```tsx
import { TodayView } from "@/components/today/TodayView";
```

Add `type Habit` to the `@/lib/data` import, so it reads:

```tsx
import { isDemoBackend, store, type Habit, type SessionUser } from "@/lib/data";
```

(If Task 5 added other names to that import, keep them and add `type Habit`.)

Add `formatShortDate` to the `@/lib/dates` import. Before:

```tsx
  formatLongDate,
  formatMonth,
```

After:

```tsx
  formatLongDate,
  formatMonth,
  formatShortDate,
```

Add this line after the `@/lib/hooks/useHabitData` import:

```tsx
import { describeQuick, type QuickChange } from "@/lib/quick";
```

Un-hide Today. Before:

```tsx
const HIDDEN_VIEWS: readonly ViewKey[] = ["today", "lifts"];
```

After:

```tsx
const HIDDEN_VIEWS: readonly ViewKey[] = ["lifts"];
```

Let `openCell` carry a focus target. Before:

```tsx
  const openCell = useCallback(
    (habitId: string, date: string) => {
      const habit = data.habits.find((h) => h.id === habitId);
      if (!habit) {
        notify("That habit no longer exists.", "error");
        return;
      }
      setTarget({ habit, date });
    },
    [data.habits, notify],
  );
```

After:

```tsx
  const openCell = useCallback(
    (habitId: string, date: ISODate, focus?: string) => {
      const habit = data.habits.find((h) => h.id === habitId);
      if (!habit) {
        notify("That habit no longer exists.", "error");
        return;
      }
      setTarget({ habit, date, focus });
    },
    [data.habits, notify],
  );

  // Today-view and one-tap changes save at once and offer Undo for a few
  // seconds. Undo puts back the entry exactly as it was before the tap.
  const { quickSave, restoreEntry, subtasksByHabit } = data;
  const handleQuick = useCallback(
    async (habit: Habit, date: ISODate, change: QuickChange) => {
      const { ok, previous } = await quickSave(habit, date, change);
      if (!ok) return;
      const message = describeQuick(habit, previous, subtasksByHabit[habit.id] ?? [], change);
      notify(date === today() ? message : `${message} · ${formatShortDate(date)}`, "info", {
        label: "Undo",
        onClick: () => void restoreEntry(habit.id, date, previous),
      });
    },
    [notify, quickSave, restoreEntry, subtasksByHabit],
  );
```

Render the Today view. Before:

```tsx
        ) : view === "grid" ? (
          <CalendarGrid
```

After:

```tsx
        ) : view === "today" ? (
          <div className="h-full overflow-auto quiet-scroll">
            <TodayView
              habits={data.habits}
              dateISO={dayISO}
              entryMap={data.entryMap}
              subtasksByHabit={data.subtasksByHabit}
              onQuick={handleQuick}
              onOpen={openCell}
            />
          </div>
        ) : view === "grid" ? (
          <CalendarGrid
```

- [ ] **Step 5: Run the checks**

Run: `npm test`
Expected: PASS.

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: `✔ No ESLint warnings or errors`.

- [ ] **Step 6: Check the Today view in demo mode**

Run: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100`

Open `http://localhost:3100` and sign in to the demo account from Task 11.

1. Click **Today**. The tabs read **Today · Grid · Journal · Weekly · Consistency**. The header reads **Thursday, December 17** between ‹ and ›. No month selector shows.
2. Under **Due today**, find **Read**. If its ring is already full, click the ring once to empty it, and let that toast go. Now click the ring. The ring fills in Read's colour. A toast "Read done" shows with **Undo**. The summary at the top right (for example `Today 3/5 · 60%`) gains one in the first number.
3. Click **Undo** before 5 s pass. The ring empties and the summary drops back.
4. Under **This week**, click a **Gym** chip that shows no check mark (for example **Legs**). The chip fills, the Gym count rises by one (for example `2/4` → `3/4`), and **Log exercises ›** appears under the chips. A toast reads "Gym · Legs done".
5. Click **Log exercises ›**. The entry dialog opens for Gym on Thursday, December 17. Close it. (Scrolling to the workout block comes in Task 17.)
6. On **DSA**, note the number in the input, then click **+** five times fast. The number rises by 5. About 0.6 s after the last click, exactly **one** toast shows: "DSA · <new number> questions". The DSA week count rises by 5.
7. Click ‹ once. The header reads **Wednesday, December 16**, and **Swim** moves into "Due this day". Click **Today**: the header goes back to Thursday, December 17, and Swim sits under **Not today (1)**, folded. Click **Not today (1)** to unfold it: Swim shows with "Mon · Wed · Fri".
8. Click the empty space on the right of the Read card. The entry dialog opens. Close it.
9. Reload the page. The app opens on Today.

Stop the dev server (Ctrl+C).

- [ ] **Step 7: Commit**

```bash
git add src/components/entries/QuickControls.tsx src/components/today/TodayView.tsx src/components/entries/EntryDialog.tsx src/components/HabitTracker.tsx
git commit -m "$(cat <<'EOF'
Add a Today view for ticking habits in one place

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 13: One-tap grid cells, the quick popover, and the Phase 2 checkpoint

**Files:**
- Modify: `src/components/ui/icons.tsx` (append `ExpandIcon`)
- Create: `src/components/calendar/QuickPopover.tsx`
- Modify: `src/components/calendar/HabitCell.tsx` (imports, a constant, `Props`, the press handlers, the root element, the detailed first row)
- Modify: `src/components/calendar/CalendarGrid.tsx` (imports, `Props`, popover state, the `HabitCell` props, the returned JSX)
- Modify: `src/components/HabitTracker.tsx` (one prop on `CalendarGrid`)

**Interfaces:**
- Consumes:
  - `HabitCell` Phase 1 props (Task 6): `habit: Habit; subtasks: Subtask[]; date: ISODate; entry?: HabitEntry; mode: GridMode; isToday; isFuture; isWeekend; offDay: boolean; weekResult: DayProgress | null; onOpen: (habitId: string, date: ISODate) => void`.
  - `QuickChip`, `QuickAmount`, `amountUnit` from `src/components/entries/QuickControls.tsx` and `handleQuick` in `HabitTracker` (Task 12).
  - `QuickChange` from `@/lib/quick` (Task 10).
- Produces:
  ```ts
  // HabitCell — new prop
  onActivate: (habit: Habit, date: ISODate, anchor: DOMRect) => void;

  // CalendarGrid — new prop
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;

  // src/components/ui/icons.tsx
  export function ExpandIcon(props: { className?: string; style?: React.CSSProperties }): JSX.Element;

  // src/components/calendar/QuickPopover.tsx
  export function QuickPopover(props: {
    habit: Habit; date: ISODate; entry: HabitEntry | undefined; subtasks: Subtask[]; anchor: DOMRect;
    onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
    onOpen: (habitId: string, date: ISODate) => void;
    onClose: () => void;
  }): JSX.Element;
  ```

- [ ] **Step 1: Add the expand icon**

Append at the end of `src/components/ui/icons.tsx`:

```tsx
export function ExpandIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M11.5 4.5h4v4M8.5 15.5h-4v-4M15.5 4.5 11 9M4.5 15.5 9 11" {...stroke} />
    </svg>
  );
}
```

- [ ] **Step 2: Write the quick popover**

Create `src/components/calendar/QuickPopover.tsx`:

```tsx
"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { QuickAmount, QuickChip, amountUnit } from "@/components/entries/QuickControls";
import { ChevronRightIcon } from "@/components/ui/icons";
import type { Habit, HabitEntry, Subtask } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { formatShortDate, type ISODate } from "@/lib/dates";
import type { QuickChange } from "@/lib/quick";

const GAP = 6;
const MARGIN = 8;

/**
 * The grid's one-tap for habits that need more than a tick: subtask chips or
 * the day's amount, saved as they change, with the full entry one link away.
 * Fixed to the viewport under the cell, or above it near the bottom edge.
 */
export function QuickPopover({
  habit,
  date,
  entry,
  subtasks,
  anchor,
  onQuick,
  onOpen,
  onClose,
}: {
  habit: Habit;
  date: ISODate;
  entry: HabitEntry | undefined;
  subtasks: Subtask[];
  anchor: DOMRect;
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  onOpen: (habitId: string, date: ISODate) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const color = habitColor(habit.color);

  // Measure first, then place: the panel's height depends on what it holds.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const below = anchor.bottom + GAP;
    const top =
      below + height <= window.innerHeight - MARGIN
        ? below
        : Math.max(MARGIN, anchor.top - GAP - height);
    const centred = anchor.left + anchor.width / 2 - width / 2;
    const left = Math.min(Math.max(MARGIN, centred), window.innerWidth - width - MARGIN);
    setPos({ top, left });
  }, [anchor]);

  useEffect(() => {
    const restore = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("button, input")?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown, true);
      restore?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={`${habit.name}, ${formatShortDate(date)}`}
      className="anim-rise fixed z-[45] w-[252px] max-w-[calc(100vw-16px)] rounded-md border border-line-strong bg-surface p-3 shadow-[0_6px_24px_rgba(38,35,31,0.14)]"
      style={
        pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: "hidden" }
      }
    >
      <div className="flex items-baseline justify-between gap-3 pb-2.5">
        <p className="truncate text-[14px] font-semibold text-ink">{habit.name}</p>
        <p className="shrink-0 text-[12.5px] text-muted">{formatShortDate(date)}</p>
      </div>

      {habit.tracking === "amount" ? (
        <QuickAmount
          habit={habit}
          date={date}
          entry={entry}
          unit={amountUnit(habit)}
          onQuick={onQuick}
          compact
        />
      ) : subtasks.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {subtasks.map((subtask) => (
            <QuickChip
              key={subtask.id}
              label={subtask.name}
              done={entry?.completed_subtasks.includes(subtask.id) ?? false}
              color={color}
              onToggle={() => onQuick(habit, date, { kind: "subtask", id: subtask.id })}
            />
          ))}
        </div>
      ) : (
        <QuickChip
          label="Done"
          done={entry?.completed ?? false}
          color={color}
          onToggle={() => onQuick(habit, date, { kind: "toggle" })}
        />
      )}

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpen(habit.id, date);
        }}
        className="mt-3 inline-flex items-center gap-0.5 text-[13.5px] font-medium text-accent-strong hover:underline"
      >
        Open entry
        <ChevronRightIcon className="h-[14px] w-[14px]" />
      </button>
    </div>
  );
}
```

The popover renders outside the grid's scroller. So the grid's drag-to-pan handlers never see its pointer events, and `position: fixed` is measured against the viewport.

- [ ] **Step 3: Add the new prop and the long-press constant to `HabitCell`**

In `src/components/calendar/HabitCell.tsx`, change the React import. Before:

```tsx
import { memo } from "react";
```

After:

```tsx
import { memo, useRef } from "react";
```

Add `ExpandIcon` to the `@/components/ui/icons` import. Today it reads `import { CheckIcon } from "@/components/ui/icons";`. After Task 6 it may list more names. Keep them all and add `ExpandIcon`, for example:

```tsx
import { CheckIcon, ExpandIcon } from "@/components/ui/icons";
```

Add the constant under the `GridMode` type. Before:

```tsx
export type GridMode = "compact" | "detailed";
```

After:

```tsx
export type GridMode = "compact" | "detailed";

/** How long a finger rests on a cell before it opens the entry instead. */
const LONG_PRESS_MS = 500;
```

In `type Props`, add the new prop after `onOpen`. Before:

```tsx
  onOpen: (habitId: string, date: ISODate) => void;
};
```

After:

```tsx
  onOpen: (habitId: string, date: ISODate) => void;
  /** A tap on a past or today cell: tick it, or open the quick popover at `anchor`. */
  onActivate: (habit: Habit, date: ISODate, anchor: DOMRect) => void;
};
```

In the `HabitCellBase({ … }: Props)` parameter list, add `onActivate,` on the line after `onOpen,`.

- [ ] **Step 4: Add the tap and long-press handlers**

In `HabitCellBase`, insert this block directly above the component's `return (`:

```tsx
  // One tap ticks; the entry is the corner button or, on touch (no hover), a
  // long-press away. A finger that drifts is panning the grid, not pressing.
  const press = useRef({ timer: 0, x: 0, y: 0, touch: false, fired: false });

  const startPress = (event: React.PointerEvent) => {
    window.clearTimeout(press.current.timer);
    press.current.fired = false;
    press.current.touch = event.pointerType === "touch";
    if (!press.current.touch || isFuture) return;
    press.current.x = event.clientX;
    press.current.y = event.clientY;
    press.current.timer = window.setTimeout(() => {
      press.current.fired = true;
      onOpen(habit.id, date);
    }, LONG_PRESS_MS);
  };

  const movePress = (event: React.PointerEvent) => {
    if (event.pointerType !== "touch") return;
    const dx = Math.abs(event.clientX - press.current.x);
    const dy = Math.abs(event.clientY - press.current.y);
    if (dx > 8 || dy > 8) window.clearTimeout(press.current.timer);
  };

  const endPress = () => window.clearTimeout(press.current.timer);

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (press.current.fired) {
      // The long-press already opened the entry.
      press.current.fired = false;
      return;
    }
    if (isFuture) onOpen(habit.id, date);
    else onActivate(habit, date, event.currentTarget.getBoundingClientRect());
  };
```

Future cells keep today's behaviour: a tap opens the entry, so a stray tap cannot mark tomorrow done.

- [ ] **Step 5: Wrap the cell button and add the ⤢ corner button**

Add the touch rules to the cell's class list. In the `const shell = [` array, add a new first element. Before:

```tsx
  const shell = [
```

After:

```tsx
  const shell = [
    // No text selection or iOS callout while a finger rests on the cell.
    "select-none [-webkit-touch-callout:none]",
```

Change the opening of the root element. After Task 6, the root reads as follows (Task 6 renamed `habitId` to `habit.id`). Before:

```tsx
  return (
    <button
      type="button"
      onClick={() => onOpen(habit.id, date)}
```

After:

```tsx
  return (
    <div role="gridcell" className="group/cell relative flex">
      <button
        type="button"
        onClick={handleClick}
        onPointerDown={startPress}
        onPointerMove={movePress}
        onPointerUp={endPress}
        onPointerCancel={endPress}
        onPointerLeave={endPress}
        onTouchEnd={(event) => {
          // Stops the click a finished long-press would otherwise fire.
          if (press.current.fired) event.preventDefault();
        }}
        onContextMenu={(event) => {
          if (press.current.touch) event.preventDefault();
        }}
```

Keep every other attribute of that button (`aria-label`, `aria-pressed`, `className={shell}`, `style`) and all its children as they are. Indent the rest of the button block by two more spaces so it sits inside the new `div`.

Close the wrapper and add the corner button. Before:

```tsx
    </button>
  );
}

export const HabitCell = memo(HabitCellBase);
```

After:

```tsx
      </button>
      {!isFuture && (
        <button
          type="button"
          onClick={() => onOpen(habit.id, date)}
          aria-label={`Open the ${habit.name} entry for ${formatLongDate(date)}`}
          title="Open entry"
          className={`absolute right-[3px] top-[3px] z-[1] flex h-[18px] w-[18px] items-center justify-center rounded-xs bg-surface text-muted shadow-[0_0_0_1px_var(--color-line-strong)] transition-opacity duration-150 hover:text-ink ${
            detailed
              ? ""
              : "opacity-0 focus-visible:opacity-100 group-hover/cell:opacity-100 group-has-[:focus-visible]/cell:opacity-100"
          }`}
        >
          <ExpandIcon className="h-[12px] w-[12px]" />
        </button>
      )}
    </div>
  );
}

export const HabitCell = memo(HabitCellBase);
```

The corner shows on hover and on keyboard focus in Compact mode, and always in Detailed mode. The wrapper uses the named group `group/cell`, so it does not clash with the `.group:hover .habit-hover-*` rules on the inner button.

In Detailed mode, keep the dots (and any week pill) on the first row clear of the always-visible corner. In the detailed branch, the first row opens with this span. Before:

```tsx
          <span className="relative flex min-h-[20px] items-center justify-between">
```

After:

```tsx
          <span className="relative flex min-h-[20px] items-center justify-between pr-5">
```

If Task 6 added classes to that span, keep them and add `pr-5`.

- [ ] **Step 6: Give `CalendarGrid` the popover**

In `src/components/calendar/CalendarGrid.tsx`, add `useState` to the React import. Before:

```tsx
  useMemo,
  useRef,
} from "react";
```

After:

```tsx
  useMemo,
  useRef,
  useState,
} from "react";
```

Add these imports after the `import type { EntryMap } from "@/lib/hooks/useHabitData";` line:

```tsx
import type { QuickChange } from "@/lib/quick";
import { QuickPopover } from "./QuickPopover";
```

Add the prop to `Props`. Before:

```tsx
  onOpenCell: (habitId: string, date: ISODate) => void;
```

After:

```tsx
  onOpenCell: (habitId: string, date: ISODate) => void;
  /** One-tap ticks: a toggle in place, or a change made in the quick popover. */
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
```

Add `onQuick,` to the destructured props, on the line after `onOpenCell,`.

Insert the popover state directly after this existing line:

```tsx
  useImperativeHandle(apiRef, () => ({ scrollToDate }), [scrollToDate]);
```

The new block:

```tsx
  // --- one-tap ticks -------------------------------------------------------
  // A plain tick habit toggles in place. Anything with more to say (subtasks,
  // an amount, a workout) opens a small popover pinned to the cell instead.
  const [popover, setPopover] = useState<{ habitId: string; date: ISODate; rect: DOMRect } | null>(
    null,
  );
  const closePopover = useCallback(() => setPopover(null), []);

  const onActivate = useCallback(
    (habit: Habit, date: ISODate, rect: DOMRect) => {
      const plain = habit.tracking === "check" && (subtasksByHabit[habit.id] ?? []).length === 0;
      if (plain) onQuick(habit, date, { kind: "toggle" });
      else setPopover({ habitId: habit.id, date, rect });
    },
    [onQuick, subtasksByHabit],
  );

  // The popover is pinned to where the cell was. Once the grid moves, it goes.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !popover) return;
    el.addEventListener("scroll", closePopover, { passive: true });
    window.addEventListener("resize", closePopover);
    return () => {
      el.removeEventListener("scroll", closePopover);
      window.removeEventListener("resize", closePopover);
    };
  }, [popover, closePopover]);

  const popoverHabit = popover ? habits.find((h) => h.id === popover.habitId) : undefined;
```

Pass `onActivate` to every cell. In the `HabitCell` JSX, before:

```tsx
                onOpen={onOpenCell}
```

After:

```tsx
                onOpen={onOpenCell}
                onActivate={onActivate}
```

Wrap the returned JSX in a fragment, so the popover renders beside the scroller. Before:

```tsx
  return (
    <div
      ref={scroller}
```

After:

```tsx
  return (
    <>
    <div
      ref={scroller}
```

At the end of the file, before:

```tsx
      </div>
    </div>
  );
});
```

After:

```tsx
      </div>
    </div>
    {popover && popoverHabit && (
      <QuickPopover
        key={`${popover.habitId}|${popover.date}`}
        habit={popoverHabit}
        date={popover.date}
        entry={entryMap[popover.habitId]?.[popover.date]}
        subtasks={subtasksByHabit[popover.habitId] ?? []}
        anchor={popover.rect}
        onQuick={onQuick}
        onOpen={onOpenCell}
        onClose={closePopover}
      />
    )}
    </>
  );
});
```

The `key` remounts the popover when another cell opens it. That flushes a pending amount to its own day and measures the new position.

- [ ] **Step 7: Pass `onQuick` from `HabitTracker`**

In `src/components/HabitTracker.tsx`, in the `CalendarGrid` JSX, before:

```tsx
            onOpenCell={openCell}
```

After:

```tsx
            onOpenCell={openCell}
            onQuick={handleQuick}
```

- [ ] **Step 8: Run the checks**

Run: `npm test`
Expected: PASS.

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: `✔ No ESLint warnings or errors`.

- [ ] **Step 9: Commit**

```bash
git add src/components/ui/icons.tsx src/components/calendar/QuickPopover.tsx src/components/calendar/HabitCell.tsx src/components/calendar/CalendarGrid.tsx src/components/HabitTracker.tsx
git commit -m "$(cat <<'EOF'
Tick grid cells in one tap, with a popover for the rest

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 10: Phase 2 checkpoint — full checks and build**

Run: `npm test`
Expected: PASS — every test file, `src/lib/quick.test.ts` with 21 tests.

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: `✔ No ESLint warnings or errors`.

Run: `npm run build`
Expected: `✓ Compiled successfully` and the route table, with no type or lint errors.

- [ ] **Step 11: Phase 2 checkpoint — first visit opens on Today**

Run: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100`

Open `http://localhost:3100` in a new private window, so no settings are saved. Create a demo account (`demo@example.com` / `demo1234`) and click **Load demo data**.

1. The app opens on **Today**. The header reads **Thursday, December 17**.
2. The tabs read **Today · Grid · Journal · Weekly · Consistency**. No **Lifts** tab shows.

- [ ] **Step 12: Phase 2 checkpoint — Today view**

1. Tick **Read** with its ring (empty it first if it is full). A toast "Read done" shows with **Undo**, and the summary's first number rises by one. Wait 6 s: the toast goes away by itself.
2. Untick **Read** with its ring. Click **Undo** in the new toast. Read is ticked again.
3. On **Gym**, tick a split whose chip shows no check mark (for example **Shoulders**). Click ‹ to go to **Wednesday, December 16**. On Gym, that chip now reads **Shoulders · Thu** and shows as done in a lighter style. Click **Today**.
4. On **DSA**, note the number, then click **+** three times. One toast "DSA · <number + 3> questions" shows about 0.6 s after the last click. Click **−** three times. One toast shows the old number again ("DSA · cleared" when it started at 0).
5. Click ›. The header reads **Friday, December 18**, and Swim is under **Due this day**. Click **Today**.

- [ ] **Step 13: Phase 2 checkpoint — one tap in the grid**

Click **Grid**. Today's column (TODAY, 17) sits in the middle of the day area.

1. Click Read's cell on **Mon 14 Dec**. It flips at once (empty → ✓, or ✓ → empty), and a toast reads "Read done · Dec 14" (or "Read unticked · Dec 14") with **Undo**. Click **Undo**: the cell goes back to how it was.
2. Find a past Read cell with no mark and no dot. Click it twice. The first click ticks it. The second click unticks it, and the cell has no grey dot (the entry was deleted).
3. Hover Read's cell on **Tue 15 Dec** (do not click the cell) and click the ⤢ button in its top-right corner. The entry dialog opens. Make sure it is marked completed, type the note `Chapter 4`, and click **Save**. Now click the cell itself to untick it. A grey "logged" dot stays. Hover, click ⤢: the note `Chapter 4` is still there. Close the dialog.
4. Click Gym's cell on **Mon 14 Dec**. A popover opens under the cell with chips **Chest · Back · Legs · Shoulders** and **Open entry ›**. Click a chip that is not filled (for example **Back**): the chip fills, the cell's letters now include `B`, and a toast reads "Gym · Back done · Dec 14". Press **Escape**: the popover closes and keyboard focus is back on the cell.
5. Click Gym's cell on **Mon 14 Dec** again, then click an empty part of the page. The popover closes. Open it once more and scroll the grid sideways: the popover closes.
6. Click DSA's cell on **Tue 15 Dec**. The popover shows − / number / +. Click **+** twice. About 0.6 s later, one toast reads "DSA · <new number> questions · Dec 15", and the cell shows the new number. Click **Open entry ›**: the popover closes and the entry dialog opens for DSA on Tuesday, December 15. Close it.
7. Click Read's cell on **Fri 18 Dec** (a future day). The entry dialog opens, and the cell is not ticked. Close it.
8. Press Tab until a cell has keyboard focus. Its ⤢ button shows. Press Enter: a plain habit toggles, or the popover opens.
9. Switch the grid to **Detailed**. Every past and today cell shows the ⤢ button all the time, and it does not cover the photo and note dots.

- [ ] **Step 14: Phase 2 checkpoint — phone width and touch**

Open DevTools, turn on the device toolbar, and pick a 390 × 844 phone with touch.

1. **Today** view: every card fits the width. The page has no sideways scroll. The tabs and the **Habits** button wrap onto lines that fit.
2. **Grid**: tap a past Read cell. It toggles, and a toast with **Undo** shows.
3. Press and hold a past Read cell for about one second. The entry dialog opens. The cell does not toggle, and no text selection or context menu shows.
4. Drag the grid sideways with a finger. It pans and no dialog opens.

Stop the dev server (Ctrl+C). Phase 2 is complete.

---

## Phase 3: Workout log

Phase 3 turns a Workout habit into a gym log. Exercises become a per-user list in both stores: the `exercises` table in Supabase and an `exercises` array in the local store. `src/lib/workout.ts` holds the maths: an exercise's history, the last session of a split, records (PRs), session volume, card summaries, and the draft the entry dialog edits. At the end of the phase, a Workout habit's entry dialog shows one block per ticked split, below the subtasks. A split ticked with nothing logged yet copies the exercise list and set count of its last session as grey placeholders. A set row is logged with ✓ or by typing into it, and shows ★ PR when it beats the best so far. Only logged sets are saved. Journal and Weekly cards show one line per split, for example `Chest · 4 exercises · 2,596 kg · ★ 4 PRs`, and the demo seed logs progressive lifts. The Lifts tab stays hidden until Phase 4.

Phase 3 adds three things the contracts do not list. Later phases do not depend on them:

- `src/lib/workout.ts` also exports `editSet`, `stepWeight`, `workoutGroups`, `isShownBlock`, `prefillGroups` and `workoutForSave` (Task 16). They keep the entry dialog's workout rules in pure, tested code.
- `JournalView` gains a `subtasksByHabit` prop (Task 18), because a summary line needs the split names.
- `localStore.ts` replaces its shared `EMPTY` constant with an `empty()` factory (Task 14). With one shared object, a push into a list the saved data lacks (`exercises` in data saved before this phase) would leak into every later read.

### Task 14: Store exercises in both backends

**Files:**
- Modify: `src/lib/data/types.ts` (`interface HabitStore`, after `deleteEntry`)
- Modify: `src/lib/data/localStore.ts` (imports; `Db` and `read()`, lines 26–43 before Phase 1; three methods before `uploadPhoto`)
- Modify: `src/lib/data/supabaseStore.ts` (imports; three methods before `uploadPhoto`)
- Modify: `src/lib/hooks/useHabitData.ts` (import, state, `reload()`, two callbacks, returned object)
- Test: `src/lib/data/localStore.test.ts` (create)

**Interfaces:**
- Consumes (Task 1): `type Exercise = { id: string; user_id: string; name: string; created_at: string; updated_at: string }` from `src/lib/data/types.ts`; `exerciseKey(name: string): string` (`name.trim().toLowerCase()`) from `src/lib/data/normalize.ts`; `StoreError`.
- Produces:
  - `HabitStore.listExercises(): Promise<Exercise[]>` — the signed-in user's exercises, sorted by name.
  - `HabitStore.createExercise(name: string): Promise<Exercise>` — stores the trimmed name; returns the existing row when the name clashes (case and outer spaces ignored).
  - `HabitStore.renameExercise(id: string, name: string): Promise<void>` — throws `StoreError("You already have an exercise with that name.")` on a clash.
  - `useHabitData(...)` returns `exercises: Exercise[]` (loaded in `reload()`), `addExercise(name: string): Promise<Exercise | null>` and `renameExercise(id: string, name: string): Promise<boolean>` (optimistic; reverts and calls `onError` on failure, then returns `false`).

- [ ] **Step 1: Write the failing test**

The local store reads `window.localStorage`. The test runs in Node, so it stubs `window` with an in-memory map. Create `src/lib/data/localStore.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localStore } from "./localStore";
import { StoreError } from "./types";

// The local store reads window.localStorage. An in-memory stand-in keeps the
// test in Node; the keys match localStore.ts.
const DATA_KEY = "habit-journal/v1";
const SESSION_KEY = "habit-journal/session";
const memory = new Map<string, string>();

beforeEach(() => {
  memory.clear();
  memory.set(SESSION_KEY, "user-1");
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => void memory.set(key, value),
      removeItem: (key: string) => void memory.delete(key),
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("localStore exercises", () => {
  it("creates an exercise with a trimmed name and lists it", async () => {
    const bench = await localStore.createExercise("  Bench Press ");
    expect(bench).toMatchObject({ name: "Bench Press", user_id: "user-1" });
    expect(await localStore.listExercises()).toEqual([bench]);
  });

  it("starts every fresh store empty", async () => {
    await localStore.createExercise("Bench Press");
    memory.delete(DATA_KEY);
    expect(await localStore.listExercises()).toEqual([]);
  });

  it("returns the existing exercise when the name clashes", async () => {
    const bench = await localStore.createExercise("Bench Press");
    const again = await localStore.createExercise("  bench press ");
    expect(again.id).toBe(bench.id);
    expect(await localStore.listExercises()).toHaveLength(1);
  });

  it("lists only the signed-in user's exercises, by name", async () => {
    await localStore.createExercise("Squat");
    await localStore.createExercise("Bench Press");
    memory.set(SESSION_KEY, "user-2");
    await localStore.createExercise("Deadlift");
    expect((await localStore.listExercises()).map((e) => e.name)).toEqual(["Deadlift"]);
    memory.set(SESSION_KEY, "user-1");
    expect((await localStore.listExercises()).map((e) => e.name)).toEqual(["Bench Press", "Squat"]);
  });

  it("renames an exercise, including a change of case", async () => {
    const bench = await localStore.createExercise("bench press");
    await localStore.renameExercise(bench.id, " Bench Press ");
    expect((await localStore.listExercises())[0].name).toBe("Bench Press");
  });

  it("refuses a rename into another exercise's name", async () => {
    await localStore.createExercise("Bench Press");
    const squat = await localStore.createExercise("Squat");
    const attempt = localStore.renameExercise(squat.id, "BENCH PRESS");
    await expect(attempt).rejects.toBeInstanceOf(StoreError);
    await expect(attempt).rejects.toThrow("You already have an exercise with that name.");
  });

  it("reports a missing exercise on rename", async () => {
    await expect(localStore.renameExercise("missing", "Row")).rejects.toThrow(
      "That exercise no longer exists.",
    );
  });

  it("reads data saved before exercises existed", async () => {
    memory.set(DATA_KEY, JSON.stringify({ accounts: [], habits: [], entries: [], subtasks: [] }));
    expect(await localStore.listExercises()).toEqual([]);
    const row = await localStore.createExercise("Barbell Row");
    expect(await localStore.listExercises()).toEqual([row]);
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run src/lib/data/localStore.test.ts`
Expected: FAIL. All 8 tests error with `TypeError: localStore.createExercise is not a function` (or `listExercises` / `renameExercise`).

- [ ] **Step 3: Add the methods to `HabitStore`**

In `src/lib/data/types.ts`, inside `interface HabitStore`, replace:

```ts
  deleteEntry(habitId: string, date: ISODate): Promise<void>;
```

with:

```ts
  deleteEntry(habitId: string, date: ISODate): Promise<void>;

  listExercises(): Promise<Exercise[]>;
  /** Returns the existing row when the name clashes (case and outer spaces ignored). */
  createExercise(name: string): Promise<Exercise>;
  /** Throws StoreError("You already have an exercise with that name.") on a clash. */
  renameExercise(id: string, name: string): Promise<void>;
```

`Exercise` is declared in the same file (Task 1), so no import changes.

- [ ] **Step 4: Give the local store an `exercises` list**

In `src/lib/data/localStore.ts`, make three edits.

1. Add `exerciseKey` to the import from `./normalize`. After Task 1 the line reads `import { normalizeEntry, normalizeHabit } from "./normalize";`. It becomes:

```ts
import { exerciseKey, normalizeEntry, normalizeHabit } from "./normalize";
```

2. In the import from `./types`, replace:

```ts
  type EntryDraft,
  type Habit,
```

with:

```ts
  type EntryDraft,
  type Exercise,
  type Habit,
```

3. Replace the `Db` type, `EMPTY` and `read()`:

```ts
type Db = {
  accounts: Account[];
  habits: Habit[];
  entries: HabitEntry[];
  subtasks: Subtask[];
};

const EMPTY: Db = { accounts: [], habits: [], entries: [], subtasks: [] };

function read(): Db {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Db) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}
```

with:

```ts
type Db = {
  accounts: Account[];
  habits: Habit[];
  entries: HabitEntry[];
  subtasks: Subtask[];
  exercises: Exercise[];
};

// A new object per read. One shared constant would let a push into a list the
// saved data lacks (say `exercises`, in data saved before it existed) leak into
// every later read.
const empty = (): Db => ({ accounts: [], habits: [], entries: [], subtasks: [], exercises: [] });

function read(): Db {
  if (typeof window === "undefined") return empty();
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? { ...empty(), ...(JSON.parse(raw) as Db) } : empty();
  } catch {
    return empty();
  }
}
```

`EMPTY` is used nowhere else in the file (`grep -n EMPTY src/lib/data/localStore.ts` prints nothing after this edit).

- [ ] **Step 5: Add the three methods to the local store**

In `src/lib/data/localStore.ts`, replace:

```ts
  async uploadPhoto(file, habitId, date) {
```

with:

```ts
  async listExercises() {
    const userId = currentUserId();
    return read()
      .exercises.filter((e) => e.user_id === userId)
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async createExercise(name) {
    const userId = currentUserId();
    const db = read();
    const clean = name.trim();
    const existing = db.exercises.find(
      (e) => e.user_id === userId && exerciseKey(e.name) === exerciseKey(clean),
    );
    if (existing) return existing;
    const exercise: Exercise = {
      id: crypto.randomUUID(),
      user_id: userId,
      name: clean,
      created_at: now(),
      updated_at: now(),
    };
    db.exercises.push(exercise);
    write(db);
    return exercise;
  },

  async renameExercise(id, name) {
    const userId = currentUserId();
    const db = read();
    const exercise = db.exercises.find((e) => e.id === id && e.user_id === userId);
    if (!exercise) throw new StoreError("That exercise no longer exists.");
    const clean = name.trim();
    const clash = db.exercises.some(
      (e) => e.id !== id && e.user_id === userId && exerciseKey(e.name) === exerciseKey(clean),
    );
    if (clash) throw new StoreError("You already have an exercise with that name.");
    exercise.name = clean;
    exercise.updated_at = now();
    write(db);
  },

  async uploadPhoto(file, habitId, date) {
```

- [ ] **Step 6: Run the test to make sure it passes**

Run: `npx vitest run src/lib/data/localStore.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 7: Add the three methods to the Supabase store**

In `src/lib/data/supabaseStore.ts`:

1. Add `exerciseKey` to the import from `./normalize`. After Task 1 it becomes:

```ts
import { exerciseKey, normalizeEntry, normalizeHabit } from "./normalize";
```

2. In the import from `./types`, replace:

```ts
  type EntryDraft,
  type Habit,
```

with:

```ts
  type EntryDraft,
  type Exercise,
  type Habit,
```

3. Replace:

```ts
  async uploadPhoto(file, habitId, date) {
```

with:

```ts
  async listExercises() {
    const { data, error } = await supabaseClient()
      .from("exercises")
      .select("*")
      .order("name", { ascending: true });
    if (error) fail("Could not load exercises", error);
    return (data ?? []) as Exercise[];
  },

  async createExercise(name) {
    const userId = await requireUserId();
    const clean = name.trim();
    const match = (rows: Exercise[]) =>
      rows.find((e) => exerciseKey(e.name) === exerciseKey(clean));
    const existing = match(await this.listExercises());
    if (existing) return existing;
    const { data, error } = await supabaseClient()
      .from("exercises")
      .insert({ user_id: userId, name: clean })
      .select()
      .single();
    // 23505 is the unique index: another tab added the same name since the read.
    if (error?.code === "23505") {
      const twin = match(await this.listExercises());
      if (twin) return twin;
    }
    if (error || !data) fail("Could not add the exercise", error);
    return data as Exercise;
  },

  async renameExercise(id, name) {
    const { error } = await supabaseClient()
      .from("exercises")
      .update({ name: name.trim() })
      .eq("id", id);
    if (error?.code === "23505") {
      throw new StoreError("You already have an exercise with that name.");
    }
    if (error) fail("Could not rename the exercise", error);
  },

  async uploadPhoto(file, habitId, date) {
```

The unique index `exercises_user_name_idx` on `(user_id, lower(trim(name)))` (migration 0006, Task 1) is what refuses a clashing rename. Postgres reports it as error code `23505`.

- [ ] **Step 8: Hold exercises in `useHabitData`**

In `src/lib/hooks/useHabitData.ts`, make five edits.

1. In the import from `@/lib/data`, replace:

```ts
  type EntryDraft,
  type Habit,
```

with:

```ts
  type EntryDraft,
  type Exercise,
  type Habit,
```

2. Replace:

```ts
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
```

with:

```ts
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
```

3. In `reload`, replace:

```ts
      const [nextHabits, nextSubtasks, allEntries] = await Promise.all([
        store.listHabits(),
        store.listSubtasks(),
        store.listAllEntries(),
      ]);
      loadedAll.current = true;
      setHabits(nextHabits);
      setSubtasks(nextSubtasks);
```

with:

```ts
      const [nextHabits, nextSubtasks, allEntries, nextExercises] = await Promise.all([
        store.listHabits(),
        store.listSubtasks(),
        store.listAllEntries(),
        store.listExercises(),
      ]);
      loadedAll.current = true;
      setHabits(nextHabits);
      setSubtasks(nextSubtasks);
      setExercises(nextExercises);
```

4. Replace:

```ts
  const entryList = useMemo(() => Object.values(entries), [entries]);
```

with:

```ts
  const addExercise = useCallback(
    async (name: string): Promise<Exercise | null> => {
      try {
        const exercise = await store.createExercise(name.trim());
        // A name clash hands back a row the list may already hold.
        setExercises((current) =>
          current.some((e) => e.id === exercise.id) ? current : [...current, exercise],
        );
        return exercise;
      } catch (error) {
        onError(errorMessage(error, "Could not add the exercise."));
        return null;
      }
    },
    [onError],
  );

  const renameExercise = useCallback(
    async (id: string, name: string): Promise<boolean> => {
      const previous = exercises;
      setExercises((current) =>
        current.map((e) => (e.id === id ? { ...e, name: name.trim() } : e)),
      );
      try {
        await store.renameExercise(id, name.trim());
        return true;
      } catch (error) {
        setExercises(previous);
        onError(errorMessage(error, "Could not rename the exercise."));
        return false;
      }
    },
    [exercises, onError],
  );

  const entryList = useMemo(() => Object.values(entries), [entries]);
```

5. At the end of the returned object, replace:

```ts
    reload,
  };
}
```

with:

```ts
    exercises,
    addExercise,
    renameExercise,
    reload,
  };
}
```

- [ ] **Step 9: Run the checks**

Run: `npm test`
Expected: every test file passes, `src/lib/data/localStore.test.ts` among them.

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: `✔ No ESLint warnings or errors`

- [ ] **Step 10: Commit**

```bash
git add src/lib/data/types.ts src/lib/data/localStore.ts src/lib/data/localStore.test.ts src/lib/data/supabaseStore.ts src/lib/hooks/useHabitData.ts
git commit -m "$(cat <<'EOF'
Store exercises in both backends

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

### Task 15: Workout history, records and summaries

**Files:**
- Create: `src/lib/workout.ts`
- Test: `src/lib/workout.test.ts` (create)

**Interfaces:**
- Consumes (Task 1): `HabitEntry` (with `workout: WorkoutBlock[]`), `Subtask`, `WorkoutBlock`, `WorkoutSet` from `@/lib/data/types`; `ISODate` from `@/lib/dates`. Type imports only: `workout.ts` must never import `@/lib/data`, which pulls in the Supabase client.
- Produces (list E1):
  - `type Session = { date: ISODate; habitId: string; subtaskId: string | null; sets: WorkoutSet[] }`
  - `type Best = { weight: number | null; bodyweightReps: number | null }`
  - `exerciseHistory(entries: HabitEntry[], exerciseId: string): Session[]` — oldest first, any habit or split.
  - `lastSession(entries: HabitEntry[], habitId: string, subtaskId: string | null, before: ISODate): { date: ISODate; blocks: WorkoutBlock[] } | null`
  - `previousSession(entries: HabitEntry[], exerciseId: string, before: ISODate): Session | null`
  - `bestOf(sets: WorkoutSet[]): Best`
  - `priorBest(entries: HabitEntry[], exerciseId: string, before: ISODate): Best | null`
  - `markPRs(sets: WorkoutSet[], prior: Best | null): boolean[]`
  - `sessionStats(sets: WorkoutSet[]): { topWeight: number | null; volume: number; topReps: number; totalReps: number }`
  - `formatKg(n: number): string` and `formatSets(sets: WorkoutSet[]): string`
  - `workoutSummary(entry: HabitEntry, subtasks: Subtask[], allEntries: HabitEntry[]): string[]`

The test data is one gym in December 2026. Gym trains Chest on Mondays (7 and 14 Dec) and Back on Tuesdays (8 and 15 Dec). A second habit, Home, logs push-ups with no splits on Thu 10 Dec. The entries are listed out of date order on purpose, so the tests also prove the sorting.

- [ ] **Step 1: Write the failing test**

Create `src/lib/workout.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { HabitEntry, Subtask, WorkoutBlock, WorkoutSet } from "./data/types";
import {
  bestOf,
  exerciseHistory,
  formatKg,
  formatSets,
  lastSession,
  markPRs,
  previousSession,
  priorBest,
  sessionStats,
  workoutSummary,
} from "./workout";

const GYM = "gym";
const HOME = "home";
const CHEST = "chest";
const BACK = "back";
const BENCH = "bench";
const ROW = "row";
const PUSHUP = "pushup";

const s = (weight: number | null, reps: number): WorkoutSet => ({ weight, reps });

const block = (subtaskId: string | null, exerciseId: string, sets: WorkoutSet[]): WorkoutBlock => ({
  subtask_id: subtaskId,
  exercise_id: exerciseId,
  sets,
});

function entry(habitId: string, date: string, workout: WorkoutBlock[]): HabitEntry {
  return {
    id: `${habitId}-${date}`,
    habit_id: habitId,
    user_id: "user-1",
    date,
    completed: false,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout,
    created_at: "",
    updated_at: "",
  };
}

function split(id: string, name: string, position: number): Subtask {
  return {
    id,
    habit_id: GYM,
    user_id: "user-1",
    name,
    position,
    image_path: null,
    created_at: "",
    updated_at: "",
  };
}

const SPLITS = [split(CHEST, "Chest", 0), split(BACK, "Back", 1)];

// December 2026, deliberately out of date order. Gym trains Chest on Mondays
// and Back on Tuesdays; a second habit, Home, does push-ups with no splits.
const ENTRIES: HabitEntry[] = [
  entry(GYM, "2026-12-14", [
    block(CHEST, BENCH, [s(60, 10), s(65, 8), s(72.5, 5), s(72.5, 4)]),
    block(CHEST, PUSHUP, [s(null, 15), s(null, 22)]),
  ]),
  entry(GYM, "2026-12-07", [
    block(CHEST, BENCH, [s(60, 10), s(65, 8), s(70, 6)]),
    block(CHEST, PUSHUP, [s(null, 15), s(null, 12)]),
  ]),
  entry(GYM, "2026-12-08", [block(BACK, ROW, [s(50, 10), s(55, 8)])]),
  entry(HOME, "2026-12-10", [block(null, PUSHUP, [s(null, 20)])]),
  entry(GYM, "2026-12-15", [block(BACK, ROW, [s(50, 10)])]),
];

describe("exerciseHistory", () => {
  it("lists every session of an exercise oldest first, across habits and splits", () => {
    expect(
      exerciseHistory(ENTRIES, PUSHUP).map((x) => [x.date, x.habitId, x.subtaskId]),
    ).toEqual([
      ["2026-12-07", GYM, CHEST],
      ["2026-12-10", HOME, null],
      ["2026-12-14", GYM, CHEST],
    ]);
  });

  it("is empty for an exercise never logged", () => {
    expect(exerciseHistory(ENTRIES, "squat")).toEqual([]);
  });
});

describe("lastSession", () => {
  it("copies from the latest earlier day of the same split", () => {
    const last = lastSession(ENTRIES, GYM, CHEST, "2026-12-14");
    expect(last?.date).toBe("2026-12-07");
    expect(last?.blocks.map((b) => b.exercise_id)).toEqual([BENCH, PUSHUP]);
  });

  it("skips newer days that trained another split", () => {
    // Tue 15 Dec trained Back, so Chest still copies Mon 14 Dec.
    expect(lastSession(ENTRIES, GYM, CHEST, "2026-12-17")?.date).toBe("2026-12-14");
  });

  it("only looks at days strictly before the date", () => {
    expect(lastSession(ENTRIES, GYM, BACK, "2026-12-15")?.date).toBe("2026-12-08");
    expect(lastSession(ENTRIES, GYM, CHEST, "2026-12-07")).toBeNull();
  });

  it("ignores blocks with no sets", () => {
    const withEmpty = [...ENTRIES, entry(GYM, "2026-12-16", [block(CHEST, BENCH, [])])];
    expect(lastSession(withEmpty, GYM, CHEST, "2026-12-17")?.date).toBe("2026-12-14");
  });

  it("never mixes habits", () => {
    expect(lastSession(ENTRIES, HOME, null, "2026-12-17")?.date).toBe("2026-12-10");
    expect(lastSession(ENTRIES, GYM, null, "2026-12-31")).toBeNull();
  });
});

describe("previousSession", () => {
  it("returns the most recent earlier session of the exercise", () => {
    expect(previousSession(ENTRIES, BENCH, "2026-12-14")).toEqual({
      date: "2026-12-07",
      habitId: GYM,
      subtaskId: CHEST,
      sets: [s(60, 10), s(65, 8), s(70, 6)],
    });
  });

  it("finds it in any habit or split", () => {
    const previous = previousSession(ENTRIES, PUSHUP, "2026-12-14");
    expect([previous?.date, previous?.habitId, previous?.subtaskId]).toEqual(["2026-12-10", HOME, null]);
  });

  it("is null before the first session", () => {
    expect(previousSession(ENTRIES, ROW, "2026-12-08")).toBeNull();
  });
});

describe("bestOf and priorBest", () => {
  it("keeps the heaviest weight and the most bodyweight reps apart", () => {
    expect(bestOf([s(60, 10), s(65, 8), s(70, 6), s(null, 12)])).toEqual({
      weight: 70,
      bodyweightReps: 12,
    });
    expect(bestOf([])).toEqual({ weight: null, bodyweightReps: null });
  });

  it("reads only dates before the given one", () => {
    expect(priorBest(ENTRIES, BENCH, "2026-12-14")).toEqual({ weight: 70, bodyweightReps: null });
    expect(priorBest(ENTRIES, BENCH, "2026-12-15")).toEqual({ weight: 72.5, bodyweightReps: null });
    expect(priorBest(ENTRIES, PUSHUP, "2026-12-14")).toEqual({ weight: null, bodyweightReps: 20 });
  });

  it("is null when there is no earlier date", () => {
    expect(priorBest(ENTRIES, BENCH, "2026-12-07")).toBeNull();
  });
});

describe("markPRs", () => {
  it("marks a set above the best so far, and not a tie (spec table)", () => {
    expect(markPRs([s(65, 8), s(72.5, 5), s(72.5, 4)], { weight: 70, bodyweightReps: null })).toEqual([
      false,
      true,
      false,
    ]);
  });

  it("raises the bar with every set in the session", () => {
    expect(markPRs([s(72.5, 5), s(75, 3), s(72.5, 6)], { weight: 70, bodyweightReps: null })).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("marks nothing in a first session", () => {
    expect(markPRs([s(60, 10), s(null, 15)], null)).toEqual([false, false]);
  });

  it("compares bodyweight sets by reps", () => {
    expect(
      markPRs([s(null, 15), s(null, 21), s(null, 21), s(null, 22)], { weight: null, bodyweightReps: 20 }),
    ).toEqual([false, true, false, true]);
  });

  it("does not call a first weighted set a record when only bodyweight came before", () => {
    expect(markPRs([s(10, 8)], { weight: null, bodyweightReps: 20 })).toEqual([false]);
  });
});

describe("sessionStats", () => {
  it("adds volume as weight × reps (spec example: 1,540 kg)", () => {
    expect(sessionStats([s(60, 10), s(65, 8), s(70, 6)])).toEqual({
      topWeight: 70,
      volume: 1540,
      topReps: 10,
      totalReps: 24,
    });
  });

  it("reads a bodyweight session by its reps", () => {
    expect(sessionStats([s(null, 15), s(null, 12)])).toEqual({
      topWeight: null,
      volume: 0,
      topReps: 15,
      totalReps: 27,
    });
  });
});

describe("formatKg and formatSets", () => {
  it("prints kg with a thousands comma and at most one decimal", () => {
    expect(formatKg(1540)).toBe("1,540");
    expect(formatKg(62.5)).toBe("62.5");
    expect(formatKg(0)).toBe("0");
  });

  it("prints sets as weight×reps, BW for bodyweight", () => {
    expect(formatSets([s(60, 10), s(62.5, 8), s(null, 12)])).toBe("60×10 · 62.5×8 · BW×12");
  });
});

describe("workoutSummary", () => {
  it("writes one line per split with volume and records", () => {
    // Bench: 600 + 520 + 362.5 + 290 = 1,772.5 kg; 72.5 beats the 70 from Dec 7.
    // Push-ups: 22 beats the 20 from Dec 10.
    expect(workoutSummary(ENTRIES[0], SPLITS, ENTRIES)).toEqual([
      "Chest · 2 exercises · 1,772.5 kg · ★ 2 PRs",
    ]);
  });

  it("shows no records in a first session", () => {
    expect(workoutSummary(ENTRIES[1], SPLITS, ENTRIES)).toEqual(["Chest · 2 exercises · 1,540 kg"]);
  });

  it("follows the habit's split order and hides deleted splits", () => {
    const mixed = entry(GYM, "2026-12-17", [
      block(BACK, ROW, [s(55, 8)]),
      block(CHEST, BENCH, [s(60, 5)]),
      block("deleted-split", BENCH, [s(40, 10)]),
    ]);
    // Row 55 ties the best from Dec 8, so it is not a record.
    expect(workoutSummary(mixed, SPLITS, [...ENTRIES, mixed])).toEqual([
      "Chest · 1 exercise · 300 kg",
      "Back · 1 exercise · 440 kg",
    ]);
  });

  it("calls a habit without splits Workout and drops a zero volume", () => {
    expect(workoutSummary(ENTRIES[3], [], ENTRIES)).toEqual(["Workout · 1 exercise · ★ 1 PR"]);
  });

  it("is empty for an entry with no workout", () => {
    expect(workoutSummary(entry(GYM, "2026-12-16", []), SPLITS, ENTRIES)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run src/lib/workout.test.ts`
Expected: FAIL. The suite cannot load: `Failed to load url ./workout (resolved id: ./workout) … Does the file exist?`

- [ ] **Step 3: Write the implementation**

Create `src/lib/workout.ts`:

```ts
/**
 * Workout maths for the exercise log: history, records and summaries, plus
 * the draft the entry dialog edits.
 *
 * Every set lives inside an entry's `workout` blocks, so the history of one
 * exercise is a walk over all entries — any habit, any split. Pure functions
 * over plain data; nothing here touches a store.
 */
import type { HabitEntry, Subtask, WorkoutBlock, WorkoutSet } from "@/lib/data/types";
import type { ISODate } from "@/lib/dates";

/** One exercise's sets on one day, with where they were logged. */
export type Session = { date: ISODate; habitId: string; subtaskId: string | null; sets: WorkoutSet[] };

/** The heaviest weight, and the most reps in a bodyweight set; null when there is none of that kind. */
export type Best = { weight: number | null; bodyweightReps: number | null };

/** Every logged block of one exercise, oldest first, across habits and splits. */
export function exerciseHistory(entries: HabitEntry[], exerciseId: string): Session[] {
  const sessions: Session[] = [];
  for (const entry of entries) {
    for (const block of entry.workout) {
      if (block.exercise_id !== exerciseId || block.sets.length === 0) continue;
      sessions.push({
        date: entry.date,
        habitId: entry.habit_id,
        subtaskId: block.subtask_id,
        sets: block.sets,
      });
    }
  }
  return sessions.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The latest day before `before` on which this habit logged sets for this
 * split — what a new session of the split copies its exercise list from.
 */
export function lastSession(
  entries: HabitEntry[],
  habitId: string,
  subtaskId: string | null,
  before: ISODate,
): { date: ISODate; blocks: WorkoutBlock[] } | null {
  let latest: { date: ISODate; blocks: WorkoutBlock[] } | null = null;
  for (const entry of entries) {
    if (entry.habit_id !== habitId || entry.date >= before) continue;
    if (latest && entry.date <= latest.date) continue;
    const blocks = entry.workout.filter((b) => b.subtask_id === subtaskId && b.sets.length > 0);
    if (blocks.length > 0) latest = { date: entry.date, blocks };
  }
  return latest;
}

/** The most recent earlier session of an exercise, in any split — the "Last time" line. */
export function previousSession(entries: HabitEntry[], exerciseId: string, before: ISODate): Session | null {
  const earlier = exerciseHistory(entries, exerciseId).filter((s) => s.date < before);
  return earlier.length > 0 ? earlier[earlier.length - 1] : null;
}

export function bestOf(sets: WorkoutSet[]): Best {
  let weight: number | null = null;
  let bodyweightReps: number | null = null;
  for (const set of sets) {
    if (set.weight === null) bodyweightReps = Math.max(bodyweightReps ?? 0, set.reps);
    else weight = Math.max(weight ?? 0, set.weight);
  }
  return { weight, bodyweightReps };
}

/** The best reached on any date before `before`; null when the exercise has no earlier date. */
export function priorBest(entries: HabitEntry[], exerciseId: string, before: ISODate): Best | null {
  const earlier = exerciseHistory(entries, exerciseId).filter((s) => s.date < before);
  return earlier.length > 0 ? bestOf(earlier.flatMap((s) => s.sets)) : null;
}

/**
 * Which of today's sets are records. A set has to beat the prior best and
 * every earlier set today, so a tie is not a record. Weighted sets compare
 * weight, bodyweight sets compare reps. With no earlier date there is nothing
 * to beat: a first session marks nothing.
 */
export function markPRs(sets: WorkoutSet[], prior: Best | null): boolean[] {
  if (!prior) return sets.map(() => false);
  let topWeight = prior.weight;
  let topReps = prior.bodyweightReps;
  return sets.map((set) => {
    if (set.weight === null) {
      const record = prior.bodyweightReps !== null && topReps !== null && set.reps > topReps;
      topReps = Math.max(topReps ?? 0, set.reps);
      return record;
    }
    const record = prior.weight !== null && topWeight !== null && set.weight > topWeight;
    topWeight = Math.max(topWeight ?? 0, set.weight);
    return record;
  });
}

/** Volume counts weighted sets only; a bodyweight-only session reads by its reps. */
export function sessionStats(sets: WorkoutSet[]): {
  topWeight: number | null;
  volume: number;
  topReps: number;
  totalReps: number;
} {
  return {
    topWeight: bestOf(sets).weight,
    volume: sets.reduce((sum, set) => sum + (set.weight ?? 0) * set.reps, 0),
    topReps: sets.reduce((max, set) => Math.max(max, set.reps), 0),
    totalReps: sets.reduce((sum, set) => sum + set.reps, 0),
  };
}

/** "1,540" — a thousands comma and at most one decimal. */
export function formatKg(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/** "60×10 · 62.5×8 · BW×12" */
export function formatSets(sets: WorkoutSet[]): string {
  return sets
    .map((set) => `${set.weight === null ? "BW" : formatKg(set.weight)}×${set.reps}`)
    .join(" · ");
}

/**
 * One line per split in an entry's workout, for Journal and Weekly cards:
 * "Chest · 4 exercises · 1,540 kg · ★ 1 PR". Splits follow the habit's order
 * and blocks without a split read "Workout". Blocks of a deleted split are
 * left out, as the entry dialog hides them.
 */
export function workoutSummary(
  entry: HabitEntry,
  subtasks: Subtask[],
  allEntries: HabitEntry[],
): string[] {
  const groups: { id: string | null; label: string }[] = [
    ...subtasks.map((s) => ({ id: s.id, label: s.name })),
    { id: null, label: "Workout" },
  ];
  const lines: string[] = [];
  for (const group of groups) {
    const blocks = entry.workout.filter((b) => b.subtask_id === group.id && b.sets.length > 0);
    if (blocks.length === 0) continue;
    const volume = blocks.reduce((sum, b) => sum + sessionStats(b.sets).volume, 0);
    const records = blocks.reduce(
      (sum, b) =>
        sum + markPRs(b.sets, priorBest(allEntries, b.exercise_id, entry.date)).filter(Boolean).length,
      0,
    );
    const parts = [group.label, `${blocks.length} ${blocks.length === 1 ? "exercise" : "exercises"}`];
    if (volume > 0) parts.push(`${formatKg(volume)} kg`);
    if (records > 0) parts.push(`★ ${records} ${records === 1 ? "PR" : "PRs"}`);
    lines.push(parts.join(" · "));
  }
  return lines;
}
```

- [ ] **Step 4: Run the test to make sure it passes**

Run: `npx vitest run src/lib/workout.test.ts`
Expected: PASS, 27 tests.

- [ ] **Step 5: Run the checks**

Run: `npm test`, then `npx tsc --noEmit`, then `npm run lint`.
Expected: all tests pass; tsc prints nothing; lint prints `✔ No ESLint warnings or errors`.

- [ ] **Step 6: Commit**

```bash
git add src/lib/workout.ts src/lib/workout.test.ts
git commit -m "$(cat <<'EOF'
Add workout history, record and summary helpers

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

### Task 16: Workout draft helpers

**Files:**
- Modify: `src/lib/workout.ts` (one import, then append a section at the end)
- Test: `src/lib/workout-draft.test.ts` (create)

**Interfaces:**
- Consumes: `lastSession`, `Session` (Task 15); `normalizeSet(raw: unknown): WorkoutSet | null` and `MAX_WEIGHT = 1000` from `@/lib/data/normalize` (Task 1; that module has no Supabase import).
- Produces (list E2):
  - `type DraftSet = { weight: string; reps: string; confirmed: boolean; hint: WorkoutSet | null }`
  - `type DraftBlock = { key: string; subtaskId: string | null; exerciseId: string; sets: DraftSet[] }` — `key` comes from `crypto.randomUUID()`.
  - `draftFromBlocks(blocks: WorkoutBlock[]): DraftBlock[]` — saved sets open confirmed, `hint: null`.
  - `draftFromPrevious(blocks: WorkoutBlock[], subtaskId: string | null): DraftBlock[]` — unconfirmed, empty fields, `hint` = the old set.
  - `newBlock(exerciseId: string, subtaskId: string | null, previous: Session | null): DraftBlock`
  - `confirmSet(set: DraftSet): DraftSet` — `confirmed: true`; each empty field takes the hint's value (`""` when the hint's weight is null).
  - `addSet(block: DraftBlock): DraftBlock` — appends an unconfirmed row hinting the last row (its `draftSetValue`, else its hint).
  - `draftSetValue(set: DraftSet): WorkoutSet | null`
  - `blocksFromDraft(draft: DraftBlock[]): WorkoutBlock[]`
- Produces (Phase 3 additions, used by Task 17 only):
  - `editSet(set: DraftSet, field: "weight" | "reps", value: string): DraftSet` — typing logs the row; the other empty field takes the hint; the hint is dropped.
  - `stepWeight(set: DraftSet, delta: number): DraftSet` — the − / + buttons; clamps to 0–1000 kg.
  - `workoutGroups(subtasks: Subtask[], doneSubtasks: string[]): (string | null)[]`
  - `isShownBlock(block: WorkoutBlock, subtasks: Subtask[]): boolean`
  - `prefillGroups(draft: DraftBlock[], groups: (string | null)[], entries: HabitEntry[], habitId: string, date: ISODate): { draft: DraftBlock[]; copiedFrom: Record<string, ISODate> }`
  - `workoutForSave(saved: WorkoutBlock[], draft: DraftBlock[], groups: (string | null)[], subtasks: Subtask[]): WorkoutBlock[]`

Why `editSet` drops the hint: `draftSetValue` fills an empty field from the hint. If the hint stayed, a user who clears the weight of a logged 60×8 row would still save 60 kg. Dropping the hint on the first keystroke makes a cleared weight mean bodyweight.

- [ ] **Step 1: Write the failing test**

Create `src/lib/workout-draft.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { HabitEntry, Subtask, WorkoutBlock, WorkoutSet } from "./data/types";
import {
  addSet,
  blocksFromDraft,
  confirmSet,
  draftFromBlocks,
  draftFromPrevious,
  draftSetValue,
  editSet,
  isShownBlock,
  newBlock,
  prefillGroups,
  stepWeight,
  workoutForSave,
  workoutGroups,
  type DraftBlock,
  type DraftSet,
  type Session,
} from "./workout";

const s = (weight: number | null, reps: number): WorkoutSet => ({ weight, reps });

/** A copied row: empty inputs, last time's set as the placeholder. */
const hinted = (hint: WorkoutSet | null): DraftSet => ({ weight: "", reps: "", confirmed: false, hint });

/** A logged row with typed values. */
const typed = (weight: string, reps: string, hint: WorkoutSet | null = null): DraftSet => ({
  weight,
  reps,
  confirmed: true,
  hint,
});

const block = (subtaskId: string | null, exerciseId: string, sets: WorkoutSet[]): WorkoutBlock => ({
  subtask_id: subtaskId,
  exercise_id: exerciseId,
  sets,
});

function entry(date: string, workout: WorkoutBlock[], habitId = "gym"): HabitEntry {
  return {
    id: `${habitId}-${date}`,
    habit_id: habitId,
    user_id: "user-1",
    date,
    completed: false,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout,
    created_at: "",
    updated_at: "",
  };
}

function split(id: string, name: string, position: number): Subtask {
  return {
    id,
    habit_id: "gym",
    user_id: "user-1",
    name,
    position,
    image_path: null,
    created_at: "",
    updated_at: "",
  };
}

const SPLITS = [split("chest", "Chest", 0), split("back", "Back", 1), split("legs", "Legs", 2)];

describe("opening a draft", () => {
  it("opens saved sets as confirmed rows", () => {
    const draft = draftFromBlocks([
      block("chest", "bench", [s(60, 10), s(null, 12)]),
      block("chest", "pushup", [s(null, 15)]),
    ]);
    expect(draft[0]).toMatchObject({
      subtaskId: "chest",
      exerciseId: "bench",
      sets: [typed("60", "10"), typed("", "12")],
    });
    expect(draft[1].sets).toEqual([typed("", "15")]);
    expect(draft[0].key).not.toBe(draft[1].key);
  });

  it("copies a previous session as unconfirmed, hinted rows", () => {
    const draft = draftFromPrevious([block("chest", "bench", [s(60, 10), s(62.5, 8)])], "chest");
    expect(draft[0]).toMatchObject({
      subtaskId: "chest",
      exerciseId: "bench",
      sets: [hinted(s(60, 10)), hinted(s(62.5, 8))],
    });
  });

  it("starts a new exercise from its last session, or with one empty row", () => {
    const previous: Session = {
      date: "2026-12-07",
      habitId: "gym",
      subtaskId: "chest",
      sets: [s(60, 10), s(65, 8)],
    };
    expect(newBlock("bench", "chest", previous)).toMatchObject({
      subtaskId: "chest",
      exerciseId: "bench",
      sets: [hinted(s(60, 10)), hinted(s(65, 8))],
    });
    expect(newBlock("bench", null, null).sets).toEqual([hinted(null)]);
  });
});

describe("editing sets", () => {
  it("confirms a copied row with last time's values", () => {
    expect(confirmSet(hinted(s(62.5, 8)))).toEqual(typed("62.5", "8", s(62.5, 8)));
    expect(confirmSet({ ...hinted(s(62.5, 8)), reps: "6" })).toEqual(typed("62.5", "6", s(62.5, 8)));
    expect(confirmSet(hinted(s(null, 12)))).toEqual(typed("", "12", s(null, 12)));
    expect(confirmSet(hinted(null))).toEqual(typed("", ""));
  });

  it("logs a row when the user types into it", () => {
    // Typing 8 reps over a copied 60×10 keeps last time's 60 kg.
    expect(editSet(hinted(s(60, 10)), "reps", "8")).toEqual(typed("60", "8"));
  });

  it("keeps a cleared weight clear, which makes it a bodyweight set", () => {
    const cleared = editSet(typed("60", "8", s(60, 10)), "weight", "");
    expect(cleared).toEqual(typed("", "8"));
    expect(draftSetValue(cleared)).toEqual(s(null, 8));
  });

  it("steps the weight by 2.5 kg from what the row shows", () => {
    expect(stepWeight(hinted(s(60, 10)), 2.5)).toEqual(typed("62.5", "10"));
    expect(stepWeight(hinted(null), 2.5)).toEqual(typed("2.5", ""));
    expect(stepWeight(typed("2.5", "10"), -2.5).weight).toBe("0");
    expect(stepWeight(typed("0", "10"), -2.5).weight).toBe("0");
    expect(stepWeight(typed("999", "1"), 2.5).weight).toBe("1000");
    expect(stepWeight(typed("62,5", "8"), 2.5).weight).toBe("65");
  });

  it("adds a row hinting the row above", () => {
    const logged: DraftBlock = { key: "k1", subtaskId: "chest", exerciseId: "bench", sets: [typed("65", "8")] };
    expect(addSet(logged).sets).toEqual([typed("65", "8"), hinted(s(65, 8))]);
    expect(addSet({ ...logged, sets: [hinted(s(70, 6))] }).sets[1]).toEqual(hinted(s(70, 6)));
    expect(addSet({ ...logged, sets: [hinted(null)] }).sets[1]).toEqual(hinted(null));
    expect(addSet({ ...logged, sets: [] }).sets).toEqual([hinted(null)]);
  });
});

describe("draftSetValue", () => {
  it("stores nothing for an unconfirmed row", () => {
    expect(draftSetValue(hinted(s(60, 10)))).toBeNull();
  });

  it("reads typed values, blanks as bodyweight, and falls back to the hint", () => {
    expect(draftSetValue(typed("62.5", "8"))).toEqual(s(62.5, 8));
    expect(draftSetValue(typed(" 60 ", " 10 "))).toEqual(s(60, 10));
    expect(draftSetValue(typed("62,5", "8"))).toEqual(s(62.5, 8));
    expect(draftSetValue(typed("", "12"))).toEqual(s(null, 12));
    expect(draftSetValue(typed("", "", s(60, 10)))).toEqual(s(60, 10));
  });

  it("rejects values out of range", () => {
    expect(draftSetValue(typed("60", "0"))).toBeNull();
    expect(draftSetValue(typed("60", ""))).toBeNull();
    expect(draftSetValue(typed("60", "1000"))).toBeNull();
    expect(draftSetValue(typed("1200", "5"))).toBeNull();
    expect(draftSetValue(typed("sixty", "5"))).toBeNull();
  });
});

describe("blocksFromDraft", () => {
  it("keeps confirmed valid sets and drops exercises left with none", () => {
    const draft: DraftBlock[] = [
      {
        key: "a",
        subtaskId: "chest",
        exerciseId: "bench",
        sets: [typed("60", "10"), hinted(s(65, 8)), typed("", "", s(70, 6))],
      },
      { key: "b", subtaskId: "chest", exerciseId: "fly", sets: [hinted(s(15, 12))] },
      { key: "c", subtaskId: null, exerciseId: "pushup", sets: [typed("", "15"), typed("", "0")] },
    ];
    expect(blocksFromDraft(draft)).toEqual([
      block("chest", "bench", [s(60, 10), s(70, 6)]),
      block(null, "pushup", [s(null, 15)]),
    ]);
  });
});

describe("groups", () => {
  it("lists ticked splits in the habit's order, or one group without splits", () => {
    expect(workoutGroups(SPLITS, ["legs", "chest"])).toEqual(["chest", "legs"]);
    expect(workoutGroups(SPLITS, [])).toEqual([]);
    expect(workoutGroups(SPLITS, ["deleted-split"])).toEqual([]);
    expect(workoutGroups([], [])).toEqual([null]);
  });

  it("shows saved blocks of live splits only", () => {
    expect(isShownBlock(block("chest", "bench", [s(60, 10)]), SPLITS)).toBe(true);
    expect(isShownBlock(block("deleted-split", "bench", [s(60, 10)]), SPLITS)).toBe(false);
    expect(isShownBlock(block(null, "bench", [s(60, 10)]), SPLITS)).toBe(false);
    expect(isShownBlock(block(null, "bench", [s(60, 10)]), [])).toBe(true);
  });
});

describe("prefillGroups", () => {
  const history = [
    entry("2026-12-07", [
      block("chest", "bench", [s(60, 10), s(65, 8)]),
      block("chest", "pushup", [s(null, 15)]),
    ]),
    entry("2026-12-08", [block("back", "row", [s(50, 10)])]),
  ];

  it("copies the last session into groups with nothing in the draft", () => {
    const saved: DraftBlock[] = [{ key: "k", subtaskId: "back", exerciseId: "row", sets: [typed("55", "8")] }];
    const { draft, copiedFrom } = prefillGroups(saved, ["chest", "back"], history, "gym", "2026-12-14");
    expect(draft.map((b) => [b.subtaskId, b.exerciseId])).toEqual([
      ["back", "row"],
      ["chest", "bench"],
      ["chest", "pushup"],
    ]);
    expect(draft[1].sets).toEqual([hinted(s(60, 10)), hinted(s(65, 8))]);
    expect(copiedFrom).toEqual({ chest: "2026-12-07" });
  });

  it("leaves a split with no earlier session empty", () => {
    expect(prefillGroups([], ["legs"], history, "gym", "2026-12-14")).toEqual({ draft: [], copiedFrom: {} });
  });

  it("keys a habit without splits as day", () => {
    const home = [entry("2026-12-10", [block(null, "pushup", [s(null, 20)])], "home")];
    const { draft, copiedFrom } = prefillGroups([], [null], home, "home", "2026-12-17");
    expect(copiedFrom).toEqual({ day: "2026-12-10" });
    expect(draft[0]).toMatchObject({ subtaskId: null, exerciseId: "pushup", sets: [hinted(s(null, 20))] });
  });
});

describe("workoutForSave", () => {
  it("saves ticked splits, drops unticked ones, and keeps deleted splits' blocks", () => {
    const saved = [
      block("chest", "bench", [s(60, 10)]),
      block("back", "row", [s(50, 10)]),
      block("deleted-split", "squat", [s(80, 5)]),
    ];
    const draft: DraftBlock[] = [
      { key: "1", subtaskId: "chest", exerciseId: "bench", sets: [typed("62.5", "8"), hinted(s(65, 8))] },
      { key: "2", subtaskId: "back", exerciseId: "row", sets: [typed("50", "10")] },
    ];
    // Back was unticked before saving.
    expect(workoutForSave(saved, draft, ["chest"], SPLITS)).toEqual([
      block("chest", "bench", [s(62.5, 8)]),
      block("deleted-split", "squat", [s(80, 5)]),
    ]);
  });

  it("saves the one group of a habit without splits", () => {
    const saved = [block(null, "pushup", [s(null, 15)]), block("old-split", "row", [s(40, 10)])];
    const draft: DraftBlock[] = [{ key: "3", subtaskId: null, exerciseId: "pushup", sets: [typed("", "18")] }];
    expect(workoutForSave(saved, draft, [null], [])).toEqual([
      block(null, "pushup", [s(null, 18)]),
      block("old-split", "row", [s(40, 10)]),
    ]);
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run src/lib/workout-draft.test.ts`
Expected: FAIL. The tests error with `TypeError: … is not a function` (for example `draftFromBlocks`), because `workout.ts` does not export the draft helpers yet.

- [ ] **Step 3: Import the set normalizer**

In `src/lib/workout.ts`, replace:

```ts
import type { HabitEntry, Subtask, WorkoutBlock, WorkoutSet } from "@/lib/data/types";
```

with:

```ts
import { MAX_WEIGHT, normalizeSet } from "@/lib/data/normalize";
import type { HabitEntry, Subtask, WorkoutBlock, WorkoutSet } from "@/lib/data/types";
```

- [ ] **Step 4: Append the draft section**

Add this at the end of `src/lib/workout.ts`, after `workoutSummary`, with one blank line between:

```ts
// --- draft (entry dialog) ---------------------------------------------------

/**
 * A set as the entry dialog edits it. Inputs hold strings so a half-typed
 * "62." survives a render. An unconfirmed set shows last session's values as
 * placeholders (`hint`) and is never saved.
 */
export type DraftSet = { weight: string; reps: string; confirmed: boolean; hint: WorkoutSet | null };
export type DraftBlock = { key: string; subtaskId: string | null; exerciseId: string; sets: DraftSet[] };

const emptySet = (hint: WorkoutSet | null): DraftSet => ({ weight: "", reps: "", confirmed: false, hint });

/** Reads "62,5" from a comma keyboard as 62.5. */
const toNumber = (text: string) => Number(text.trim().replace(",", "."));

/** Saved blocks as the dialog opens them: every set already confirmed. */
export function draftFromBlocks(blocks: WorkoutBlock[]): DraftBlock[] {
  return blocks.map((block) => ({
    key: crypto.randomUUID(),
    subtaskId: block.subtask_id,
    exerciseId: block.exercise_id,
    sets: block.sets.map((set) => ({
      weight: set.weight === null ? "" : String(set.weight),
      reps: String(set.reps),
      confirmed: true,
      hint: null,
    })),
  }));
}

/** Last session's blocks as a fresh start: same exercises and set count, values as placeholders. */
export function draftFromPrevious(blocks: WorkoutBlock[], subtaskId: string | null): DraftBlock[] {
  return blocks.map((block) => ({
    key: crypto.randomUUID(),
    subtaskId,
    exerciseId: block.exercise_id,
    sets: block.sets.map((set) => emptySet(set)),
  }));
}

/** A newly added exercise: one hinted row per set of its last session, or one empty row. */
export function newBlock(exerciseId: string, subtaskId: string | null, previous: Session | null): DraftBlock {
  return {
    key: crypto.randomUUID(),
    subtaskId,
    exerciseId,
    sets: previous ? previous.sets.map((set) => emptySet(set)) : [emptySet(null)],
  };
}

/** ✓ on a row: log it, filling each empty field with last time's value. */
export function confirmSet(set: DraftSet): DraftSet {
  const { hint } = set;
  return {
    ...set,
    confirmed: true,
    weight:
      set.weight.trim() === "" && hint && hint.weight !== null ? String(hint.weight) : set.weight,
    reps: set.reps.trim() === "" && hint ? String(hint.reps) : set.reps,
  };
}

/**
 * Typing into a row logs it too. The other empty field takes the hint, then
 * the hint goes, so a field the user clears stays clear — a cleared weight is
 * a bodyweight set.
 */
export function editSet(set: DraftSet, field: "weight" | "reps", value: string): DraftSet {
  const filled = confirmSet(set);
  return field === "weight"
    ? { ...filled, weight: value, hint: null }
    : { ...filled, reps: value, hint: null };
}

/** − / + beside the weight: step from what the row shows (typed, else hinted, else 0), within 0–1000 kg. */
export function stepWeight(set: DraftSet, delta: number): DraftSet {
  const shown = toNumber(confirmSet(set).weight || "0");
  const base = Number.isFinite(shown) ? shown : 0;
  const next = Math.min(MAX_WEIGHT, Math.max(0, Math.round((base + delta) * 100) / 100));
  return editSet(set, "weight", String(next));
}

/** "+ set": a new row hinting the row above — its logged value, else its own hint. */
export function addSet(block: DraftBlock): DraftBlock {
  const last = block.sets[block.sets.length - 1];
  const hint = last ? (draftSetValue(last) ?? last.hint) : null;
  return { ...block, sets: [...block.sets, emptySet(hint)] };
}

/** The set a row stores, or null when it is unconfirmed or out of range. */
export function draftSetValue(set: DraftSet): WorkoutSet | null {
  if (!set.confirmed) return null;
  const filled = confirmSet(set);
  const weight = filled.weight.trim();
  return normalizeSet({
    weight: weight === "" ? null : toNumber(weight),
    reps: toNumber(filled.reps),
  });
}

/** Confirmed, valid sets only; an exercise left with none is dropped. */
export function blocksFromDraft(draft: DraftBlock[]): WorkoutBlock[] {
  return draft.flatMap((block) => {
    const sets = block.sets
      .map((set) => draftSetValue(set))
      .filter((set): set is WorkoutSet => set !== null);
    return sets.length > 0
      ? [{ subtask_id: block.subtaskId, exercise_id: block.exerciseId, sets }]
      : [];
  });
}

/** The groups the log shows: ticked splits in the habit's order, or one group for a habit without splits. */
export function workoutGroups(subtasks: Subtask[], doneSubtasks: string[]): (string | null)[] {
  if (subtasks.length === 0) return [null];
  return subtasks.filter((s) => doneSubtasks.includes(s.id)).map((s) => s.id);
}

/** Whether a saved block belongs in the dialog: a live split, or the one group of a habit without splits. */
export function isShownBlock(block: WorkoutBlock, subtasks: Subtask[]): boolean {
  return block.subtask_id === null
    ? subtasks.length === 0
    : subtasks.some((s) => s.id === block.subtask_id);
}

/**
 * Copy the last session into each group that has nothing in the draft yet.
 * `copiedFrom` is keyed by split id, or "day" for a habit without splits.
 */
export function prefillGroups(
  draft: DraftBlock[],
  groups: (string | null)[],
  entries: HabitEntry[],
  habitId: string,
  date: ISODate,
): { draft: DraftBlock[]; copiedFrom: Record<string, ISODate> } {
  let next = draft;
  const copiedFrom: Record<string, ISODate> = {};
  for (const group of groups) {
    if (next.some((block) => block.subtaskId === group)) continue;
    const last = lastSession(entries, habitId, group, date);
    if (!last) continue;
    next = [...next, ...draftFromPrevious(last.blocks, group)];
    copiedFrom[group ?? "day"] = last.date;
  }
  return { draft: next, copiedFrom };
}

/**
 * What a workout entry stores on save: the visible groups' confirmed sets,
 * plus saved blocks of splits that no longer exist — hidden, but kept so lift
 * history survives a deleted split. Blocks of a split the user unticked go.
 */
export function workoutForSave(
  saved: WorkoutBlock[],
  draft: DraftBlock[],
  groups: (string | null)[],
  subtasks: Subtask[],
): WorkoutBlock[] {
  const visible = draft.filter((block) => groups.includes(block.subtaskId));
  const hidden = saved.filter((block) => !isShownBlock(block, subtasks));
  return [...blocksFromDraft(visible), ...hidden];
}
```

- [ ] **Step 5: Run the tests to make sure they pass**

Run: `npx vitest run src/lib/workout-draft.test.ts src/lib/workout.test.ts`
Expected: PASS, 19 + 27 tests.

- [ ] **Step 6: Run the checks**

Run: `npm test`, then `npx tsc --noEmit`, then `npm run lint`.
Expected: all tests pass; tsc prints nothing; lint prints `✔ No ESLint warnings or errors`.

- [ ] **Step 7: Commit**

```bash
git add src/lib/workout.ts src/lib/workout-draft.test.ts
git commit -m "$(cat <<'EOF'
Add the workout draft helpers for the entry dialog

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

### Task 17: Log sets per exercise in the entry dialog

**Files:**
- Modify: `src/components/ui/icons.tsx` (append `StarIcon`)
- Create: `src/components/entries/WorkoutLog.tsx`
- Modify: `src/components/entries/EntryDialog.tsx` (imports, props, draft state, `toggleSubtask`, `handleSave`, render)
- Modify: `src/components/HabitTracker.tsx` (`<EntryDialog>` props)

**Interfaces:**
- Consumes:
  - Task 16: `draftFromBlocks`, `prefillGroups`, `workoutForSave`, `workoutGroups`, `isShownBlock`, `addSet`, `confirmSet`, `draftSetValue`, `editSet`, `newBlock`, `stepWeight`, `DraftBlock`, `DraftSet`.
  - Task 15: `formatKg`, `formatSets`, `markPRs`, `previousSession`, `priorBest`.
  - Task 14: `data.exercises: Exercise[]`, `data.addExercise(name: string): Promise<Exercise | null>`.
  - Task 12: `type EntryTarget = { habit: Habit; date: ISODate; focus?: string }`. `focus` is a subtask id, or `"day"` for a habit without splits.
  - Task 7: `MinusIcon` in `icons.tsx`. Task 1: `exerciseKey` (re-exported by `@/lib/data`), `HabitEntry.workout`, and the line `workout: [],` in `EntryDialog.handleSave`.
- Produces:
  - `StarIcon({ className, style })` in `src/components/ui/icons.tsx`.
  - `WorkoutLog(props: { habit: Habit; date: ISODate; groups: (string | null)[]; subtasks: Subtask[]; draft: DraftBlock[]; onChange: (next: DraftBlock[]) => void; copiedFrom: Record<string, ISODate>; history: HabitEntry[]; exercises: Exercise[]; onCreateExercise: (name: string) => Promise<Exercise | null>; color: string })`. Each group renders in an element with id `workout-${subtaskId ?? "day"}`.
  - `EntryDialog` gains props `history: HabitEntry[]`, `exercises: Exercise[]` and `onCreateExercise: (name: string) => Promise<Exercise | null>`. It scrolls to `#workout-${target.focus}` on mount.

Save rules this task implements (spec §4, contracts "WorkoutLog"):

1. A workout habit stores `blocksFromDraft` for the visible groups, plus saved blocks whose `subtask_id` is not a live subtask. Those stay hidden but kept, so lift history survives a deleted split.
2. Blocks of a split the user unticked are dropped. The draft keeps them while the dialog is open, so an accidental untick and re-tick loses nothing.
3. A habit that is not tracked as a workout saves `entry.workout` unchanged. Switching a habit away from Workout never deletes logged sets.
4. A split ticked with nothing in the draft copies its last session (`prefillGroups`), on open and on tick.

- [ ] **Step 1: Add `StarIcon`**

Append to the end of `src/components/ui/icons.tsx`:

```tsx
export function StarIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path
        d="m10 2.75 2.2 4.6 5.05.7-3.65 3.55.88 5L10 14.2l-4.48 2.4.88-5L2.75 8.05l5.05-.7L10 2.75Z"
        fill="currentColor"
      />
    </svg>
  );
}
```

- [ ] **Step 2: Create `WorkoutLog`**

How the component is built:

- `WorkoutLog` renders the "Workout" heading, then one group per entry in `groups`. With no ticked split it shows "Tick a split above to log its exercises."
- `ExerciseCard` shows the name (or "Unknown exercise" for an id missing from `exercises`), "best 70 kg" from `priorBest`, and "Last time · Dec 7 · 60×10 · 65×8 · 70×6" from `previousSession`. Then it shows the set rows and "+ set". Removing a card's last row removes the exercise.
- `SetRow`: number, − / weight / + (2.5 kg steps), × reps, ✓, ★ PR, ×. Grey placeholders show the hint. A logged row that is out of range gets a red border and a "Not saved" title.
- `AddExercise` is a combobox. It suggests up to 6 names, most recently logged first, and leaves out exercises already in the group. ↑ / ↓ move the highlight. Enter picks the highlighted option, else the exact name match, else creates the typed name. The Modal catches Escape in its capture phase and closes the dialog, so the combobox does not handle Escape.
- The row fits a 390 px phone: 16 + 28 + 56 + 28 + 8 + 48 + 32 + 36 + 28 px of controls plus 8 gaps of 4 px is 312 px. The card's inner width there is 324 px.

Create `src/components/entries/WorkoutLog.tsx`:

```tsx
"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CheckIcon, CloseIcon, MinusIcon, PlusIcon, StarIcon } from "@/components/ui/icons";
import {
  exerciseKey,
  type Exercise,
  type Habit,
  type HabitEntry,
  type Subtask,
  type WorkoutSet,
} from "@/lib/data";
import { formatShortDate, type ISODate } from "@/lib/dates";
import {
  addSet,
  confirmSet,
  draftSetValue,
  editSet,
  formatKg,
  formatSets,
  markPRs,
  newBlock,
  previousSession,
  priorBest,
  stepWeight,
  type DraftBlock,
  type DraftSet,
} from "@/lib/workout";

/** What one tap of − / + beside a weight moves it by. */
const WEIGHT_STEP = 2.5;

const inputClass =
  "w-full rounded-sm border border-line-strong bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent";

const fieldClass =
  "tabular h-8 min-w-0 shrink-0 rounded-xs border bg-surface px-1 text-center text-[14.5px] text-ink placeholder:text-muted/60 transition-colors duration-150 focus:border-accent";

/**
 * The exercise log inside the entry dialog: one group per ticked split (or one
 * for a habit without splits), each a list of exercise cards. It edits a draft
 * the dialog owns and saves; only confirmed sets are ever stored.
 */
export function WorkoutLog({
  habit,
  date,
  groups,
  subtasks,
  draft,
  onChange,
  copiedFrom,
  history,
  exercises,
  onCreateExercise,
  color,
}: {
  habit: Habit;
  date: ISODate;
  /** Ticked split ids in subtask order, or [null] for a habit without splits. */
  groups: (string | null)[];
  subtasks: Subtask[];
  draft: DraftBlock[];
  onChange: (next: DraftBlock[]) => void;
  /** Group key (subtaskId ?? "day") → the date its list was copied from. */
  copiedFrom: Record<string, ISODate>;
  history: HabitEntry[];
  exercises: Exercise[];
  onCreateExercise: (name: string) => Promise<Exercise | null>;
  color: string;
}) {
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises]);

  // When each exercise was last logged, so suggestions lead with recent ones.
  const lastUsed = useMemo(() => {
    const map = new Map<string, ISODate>();
    for (const entry of history) {
      for (const block of entry.workout) {
        const seen = map.get(block.exercise_id);
        if (!seen || entry.date > seen) map.set(block.exercise_id, entry.date);
      }
    }
    return map;
  }, [history]);

  // Creating an exercise waits on the store. Its card joins the draft as the
  // draft is when that returns, not as it was when Enter was pressed.
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  }, [draft]);

  /** Swap one card for `next`; null removes it. */
  const replaceBlock = (key: string, next: DraftBlock | null) =>
    onChange(draft.flatMap((block) => (block.key !== key ? [block] : next ? [next] : [])));

  const addExercise = (exercise: Exercise, group: string | null) => {
    const current = latest.current;
    if (current.some((b) => b.subtaskId === group && b.exerciseId === exercise.id)) return;
    onChange([...current, newBlock(exercise.id, group, previousSession(history, exercise.id, date))]);
  };

  const heading = (
    <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">Workout</h3>
  );

  if (groups.length === 0) {
    return (
      <section className="space-y-1.5">
        {heading}
        <p className="text-[13.5px] text-muted">Tick a split above to log its exercises.</p>
      </section>
    );
  }

  return (
    <section className="space-y-6" aria-label={`${habit.name} workout`}>
      {heading}
      {groups.map((group) => {
        const key = group ?? "day";
        const blocks = draft.filter((b) => b.subtaskId === group);
        const title =
          group === null ? "Exercises" : (subtasks.find((s) => s.id === group)?.name ?? "Split");
        const copied = copiedFrom[key];
        const pending = blocks.some((b) => b.sets.some((set) => !set.confirmed));

        return (
          <div key={key} id={`workout-${key}`} className="scroll-mt-4 space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h4 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h4>
              {copied && (
                <span className="text-[13px] text-muted">copied from {formatShortDate(copied)}</span>
              )}
            </div>
            {copied && pending && (
              <p className="text-[13px] leading-relaxed text-muted">
                Grey numbers are last session. Tap ✓ to log a set as it was, or type over it.
                Sets you leave grey are not saved.
              </p>
            )}

            {blocks.map((block) => (
              <ExerciseCard
                key={block.key}
                block={block}
                name={names.get(block.exerciseId) ?? "Unknown exercise"}
                date={date}
                history={history}
                color={color}
                onChange={(next) => replaceBlock(block.key, next)}
              />
            ))}

            <AddExercise
              title={title}
              exercises={exercises}
              taken={new Set(blocks.map((b) => b.exerciseId))}
              lastUsed={lastUsed}
              onPick={(exercise) => addExercise(exercise, group)}
              onCreate={async (name) => {
                const exercise = await onCreateExercise(name);
                if (exercise) addExercise(exercise, group);
              }}
            />
          </div>
        );
      })}
    </section>
  );
}

function ExerciseCard({
  block,
  name,
  date,
  history,
  color,
  onChange,
}: {
  block: DraftBlock;
  name: string;
  date: ISODate;
  history: HabitEntry[];
  color: string;
  /** null removes the exercise. */
  onChange: (next: DraftBlock | null) => void;
}) {
  const prior = useMemo(
    () => priorBest(history, block.exerciseId, date),
    [history, block.exerciseId, date],
  );
  const previous = useMemo(
    () => previousSession(history, block.exerciseId, date),
    [history, block.exerciseId, date],
  );

  // markPRs reads logged sets only; walk its answers back onto their rows.
  const values = block.sets.map((set) => draftSetValue(set));
  const flags = markPRs(
    values.filter((value): value is WorkoutSet => value !== null),
    prior,
  );
  let flagIndex = 0;
  const records = values.map((value) => (value === null ? false : flags[flagIndex++]));

  const best = !prior
    ? null
    : prior.weight !== null
      ? `best ${formatKg(prior.weight)} kg`
      : prior.bodyweightReps !== null
        ? `best ${prior.bodyweightReps} reps`
        : null;

  const updateSet = (index: number, next: DraftSet) =>
    onChange({ ...block, sets: block.sets.map((set, i) => (i === index ? next : set)) });

  const removeSet = (index: number) => {
    const sets = block.sets.filter((_, i) => i !== index);
    // Removing the last row takes the exercise with it.
    onChange(sets.length > 0 ? { ...block, sets } : null);
  };

  return (
    <div className="rounded-sm border border-line-strong bg-surface px-3 py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="truncate text-[15px] font-medium text-ink">{name}</p>
        {best && <p className="tabular shrink-0 text-[13px] text-muted">{best}</p>}
      </div>
      <p className="tabular text-[13px] text-muted">
        {previous
          ? `Last time · ${formatShortDate(previous.date)} · ${formatSets(previous.sets)}`
          : "First time. Nothing to beat yet."}
      </p>

      <ol className="mt-2 space-y-1.5">
        {block.sets.map((set, index) => (
          <SetRow
            key={index}
            index={index}
            set={set}
            record={records[index]}
            color={color}
            onChange={(next) => updateSet(index, next)}
            onRemove={() => removeSet(index)}
          />
        ))}
      </ol>

      <Button
        variant="ghost"
        size="sm"
        className="mt-1.5 -ml-1"
        onClick={() => onChange(addSet(block))}
      >
        <PlusIcon className="h-[15px] w-[15px]" />
        set
      </Button>
    </div>
  );
}

function SetRow({
  index,
  set,
  record,
  color,
  onChange,
  onRemove,
}: {
  index: number;
  set: DraftSet;
  record: boolean;
  color: string;
  onChange: (next: DraftSet) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  // Logged, but out of range: the save would drop it, so say so.
  const invalid = set.confirmed && draftSetValue(set) === null;
  const border = invalid ? "border-danger" : "border-line-strong";
  const weightHint = set.hint ? (set.hint.weight === null ? "BW" : formatKg(set.hint.weight)) : "kg";

  return (
    <li
      className="flex items-center gap-1"
      title={invalid ? "Not saved: reps must be 1–999 and weight 0–1000 kg." : undefined}
    >
      <span className="tabular w-4 shrink-0 text-right text-[12.5px] text-muted">{n}</span>
      <StepButton
        label={`Set ${n}: ${WEIGHT_STEP} kg less`}
        onClick={() => onChange(stepWeight(set, -WEIGHT_STEP))}
      >
        <MinusIcon className="h-[14px] w-[14px]" />
      </StepButton>
      <input
        value={set.weight}
        inputMode="decimal"
        placeholder={weightHint}
        aria-label={`Set ${n} weight in kg`}
        onChange={(event) => onChange(editSet(set, "weight", event.target.value))}
        className={`${fieldClass} ${border} w-14`}
      />
      <StepButton
        label={`Set ${n}: ${WEIGHT_STEP} kg more`}
        onClick={() => onChange(stepWeight(set, WEIGHT_STEP))}
      >
        <PlusIcon className="h-[14px] w-[14px]" />
      </StepButton>
      <span className="text-[13px] text-muted" aria-hidden="true">
        ×
      </span>
      <input
        value={set.reps}
        inputMode="numeric"
        placeholder={set.hint ? String(set.hint.reps) : "reps"}
        aria-label={`Set ${n} reps`}
        onChange={(event) => onChange(editSet(set, "reps", event.target.value))}
        className={`${fieldClass} ${border} w-12`}
      />
      <button
        type="button"
        aria-pressed={set.confirmed}
        aria-label={set.confirmed ? `Set ${n} logged` : `Log set ${n}`}
        title={set.confirmed ? "Logged. Tap to leave it out." : "Log this set"}
        onClick={() => onChange(set.confirmed ? { ...set, confirmed: false } : confirmSet(set))}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xs border transition-colors duration-150"
        style={
          set.confirmed
            ? { borderColor: color, backgroundColor: color, color: "#fff" }
            : { borderColor: "var(--color-line-strong)", color: "var(--color-muted)" }
        }
      >
        <CheckIcon className="h-[15px] w-[15px]" />
      </button>
      <span
        className="flex w-9 shrink-0 items-center gap-0.5 text-[12px] font-semibold"
        style={{ color }}
      >
        {record && (
          <>
            <StarIcon className="h-[13px] w-[13px]" />
            PR
          </>
        )}
      </span>
      <button
        type="button"
        aria-label={`Remove set ${n}`}
        title={`Remove set ${n}`}
        onClick={onRemove}
        className="flex h-8 w-7 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-danger"
      >
        <CloseIcon className="h-[15px] w-[15px]" />
      </button>
    </li>
  );
}

function StepButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-8 w-7 shrink-0 items-center justify-center rounded-xs border border-line-strong text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink"
    >
      {children}
    </button>
  );
}

/**
 * Pick an exercise or name a new one. Suggestions lead with the most recently
 * logged; Enter on a name with no match creates it.
 */
function AddExercise({
  title,
  exercises,
  taken,
  lastUsed,
  onPick,
  onCreate,
}: {
  title: string;
  exercises: Exercise[];
  /** Already in this group, so not offered again. */
  taken: Set<string>;
  lastUsed: Map<string, ISODate>;
  onPick: (exercise: Exercise) => void;
  onCreate: (name: string) => Promise<void>;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);

  const typed = exerciseKey(query);
  const options = exercises
    .filter((e) => !taken.has(e.id) && exerciseKey(e.name).includes(typed))
    .sort(
      (a, b) =>
        (lastUsed.get(b.id) ?? "").localeCompare(lastUsed.get(a.id) ?? "") ||
        a.name.localeCompare(b.name),
    )
    .slice(0, 6);
  const exact = exercises.find((e) => exerciseKey(e.name) === typed);
  const showList = open && options.length > 0;

  const choose = (exercise: Exercise) => {
    onPick(exercise);
    setQuery("");
    setActive(-1);
    setOpen(false);
  };

  const submit = async () => {
    if (showList && active >= 0) {
      choose(options[active]);
    } else if (exact) {
      choose(exact);
    } else if (typed) {
      setBusy(true);
      await onCreate(query.trim());
      setBusy(false);
      setQuery("");
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <div className="flex gap-1.5">
        <input
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          aria-label={`Add an exercise to ${title}`}
          className={inputClass}
          value={query}
          maxLength={80}
          disabled={busy}
          placeholder="Add exercise, e.g. Bench Press"
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setActive((i) => Math.min(i + 1, options.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((i) => Math.max(i - 1, -1));
            } else if (event.key === "Enter") {
              event.preventDefault();
              void submit();
            }
          }}
        />
        <Button variant="secondary" onClick={() => void submit()} disabled={busy || !typed}>
          {busy ? "Adding…" : "Add"}
        </Button>
      </div>

      {typed && !exact && !busy && (
        <p className="mt-1 text-[13px] text-muted">
          Enter adds “{query.trim()}” as a new exercise.
        </p>
      )}

      {/* Options act on mousedown: a click would land after the input's blur
          had already closed the list. */}
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Exercises"
          className="anim-fade absolute inset-x-0 top-11 z-10 overflow-hidden rounded-sm border border-line-strong bg-surface shadow-[0_2px_10px_rgba(38,35,31,0.07)]"
        >
          {options.map((exercise, index) => (
            <li
              key={exercise.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(exercise);
              }}
              className={`cursor-pointer px-3 py-2 text-[14.5px] transition-colors duration-150 ${
                index === active ? "bg-sunken text-ink" : "text-ink-soft hover:bg-sunken"
              }`}
            >
              {exercise.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 3: `EntryDialog` imports**

In `src/components/entries/EntryDialog.tsx`:

1. Add `useEffect` to the React import. Before this task it reads `import { useCallback, useId, useRef, useState } from "react";`. If an earlier task already added `useEffect`, leave the line as it is. It becomes:

```tsx
import { useCallback, useEffect, useId, useRef, useState } from "react";
```

2. In the import from `@/lib/data`, replace:

```tsx
  type EntryDraft,
  type Habit,
```

with:

```tsx
  type EntryDraft,
  type Exercise,
  type Habit,
```

3. Replace:

```tsx
import { PhotoGallery, validateImage } from "./PhotoUploader";
```

with:

```tsx
import { PhotoGallery, validateImage } from "./PhotoUploader";
import { WorkoutLog } from "./WorkoutLog";
import {
  draftFromBlocks,
  isShownBlock,
  prefillGroups,
  workoutForSave,
  workoutGroups,
  type DraftBlock,
} from "@/lib/workout";
```

- [ ] **Step 4: `EntryDialog` props**

In the destructured parameters, replace:

```tsx
  subtasks,
  onClose,
```

with:

```tsx
  subtasks,
  history,
  exercises,
  onCreateExercise,
  onClose,
```

In the props type, replace:

```tsx
  subtasks: Subtask[];
  onClose: () => void;
```

with:

```tsx
  subtasks: Subtask[];
  /** Every loaded entry: last sessions, "Last time" and records read from here. */
  history: HabitEntry[];
  exercises: Exercise[];
  onCreateExercise: (name: string) => Promise<Exercise | null>;
  onClose: () => void;
```

- [ ] **Step 5: Workout draft state and the focus scroll**

Replace:

```tsx
  const [zoom, setZoom] = useState<{ path: string; caption: string } | null>(null);
```

with:

```tsx
  const [zoom, setZoom] = useState<{ path: string; caption: string } | null>(null);

  // The workout log edits a draft. Saved sets open confirmed; a ticked split
  // with nothing saved yet starts from its last session, as placeholders.
  const isWorkout = target.habit.tracking === "workout";
  const [workoutStart] = useState(() => {
    if (!isWorkout) return { draft: [] as DraftBlock[], copiedFrom: {} as Record<string, ISODate> };
    const shown = (entry?.workout ?? []).filter((block) => isShownBlock(block, subtasks));
    return prefillGroups(
      draftFromBlocks(shown),
      workoutGroups(subtasks, doneSubtasks),
      history,
      target.habit.id,
      target.date,
    );
  });
  const [workout, setWorkout] = useState<DraftBlock[]>(workoutStart.draft);
  const [copiedFrom, setCopiedFrom] = useState<Record<string, ISODate>>(workoutStart.copiedFrom);

  // Opened from "Log exercises ›": bring that split's block into view.
  useEffect(() => {
    if (!target.focus) return;
    const frame = requestAnimationFrame(() =>
      document
        .getElementById(`workout-${target.focus}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [target.focus]);
```

`doneSubtasks` is declared above this block, so the initializer reads the subtasks ticked when the dialog opens. React runs the Modal's effect (focus the first control) before this one, so the scroll happens after the focus.

- [ ] **Step 6: Copy the last session when a split is ticked**

Replace:

```tsx
  const toggleSubtask = (id: string) =>
    setDoneSubtasks((current) =>
      current.includes(id) ? current.filter((s) => s !== id) : [...current, id],
    );
```

with:

```tsx
  const toggleSubtask = (id: string) => {
    const ticking = !doneSubtasks.includes(id);
    setDoneSubtasks((current) =>
      current.includes(id) ? current.filter((s) => s !== id) : [...current, id],
    );
    // A split ticked here starts from its last session, unless the draft
    // already holds blocks for it (ticked, unticked, ticked again).
    if (ticking && isWorkout) {
      const next = prefillGroups(workout, [id], history, habit.id, date);
      setWorkout(next.draft);
      setCopiedFrom((current) => ({ ...current, ...next.copiedFrom }));
    }
  };
```

- [ ] **Step 7: Save the workout**

Inside `handleSave`, replace:

```tsx
    const ok = await onSave({
```

with:

```tsx
    // A habit no longer tracked as a workout keeps the blocks it has:
    // changing settings never changes stored data.
    const savedWorkout = isWorkout
      ? workoutForSave(entry?.workout ?? [], workout, workoutGroups(subtasks, doneSubtasks), subtasks)
      : (entry?.workout ?? []);
    const ok = await onSave({
```

Then, in the object passed to `onSave`, replace the `workout` property that Task 7 left (with its comment):

```tsx
      // The workout log isn't editable yet; carry it through untouched.
      workout: entry?.workout ?? [],
```

with:

```tsx
      workout: savedWorkout,
```

- [ ] **Step 8: Render the log below the subtasks**

Replace:

```tsx
          <PhotoGallery
            paths={photos}
```

with:

```tsx
          {isWorkout && (
            <WorkoutLog
              habit={habit}
              date={date}
              groups={workoutGroups(subtasks, doneSubtasks)}
              subtasks={subtasks}
              draft={workout}
              onChange={setWorkout}
              copiedFrom={copiedFrom}
              history={history}
              exercises={exercises}
              onCreateExercise={onCreateExercise}
              color={color}
            />
          )}

          <PhotoGallery
            paths={photos}
```

- [ ] **Step 9: Pass the new props from `HabitTracker`**

In `src/components/HabitTracker.tsx`, inside `<EntryDialog … />`, replace:

```tsx
          subtasks={data.subtasksByHabit[target.habit.id] ?? []}
```

with:

```tsx
          subtasks={data.subtasksByHabit[target.habit.id] ?? []}
          history={data.entryList}
          exercises={data.exercises}
          onCreateExercise={data.addExercise}
```

- [ ] **Step 10: Run the checks**

Run: `npm test`, then `npx tsc --noEmit`, then `npm run lint`.
Expected: all tests pass; tsc prints nothing; lint prints `✔ No ESLint warnings or errors`.

- [ ] **Step 11: Check the dialog in the browser (demo mode)**

Run: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100` and open `http://localhost:3100`. The banner "Demo mode — data is stored in this browser." must show. The demo data from Task 9 has a Gym habit (splits Chest, Back, Legs, Shoulders) with no logged sets yet.

1. Open the Grid tab and tap tomorrow's Gym cell. A future cell opens the entry dialog. Below the subtasks, the "WORKOUT" heading and "Tick a split above to log its exercises." appear.
2. Tick Chest. A "Chest" group appears with only an "Add exercise, e.g. Bench Press" box, because nothing was logged before.
3. Type `Bench Press` and press Enter. "Enter adds “Bench Press” as a new exercise." shows while typing. Then a card "Bench Press" appears with "First time. Nothing to beat yet." and one empty row.
4. Type `60` in the weight and `10` in the reps. The ✓ fills with the habit colour. Tap "+ set". Row 2 shows grey placeholders `60` and `10`. Tap its ✓, and row 2 shows 60 and 10 in black.
5. Click Save. The toast "Entry saved." appears.
6. Tap the Gym cell for the day after tomorrow and tick Chest. The group header reads "copied from" and tomorrow's short date. The Bench Press card shows "best 60 kg", "Last time · {tomorrow} · 60×10 · 60×10" and two grey rows.
7. Tap + on row 1. The weight reads 62.5, the row is logged, and "★ PR" shows next to its ✓.
8. Click Close without saving. Open tomorrow's Gym cell again and click "Delete entry", so the demo data stays clean for Task 18.

Stop the dev server (Ctrl+C).

- [ ] **Step 12: Commit**

```bash
git add src/components/ui/icons.tsx src/components/entries/WorkoutLog.tsx src/components/entries/EntryDialog.tsx src/components/HabitTracker.tsx
git commit -m "$(cat <<'EOF'
Log sets per exercise in the entry dialog

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

### Task 18: Workout lines on Journal and Weekly cards; seeded lifts

**Files:**
- Modify: `src/components/journal/JournalView.tsx` (imports, `hasContent`, props, summary lines, `JournalCard`)
- Modify: `src/components/weekly/WeeklyView.tsx` (import, summary lines)
- Modify: `src/components/HabitTracker.tsx` (`<JournalView>` props)
- Modify: `src/lib/seed.ts` (imports, lift table, `seedWorkouts`)

**Interfaces:**
- Consumes:
  - Task 15: `workoutSummary(entry: HabitEntry, subtasks: Subtask[], allEntries: HabitEntry[]): string[]`.
  - Task 14: `store.createExercise(name: string): Promise<Exercise>`.
  - Task 10: `draftFromEntry(entry: HabitEntry): EntryDraft` from `@/lib/quick`.
  - Task 9: the seed creates a habit with `tracking: "workout"` whose subtasks are named Chest, Back, Legs and Shoulders, and ticks them on some days.
  - Task 8: `type JournalEntry = HabitEntry & { habitName; habitColor; habitImage; habitUnit: string | null; workoutLines: string[] }`. Both views build cards with `toJournalEntry(entry, habit)` from `JournalView.tsx`, which sets `workoutLines: []`.
- Produces:
  - `hasContent(entry)` is also true when `entry.workout.length > 0`.
  - `JournalView` takes `subtasksByHabit: Record<string, Subtask[]>`.
  - `JournalEntry.workoutLines` holds `workoutSummary(...)`, and `JournalCard` lists the lines.
  - `seedDemoData()` ends with `seedWorkouts()`: 14 exercises and three working sets per exercise on every seeded Gym split.

Seeded loads, per split session `n` (0 = first): three sets of `w × reps, w × reps, (w + step) × (reps − 2)`, with `w = start + step × floor(n / 2)`. `step` is 2.5 kg from 40 kg up, else 1 kg. A bodyweight lift does `r, r − 1, r − 3` reps with `r = reps + floor(n / 2)`. So a split's 1st and 2nd sessions match (no ★). The 3rd and 5th beat the best and show ★ on every exercise. Dry run for Chest, as `workoutSummary` prints it:

| Session | Bench Press | Incline DB | Cable Fly | Push-up | Line |
|---|---|---|---|---|---|
| 1st | 60×8 · 60×8 · 62.5×6 | 22×10 · 22×10 · 23×8 | 15×12 · 15×12 · 16×10 | BW×15 · BW×14 · BW×12 | `Chest · 4 exercises · 2,479 kg` |
| 2nd | same | same | same | same | `Chest · 4 exercises · 2,479 kg` |
| 3rd | 62.5×8 · 62.5×8 · 65×6 | 23×10 · 23×10 · 24×8 | 16×12 · 16×12 · 17×10 | BW×16 · BW×15 · BW×13 | `Chest · 4 exercises · 2,596 kg · ★ 4 PRs` |

The other splits' first lines are `Back · 4 exercises · 3,702.5 kg`, `Legs · 3 exercises · 6,005 kg` and `Shoulders · 3 exercises · 1,805 kg`. Their 3rd sessions read `3,860 kg · ★ 4 PRs`, `6,170 kg · ★ 3 PRs` and `1,922 kg · ★ 3 PRs`.

- [ ] **Step 1: `JournalView` imports and `hasContent`**

In `src/components/journal/JournalView.tsx`:

1. Replace:

```tsx
import { entryPhotoPaths, type Habit, type HabitEntry } from "@/lib/data";
```

with:

```tsx
import { entryPhotoPaths, type Habit, type HabitEntry, type Subtask } from "@/lib/data";
```

2. Replace:

```tsx
import { formatLongDate, type ISODate } from "@/lib/dates";
```

with:

```tsx
import { formatLongDate, type ISODate } from "@/lib/dates";
import { workoutSummary } from "@/lib/workout";
```

3. Replace:

```tsx
/** An entry worth reading has something to read: a note or a photo. */
export function hasContent(entry: HabitEntry): boolean {
  return Boolean(entry.note?.trim()) || entryPhotoPaths(entry).length > 0;
}
```

with:

```tsx
/** An entry worth reading has something to read: a note, a photo or a logged workout. */
export function hasContent(entry: HabitEntry): boolean {
  return (
    Boolean(entry.note?.trim()) || entryPhotoPaths(entry).length > 0 || entry.workout.length > 0
  );
}
```

- [ ] **Step 2: `JournalView` builds the summary lines**

1. Replace the parameter list:

```tsx
  habits,
  entries,
  onOpenEntry,
}: {
  habits: Habit[];
  entries: HabitEntry[];
  onOpenEntry: (habitId: string, date: ISODate) => void;
}) {
```

with:

```tsx
  habits,
  entries,
  subtasksByHabit,
  onOpenEntry,
}: {
  habits: Habit[];
  entries: HabitEntry[];
  subtasksByHabit: Record<string, Subtask[]>;
  onOpenEntry: (habitId: string, date: ISODate) => void;
}) {
```

2. In the `grouped` memo, Task 8 builds each card with `toJournalEntry`, which leaves `workoutLines` empty. Replace:

```tsx
      const item = toJournalEntry(entry, habit);
```

with:

```tsx
      const item = {
        ...toJournalEntry(entry, habit),
        workoutLines: workoutSummary(entry, subtasksByHabit[entry.habit_id] ?? [], entries),
      };
```

3. Replace the memo's dependency list:

```tsx
  }, [entries, habitFilter, habits]);
```

with:

```tsx
  }, [entries, habitFilter, habits, subtasksByHabit]);
```

- [ ] **Step 3: `JournalCard` lists the lines**

In `JournalCard`, replace:

```tsx
      {photos.length > 0 && (
```

with:

```tsx
      {entry.workoutLines.length > 0 && (
        <ul className="tabular mt-2 space-y-0.5 text-[14px] text-ink-soft">
          {entry.workoutLines.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      )}

      {photos.length > 0 && (
```

- [ ] **Step 4: Pass the subtasks from `HabitTracker`**

In `src/components/HabitTracker.tsx`, replace:

```tsx
              <JournalView habits={data.habits} entries={data.entryList} onOpenEntry={openCell} />
```

with:

```tsx
              <JournalView
                habits={data.habits}
                entries={data.entryList}
                subtasksByHabit={data.subtasksByHabit}
                onOpenEntry={openCell}
              />
```

- [ ] **Step 5: `WeeklyView` builds the summary lines**

In `src/components/weekly/WeeklyView.tsx`:

1. Replace:

```tsx
import { formatLongDate, today, weekDays, weekdayShort, dayOfMonth, type ISODate } from "@/lib/dates";
```

with:

```tsx
import { formatLongDate, today, weekDays, weekdayShort, dayOfMonth, type ISODate } from "@/lib/dates";
import { workoutSummary } from "@/lib/workout";
```

If Task 8 changed the names in that `@/lib/dates` import, keep its names and only add the `workoutSummary` line below it.

2. In the `highlights` memo (as Task 8 wrote it), replace:

```tsx
    const rows: { date: ISODate; entries: JournalEntry[] }[] = [];
```

with:

```tsx
    // Records compare against every loaded entry, not just this week's.
    const allEntries = Object.values(entryMap).flatMap((byDate) => Object.values(byDate));
    const rows: { date: ISODate; entries: JournalEntry[] }[] = [];
```

3. Replace:

```tsx
        if (entry && hasContent(entry)) dayEntries.push(toJournalEntry(entry, habit));
```

with:

```tsx
        if (entry && hasContent(entry)) {
          dayEntries.push({
            ...toJournalEntry(entry, habit),
            workoutLines: workoutSummary(entry, subtasksByHabit[habit.id] ?? [], allEntries),
          });
        }
```

4. Replace the memo's dependency list:

```tsx
  }, [days, entryMap, habits]);
```

with:

```tsx
  }, [days, entryMap, habits, subtasksByHabit]);
```

- [ ] **Step 6: Seed — imports and the lift table**

In `src/lib/seed.ts`:

1. Add `type WorkoutBlock, type WorkoutSet` to the import from `@/lib/data`. After Task 9 the line is `import { store, type HabitSettings, type Subtask } from "@/lib/data";`. It becomes:

```ts
import { store, type HabitSettings, type Subtask, type WorkoutBlock, type WorkoutSet } from "@/lib/data";
```

2. Replace:

```ts
import { addDays, today } from "@/lib/dates";
```

with:

```ts
import { addDays, today } from "@/lib/dates";
import { draftFromEntry } from "@/lib/quick";
```

If Task 9 changed the names in that `@/lib/dates` import, keep its names and only add the `draftFromEntry` line below it.

3. Replace:

```ts
/** A small generated image, so photo handling can be exercised without assets. */
```

with:

```ts
type Lift = { name: string; start: number | null; reps: number };

// Gym exercises per split: a starting load in kg (null = bodyweight) and reps.
const LIFTS: Record<string, Lift[]> = {
  Chest: [
    { name: "Bench Press", start: 60, reps: 8 },
    { name: "Incline Dumbbell Press", start: 22, reps: 10 },
    { name: "Cable Fly", start: 15, reps: 12 },
    { name: "Push-up", start: null, reps: 15 },
  ],
  Back: [
    { name: "Deadlift", start: 100, reps: 5 },
    { name: "Barbell Row", start: 50, reps: 8 },
    { name: "Lat Pulldown", start: 45, reps: 10 },
    { name: "Pull-up", start: null, reps: 6 },
  ],
  Legs: [
    { name: "Squat", start: 80, reps: 6 },
    { name: "Romanian Deadlift", start: 60, reps: 8 },
    { name: "Leg Press", start: 120, reps: 10 },
  ],
  Shoulders: [
    { name: "Overhead Press", start: 40, reps: 6 },
    { name: "Lateral Raise", start: 8, reps: 12 },
    { name: "Face Pull", start: 20, reps: 15 },
  ],
};

/** Three working sets for a split's nth session (0 = first). The load steps up every second session. */
function liftSets(lift: Lift, n: number): WorkoutSet[] {
  const level = Math.floor(n / 2);
  if (lift.start === null) {
    const reps = lift.reps + level;
    return [
      { weight: null, reps },
      { weight: null, reps: reps - 1 },
      { weight: null, reps: reps - 3 },
    ];
  }
  // Barbell lifts climb 2.5 kg at a time; light dumbbell and cable work, 1 kg.
  const step = lift.start >= 40 ? 2.5 : 1;
  const weight = lift.start + step * level;
  return [
    { weight, reps: lift.reps },
    { weight, reps: lift.reps },
    { weight: weight + step, reps: lift.reps - 2 },
  ];
}

/** A small generated image, so photo handling can be exercised without assets. */
```

- [ ] **Step 7: Seed — log sets on the seeded gym days**

1. Make `await seedWorkouts();` the last statement of `seedDemoData`, after its day loop closes. Before Phase 1 the function ends like this (Task 9 may change what the loop body does, but not where the function ends):

```ts
      });
    }
  }
}
```

It becomes:

```ts
      });
    }
  }

  await seedWorkouts();
}
```

2. Append to the end of `src/lib/seed.ts`:

```ts
/**
 * Sets for the gym days the loop above ticked. Each split's lifts climb every
 * second session, so the Journal shows records and lifts have a trend.
 */
async function seedWorkouts() {
  const gym = (await store.listHabits()).find((h) => h.tracking === "workout");
  if (!gym) return;
  const splits = (await store.listSubtasks()).filter((s) => s.habit_id === gym.id);

  const exerciseIds = new Map<string, string>();
  for (const lift of Object.values(LIFTS).flat()) {
    exerciseIds.set(lift.name, (await store.createExercise(lift.name)).id);
  }

  // Sessions so far, per split. Entries come back oldest first.
  const sessions = new Map<string, number>();
  const entries = (await store.listAllEntries()).filter((e) => e.habit_id === gym.id);
  for (const entry of entries) {
    const workout: WorkoutBlock[] = [];
    for (const split of splits) {
      if (!entry.completed_subtasks.includes(split.id)) continue;
      const n = sessions.get(split.id) ?? 0;
      sessions.set(split.id, n + 1);
      for (const lift of LIFTS[split.name] ?? []) {
        workout.push({
          subtask_id: split.id,
          exercise_id: exerciseIds.get(lift.name)!,
          sets: liftSets(lift, n),
        });
      }
    }
    if (workout.length > 0) await store.upsertEntry({ ...draftFromEntry(entry), workout });
  }
}
```

The seed reads the gym's entries back after the main loop instead of editing that loop. That way this step does not depend on how Task 9 picks the gym days.

- [ ] **Step 8: Run the checks**

Run: `npm test`, then `npx tsc --noEmit`, then `npm run lint`.
Expected: all tests pass; tsc prints nothing; lint prints `✔ No ESLint warnings or errors`.

- [ ] **Step 9: Commit**

```bash
git add src/components/journal/JournalView.tsx src/components/weekly/WeeklyView.tsx src/components/HabitTracker.tsx src/lib/seed.ts
git commit -m "$(cat <<'EOF'
Show workout lines on Journal and Weekly cards, and seed lifts

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 10: Phase 3 checkpoint — full checks**

Run each command and compare:

| Command | Expected |
|---|---|
| `npm test` | Every test file passes, including `src/lib/data/localStore.test.ts` (8), `src/lib/workout.test.ts` (27) and `src/lib/workout-draft.test.ts` (19). |
| `npx tsc --noEmit` | No output, exit code 0. |
| `npm run lint` | `✔ No ESLint warnings or errors` |
| `npm run build` | `✓ Compiled successfully`, and the route table lists `/`. |

If a command fails, fix the cause, run all four again, and commit the fix on its own with a message that names it, for example `Fix the workout draft type in EntryDialog`.

- [ ] **Step 11: Phase 3 checkpoint — browser walkthrough (demo mode only)**

Start the app against the local store, never Supabase:

```bash
NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100
```

Open `http://localhost:3100` at a desktop width (1280 px). Check each item:

1. **Fresh seed.** In the DevTools console, run `localStorage.clear(); indexedDB.deleteDatabase("habit-journal-photos"); location.reload();`. Click "Create one", sign up as `demo@example.com` / `demo1234`, and click "Load demo data". The toast "Demo data loaded." appears, and the banner reads "Demo mode — data is stored in this browser."
2. **Journal lines.** Open the Journal tab and filter on Gym. Every Gym card lists one line per ticked split. Find a split's first session: no ★, for example `Chest · 4 exercises · 2,479 kg`. Its third session ends in ★, for example `Chest · 4 exercises · 2,596 kg · ★ 4 PRs`. The Lifts tab is still absent from the tab bar.
3. **Weekly lines.** Open the Weekly tab on the current week. If Gym was logged this week, its card under "This week" shows the same kind of line. Step back with ‹ to a week with a Gym day if this week has none.
4. **Copy last session.** Open the Grid and tap tomorrow's Gym cell. "Tick a split above to log its exercises." shows. Tick Chest. The Chest group reads "copied from" plus the date of the last Chest session. Four cards appear, each with grey rows: Bench Press, Incline Dumbbell Press, Cable Fly and Push-up. A grey hint paragraph explains that grey sets are not saved. Bench Press shows "best …" and "Last time · {date} · " with three sets, for example `62.5×8 · 62.5×8 · 65×6`.
5. **Log and PR.** On Bench Press, tap ✓ on row 1. The row turns black with the last-time values, and no ★ shows for a tie or less. In row 3, tap + twice. The weight goes 2.5 kg above the hint, and "★ PR" shows when it beats "best".
6. **Bodyweight.** On Push-up, type `20` in row 1's reps. The weight stays empty (bodyweight). "★ PR" shows when 20 beats the push-up best.
7. **Remove.** On Cable Fly, tap × on each row. The card disappears with its last row.
8. **New exercise.** In the Chest "Add exercise" box, type `di`. No suggestion matches, so "Enter adds “di” as a new exercise." shows. Type `Dips` and press Enter. A "Dips" card appears with "First time. Nothing to beat yet." Type `12` in its reps. Then type `be` in the box. The suggestions leave out Bench Press, because it is already in the group.
9. **Save rules.** Click Save, then open tomorrow's Gym cell again. Chest shows only the logged sets: Bench Press rows 1 and 3, Push-up row 1, and Dips. Incline Dumbbell Press (never logged) is gone. Untick Chest, tick it again, and the same cards come back. Untick Chest and Save. The Journal shows no Chest line for tomorrow. Then open the cell and click "Delete entry".
10. **Log exercises ›.** Open the Today tab. If a Gym split is still open this week, tick it, then tap "Log exercises ›". The entry dialog opens scrolled so that split's group sits at the top of the panel, with the group copied from that split's last session. If every split is done this week, step to next Monday with › and do the same there. Close the dialog without saving, then untick the split in Today to leave the data as it was.
11. **Other habits unchanged.** Open the entry for Read or DSA. No "WORKOUT" section appears.
12. **Phone width.** In DevTools device mode at 390 × 844, open tomorrow's Gym cell, tick Back, and look at a Deadlift row. The number, − / weight / +, ×, reps, ✓, the PR slot and × sit on one line with no horizontal scroll.

Stop the dev server (Ctrl+C). Phase 3 is done when steps 10 and 11 pass in full.

---

## Phase 4: Lifts view + docs

This phase adds the **Lifts** tab and brings the README up to date. Task 19 adds
the pure lift helpers to `src/lib/workout.ts` (chart points, personal bests, the
grouped exercise list) with Vitest tests, and the `LiftChart` component. Task 20
builds `LiftsView` (exercise list, progress chart with range buttons, history
table, personal-best table, rename) and wires it into `HabitTracker`. The tab
shows only while at least one habit has `tracking = "workout"`, and a remembered
`lifts` tab falls back to Today when the last workout habit goes. Task 21
documents everything from Phases 1–4 in the README and runs the final checks and
a full browser walkthrough at 1280px and 390px. At the end of the phase the app
opens on the last tab used, every habit can be daily, weekday or weekly, a day
can hold a tick, an amount or a workout, and a lifter can follow every exercise
over time.

### Task 19: Lift helpers and the lift chart

**Files:**
- Modify: `src/lib/workout.ts` (extend the type imports at the top, append a new section at the end of the file)
- Create: `src/lib/workout.lifts.test.ts`
- Create: `src/components/lifts/LiftChart.tsx`

**Interfaces:**
- Consumes (Task 1, `src/lib/data/types.ts`): `Exercise`, `Habit`, `HabitEntry` (with `amount`, `workout`), `Subtask`, `WorkoutBlock`, `WorkoutSet`.
- Consumes (Task 15, `src/lib/workout.ts`):
  ```ts
  export type Session = { date: ISODate; habitId: string; subtaskId: string | null; sets: WorkoutSet[] };
  export type Best = { weight: number | null; bodyweightReps: number | null };
  export function exerciseHistory(entries: HabitEntry[], exerciseId: string): Session[];   // oldest first, any habit/split
  export function bestOf(sets: WorkoutSet[]): Best;
  export function sessionStats(sets: WorkoutSet[]): { topWeight: number | null; volume: number; topReps: number; totalReps: number };
  export function formatKg(n: number): string;
  ```
- Produces (`src/lib/workout.ts`, list E3 from the contracts):
  ```ts
  export type LiftPoint = { date: ISODate; top: number; volume: number; bodyweight: boolean };
  export function liftPoints(entries: HabitEntry[], exerciseId: string, since: ISODate | null): LiftPoint[];
  export type PersonalBest = { exerciseId: string; weight: number | null; bodyweightReps: number | null; date: ISODate };
  export function personalBests(entries: HabitEntry[], exercises: Exercise[]): PersonalBest[];
  ```
- Produces (additions to the contracts, used by Task 20):
  ```ts
  /** The split's name; the habit's name with no split or a deleted one; "Other" for an unknown habit. */
  export function splitName(habits: Habit[], subtasksByHabit: Record<string, Subtask[]>, habitId: string, subtaskId: string | null): string;
  export type LiftItem = { exercise: Exercise; best: PersonalBest; last: Session };
  export type LiftGroup = { key: string; label: string; items: LiftItem[] };   // key = `${habitId}|${liveSubtaskId ?? ""}`
  export function liftGroups(entries: HabitEntry[], exercises: Exercise[], habits: Habit[], subtasksByHabit: Record<string, Subtask[]>): LiftGroup[];
  ```
- Produces (`src/components/lifts/LiftChart.tsx`):
  ```ts
  export function LiftChart(props: { points: LiftPoint[]; color: string }): JSX.Element;
  ```

The lift tests live in their own file so they do not depend on the fixture
helpers that Phase 3 wrote in `src/lib/workout.test.ts`.

- [ ] **Step 1: Write the failing test**

Create `src/lib/workout.lifts.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { Exercise, Habit, HabitEntry, Subtask, WorkoutBlock } from "./data/types";
import { liftGroups, liftPoints, personalBests, splitName } from "./workout";

const STAMP = "2026-12-01T08:00:00.000Z";

const gym: Habit = {
  id: "gym",
  user_id: "u1",
  name: "Gym",
  position: 0,
  is_active: true,
  color: "#F43F5E",
  image_path: null,
  schedule: "weekly",
  weekdays: [],
  tracking: "workout",
  target: null,
  unit: null,
  created_at: STAMP,
  updated_at: STAMP,
};
const home: Habit = { ...gym, id: "home", name: "Home workout", position: 1, schedule: "daily" };
const HABITS = [gym, home];

function split(id: string, name: string, position: number): Subtask {
  return {
    id,
    habit_id: "gym",
    user_id: "u1",
    name,
    position,
    image_path: null,
    created_at: STAMP,
    updated_at: STAMP,
  };
}
const SPLITS = [
  split("chest", "Chest", 0),
  split("back", "Back", 1),
  split("legs", "Legs", 2),
  split("shoulders", "Shoulders", 3),
];

function exercise(id: string, name: string): Exercise {
  return { id, user_id: "u1", name, created_at: STAMP, updated_at: STAMP };
}
const EXERCISES = [
  exercise("bench", "Bench Press"),
  exercise("pullup", "Pull-up"),
  exercise("squat", "Back Squat"),
  exercise("dips", "Dips"),
  // Created but never logged: no history, so it stays out of every list.
  exercise("ohp", "Overhead Press"),
];

/** Sets as [weight, reps] pairs; a null weight is a bodyweight set. */
function block(
  subtaskId: string | null,
  exerciseId: string,
  sets: [number | null, number][],
): WorkoutBlock {
  return {
    subtask_id: subtaskId,
    exercise_id: exerciseId,
    sets: sets.map(([weight, reps]) => ({ weight, reps })),
  };
}

function entry(habitId: string, date: string, workout: WorkoutBlock[]): HabitEntry {
  return {
    id: `${habitId}|${date}`,
    habit_id: habitId,
    user_id: "u1",
    date,
    completed: true,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout,
    created_at: STAMP,
    updated_at: STAMP,
  };
}

// Gym from Mon 30 Nov to Wed 16 Dec 2026.
const ENTRIES = [
  entry("gym", "2026-11-30", [
    block("chest", "bench", [[60, 10], [62.5, 8], [65, 6]]),
    block("chest", "dips", [[null, 12], [null, 10]]),
  ]),
  entry("gym", "2026-12-02", [
    block("back", "pullup", [[null, 8], [null, 7]]),
    block("legs", "squat", [[80, 5], [80, 5]]),
  ]),
  entry("gym", "2026-12-07", [block("chest", "bench", [[62.5, 10], [65, 8], [67.5, 6]])]),
  entry("gym", "2026-12-09", [block("legs", "squat", [[80, 6], [75, 8]])]),
  entry("gym", "2026-12-14", [
    block("chest", "bench", [[65, 10], [70, 6]]),
    block("chest", "dips", [[null, 15], [null, 12]]),
  ]),
  entry("gym", "2026-12-16", [block("back", "pullup", [[5, 6], [null, 8]])]),
];

describe("liftPoints", () => {
  it("gives one point per session, oldest first, with the top weight and the volume", () => {
    // 60×10 + 62.5×8 + 65×6 = 600 + 500 + 390 = 1,490 kg
    expect(liftPoints(ENTRIES, "bench", null)).toEqual([
      { date: "2026-11-30", top: 65, volume: 1490, bodyweight: false },
      { date: "2026-12-07", top: 67.5, volume: 1550, bodyweight: false },
      { date: "2026-12-14", top: 70, volume: 1070, bodyweight: false },
    ]);
  });

  it("keeps sessions on or after `since`", () => {
    expect(liftPoints(ENTRIES, "bench", "2026-12-07").map((p) => p.date)).toEqual([
      "2026-12-07",
      "2026-12-14",
    ]);
  });

  it("uses top reps and total reps for a bodyweight exercise", () => {
    expect(liftPoints(ENTRIES, "dips", null)).toEqual([
      { date: "2026-11-30", top: 12, volume: 22, bodyweight: true },
      { date: "2026-12-14", top: 15, volume: 27, bodyweight: true },
    ]);
  });

  it("treats a session with any weighted set as weighted", () => {
    // 16 Dec: 5×6 + BW×8 → top 5 kg, volume 5×6 + 0×8 = 30 kg.
    expect(liftPoints(ENTRIES, "pullup", null)).toEqual([
      { date: "2026-12-02", top: 8, volume: 15, bodyweight: true },
      { date: "2026-12-16", top: 5, volume: 30, bodyweight: false },
    ]);
  });

  it("merges two blocks of one exercise on the same day into one point", () => {
    const sameDay = [
      entry("gym", "2026-12-09", [block("chest", "bench", [[60, 5]])]),
      entry("home", "2026-12-09", [block(null, "bench", [[40, 10]])]),
    ];
    expect(liftPoints(sameDay, "bench", null)).toEqual([
      { date: "2026-12-09", top: 60, volume: 700, bodyweight: false },
    ]);
  });

  it("returns nothing for an exercise with no sessions", () => {
    expect(liftPoints(ENTRIES, "ohp", null)).toEqual([]);
  });
});

describe("personalBests", () => {
  it("lists logged exercises by name, each with its best and the first date it was reached", () => {
    expect(personalBests(ENTRIES, EXERCISES)).toEqual([
      // 80 kg again on 9 Dec is a tie, so the date stays 2 Dec.
      { exerciseId: "squat", weight: 80, bodyweightReps: null, date: "2026-12-02" },
      { exerciseId: "bench", weight: 70, bodyweightReps: null, date: "2026-12-14" },
      { exerciseId: "dips", weight: null, bodyweightReps: 15, date: "2026-12-14" },
      { exerciseId: "pullup", weight: 5, bodyweightReps: 8, date: "2026-12-16" },
    ]);
  });

  it("leaves out exercise ids that are not in the exercise list", () => {
    const onlyBench = [exercise("bench", "Bench Press")];
    expect(personalBests(ENTRIES, onlyBench).map((best) => best.exerciseId)).toEqual(["bench"]);
  });
});

describe("splitName", () => {
  const byHabit = { gym: SPLITS };

  it("names a live split after the subtask", () => {
    expect(splitName(HABITS, byHabit, "gym", "chest")).toBe("Chest");
  });

  it("falls back to the habit name with no split or a deleted one", () => {
    expect(splitName(HABITS, byHabit, "home", null)).toBe("Home workout");
    expect(splitName(HABITS, byHabit, "gym", "arms")).toBe("Gym");
  });

  it("reads Other for a habit that no longer exists", () => {
    expect(splitName(HABITS, byHabit, "old", null)).toBe("Other");
  });
});

describe("liftGroups", () => {
  const summary = (groups: ReturnType<typeof liftGroups>) =>
    groups.map((group) => [group.label, group.items.map((item) => item.exercise.name)]);

  it("groups exercises under the split they were last logged in, in split order", () => {
    expect(summary(liftGroups(ENTRIES, EXERCISES, HABITS, { gym: SPLITS }))).toEqual([
      ["Chest", ["Bench Press", "Dips"]],
      ["Back", ["Pull-up"]],
      ["Legs", ["Back Squat"]],
    ]);
  });

  it("carries each exercise's best and last session", () => {
    const [chest] = liftGroups(ENTRIES, EXERCISES, HABITS, { gym: SPLITS });
    expect(chest.key).toBe("gym|chest");
    expect(chest.items[0].best).toEqual({
      exerciseId: "bench",
      weight: 70,
      bodyweightReps: null,
      date: "2026-12-14",
    });
    expect(chest.items[0].last.date).toBe("2026-12-14");
    expect(chest.items[0].last.subtaskId).toBe("chest");
  });

  it("moves a deleted split's exercises to a habit group after the live splits", () => {
    const withoutLegs = SPLITS.filter((s) => s.id !== "legs");
    const groups = liftGroups(ENTRIES, EXERCISES, HABITS, { gym: withoutLegs });
    expect(groups.map((group) => [group.key, group.label])).toEqual([
      ["gym|chest", "Chest"],
      ["gym|back", "Back"],
      ["gym|", "Gym"],
    ]);
  });

  it("follows an exercise to the split of its latest session", () => {
    const moved = [
      ...ENTRIES,
      entry("gym", "2026-12-17", [block("shoulders", "bench", [[50, 10]])]),
    ];
    expect(summary(liftGroups(moved, EXERCISES, HABITS, { gym: SPLITS }))).toEqual([
      ["Chest", ["Dips"]],
      ["Back", ["Pull-up"]],
      ["Legs", ["Back Squat"]],
      ["Shoulders", ["Bench Press"]],
    ]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/lib/workout.lifts.test.ts`
Expected: FAIL. All 15 tests fail with a `TypeError` that ends in `is not a function`, for `liftPoints`, `personalBests`, `splitName` and `liftGroups`. They are not exported yet.

- [ ] **Step 3: Extend the imports of `src/lib/workout.ts`**

Phase 3 wrote a type import from `@/lib/data/types` at the top of
`src/lib/workout.ts`. Make sure that one import line names `Exercise`, `Habit`,
`HabitEntry`, `Subtask` and `WorkoutSet` (add the missing names, keep the ones
already there, such as `WorkoutBlock`). Make sure the file also has:

```ts
import type { ISODate } from "@/lib/dates";
```

Phase 3 (Task 16) leaves exactly:

```ts
import type { HabitEntry, Subtask, WorkoutBlock, WorkoutSet } from "@/lib/data/types";
```

change it to:

```ts
import type {
  Exercise,
  Habit,
  HabitEntry,
  Subtask,
  WorkoutBlock,
  WorkoutSet,
} from "@/lib/data/types";
```

- [ ] **Step 4: Append the lift helpers to `src/lib/workout.ts`**

Add this section at the very end of the file. It only uses functions Phase 3
already defined in the same file (`exerciseHistory`, `bestOf`, `sessionStats`).

```ts
// --- Lifts view ---------------------------------------------------------------

export type LiftPoint = { date: ISODate; top: number; volume: number; bodyweight: boolean };

/**
 * One chart point per session date, oldest first. Two blocks of the same
 * exercise on one day (two splits, or two habits) are one session here. A day
 * with any weighted set charts kilograms. A bodyweight-only day charts reps.
 */
export function liftPoints(
  entries: HabitEntry[],
  exerciseId: string,
  since: ISODate | null,
): LiftPoint[] {
  const byDate = new Map<ISODate, WorkoutSet[]>();
  for (const session of exerciseHistory(entries, exerciseId)) {
    if (since !== null && session.date < since) continue;
    byDate.set(session.date, [...(byDate.get(session.date) ?? []), ...session.sets]);
  }
  return [...byDate].map(([date, sets]) => {
    const stats = sessionStats(sets);
    return stats.topWeight !== null
      ? { date, top: stats.topWeight, volume: stats.volume, bodyweight: false }
      : { date, top: stats.topReps, volume: stats.totalReps, bodyweight: true };
  });
}

export type PersonalBest = {
  exerciseId: string;
  weight: number | null;
  bodyweightReps: number | null;
  /** The first date the record was reached. A later tie doesn't move it. */
  date: ISODate;
};

/** Every exercise with history, sorted by name, with its all-time best. */
export function personalBests(entries: HabitEntry[], exercises: Exercise[]): PersonalBest[] {
  const bests: PersonalBest[] = [];
  for (const exercise of [...exercises].sort((a, b) => a.name.localeCompare(b.name))) {
    const history = exerciseHistory(entries, exercise.id);
    if (history.length === 0) continue;
    const best = bestOf(history.flatMap((session) => session.sets));
    const reached = history.find((session) =>
      session.sets.some((set) =>
        best.weight !== null
          ? set.weight === best.weight
          : set.weight === null && set.reps === best.bodyweightReps,
      ),
    );
    bests.push({
      exerciseId: exercise.id,
      weight: best.weight,
      bodyweightReps: best.bodyweightReps,
      date: (reached ?? history[0]).date,
    });
  }
  return bests;
}

/** What the Lifts view calls a split: its own name, else its habit's. */
export function splitName(
  habits: Habit[],
  subtasksByHabit: Record<string, Subtask[]>,
  habitId: string,
  subtaskId: string | null,
): string {
  const split = subtasksByHabit[habitId]?.find((s) => s.id === subtaskId);
  return split?.name ?? habits.find((h) => h.id === habitId)?.name ?? "Other";
}

export type LiftItem = { exercise: Exercise; best: PersonalBest; last: Session };
export type LiftGroup = {
  /** `habitId|subtaskId`, with an empty subtask part for a habit-level group. */
  key: string;
  label: string;
  items: LiftItem[];
};

/**
 * The Lifts list: exercises with history, grouped under the split each was
 * last logged in. Groups follow habit order, then split order. Exercises whose
 * split has since been deleted fall into a group named after the habit, after
 * its live splits. Items sort by name.
 */
export function liftGroups(
  entries: HabitEntry[],
  exercises: Exercise[],
  habits: Habit[],
  subtasksByHabit: Record<string, Subtask[]>,
): LiftGroup[] {
  type RankedGroup = LiftGroup & { habitRank: number; splitRank: number };
  const bests = new Map(personalBests(entries, exercises).map((best) => [best.exerciseId, best]));
  const groups = new Map<string, RankedGroup>();

  for (const exercise of exercises) {
    const best = bests.get(exercise.id);
    if (!best) continue;
    const history = exerciseHistory(entries, exercise.id);
    const last = history[history.length - 1];
    const splits = subtasksByHabit[last.habitId] ?? [];
    const splitIndex = splits.findIndex((s) => s.id === last.subtaskId);
    const habitIndex = habits.findIndex((h) => h.id === last.habitId);
    const key = `${last.habitId}|${splitIndex >= 0 ? last.subtaskId : ""}`;

    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        label: splitName(habits, subtasksByHabit, last.habitId, last.subtaskId),
        items: [],
        habitRank: habitIndex >= 0 ? habitIndex : habits.length,
        splitRank: splitIndex >= 0 ? splitIndex : splits.length,
      };
      groups.set(key, group);
    }
    group.items.push({ exercise, best, last });
  }

  return [...groups.values()]
    .sort((a, b) => a.habitRank - b.habitRank || a.splitRank - b.splitRank)
    .map(({ key, label, items }) => ({
      key,
      label,
      items: items.sort((a, b) => a.exercise.name.localeCompare(b.exercise.name)),
    }));
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/lib/workout.lifts.test.ts`
Expected: PASS, `Tests  15 passed (15)`.

If `treats a session with any weighted set as weighted` fails, read Phase 3's
`sessionStats`: the contract says `topWeight` is `null` when no set has a
weight and `volume` is `Σ (weight ?? 0) × reps`. Fix `sessionStats` to match the
contract (and its own tests), not this test.

- [ ] **Step 6: Create the chart component**

Create `src/components/lifts/LiftChart.tsx`:

```tsx
"use client";

import { useMemo } from "react";
import { formatShortDate } from "@/lib/dates";
import { formatKg, type LiftPoint } from "@/lib/workout";

const PLOT_HEIGHT = 200;

/**
 * Two scales share one plot. Volume bars rise from zero into the lower 60%.
 * The top-set line spans the lowest to the highest top set in view, between
 * 30% and 92% of the height, so a climb from 60 to 70 kg reads as a climb
 * instead of a flat line near the top.
 */
const BAR_SCALE = 0.6;
const LINE_LOW = 0.3;
const LINE_HIGH = 0.92;

/** Past this many sessions the dots crowd into a smear; the line alone reads better. */
const MAX_DOTS = 40;

/**
 * One x step per session: a line for the top set and bars for volume. Same
 * construction as the day-total chart: bars are grid columns, the line is an
 * SVG stretched over them with a constant stroke width.
 */
export function LiftChart({ points, color }: { points: LiftPoint[]; color: string }) {
  // kg and reps can't share an axis. Once an exercise has had weight added,
  // its bodyweight-only sessions leave the chart (History still lists them).
  const shown = useMemo(
    () => (points.some((p) => !p.bodyweight) ? points.filter((p) => !p.bodyweight) : points),
    [points],
  );

  const scale = useMemo(() => {
    const tops = shown.map((p) => p.top);
    const low = Math.min(...tops);
    const high = Math.max(...tops);
    const maxVolume = Math.max(0, ...shown.map((p) => p.volume));
    return {
      low,
      high,
      maxVolume,
      line: (top: number) =>
        high === low
          ? (LINE_LOW + LINE_HIGH) / 2
          : LINE_LOW + ((top - low) / (high - low)) * (LINE_HIGH - LINE_LOW),
      bar: (volume: number) => (maxVolume > 0 ? (volume / maxVolume) * BAR_SCALE : 0),
    };
  }, [shown]);

  const linePoints = useMemo(
    () => shown.map((p, i) => `${i + 0.5},${(1 - scale.line(p.top)) * 100}`).join(" "),
    [scale, shown],
  );

  if (shown.length === 0) {
    return (
      <p className="rounded-sm border border-dashed border-line-strong px-5 py-10 text-center text-[14px] text-muted">
        No sessions in this range.
      </p>
    );
  }

  const first = shown[0];
  const last = shown[shown.length - 1];
  const bodyweight = first.bodyweight;
  const unit = bodyweight ? "reps" : "kg";
  const topLabel = bodyweight ? "Best set" : "Top set";
  const volumeLabel = bodyweight ? "Total reps" : "Volume";
  const tint = `color-mix(in srgb, ${color} 30%, var(--color-surface))`;
  const columns = { gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` };

  return (
    <figure>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted">
        <span className="flex items-center gap-1.5">
          <span
            className="h-[3px] w-4 rounded-full"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
          {topLabel}
          <span className="tabular text-ink-soft">
            {scale.low === scale.high
              ? formatKg(scale.high)
              : `${formatKg(scale.low)}–${formatKg(scale.high)}`}{" "}
            {unit}
          </span>
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="h-3 w-3 rounded-[2px]"
            style={{ backgroundColor: tint }}
            aria-hidden="true"
          />
          {volumeLabel} up to
          <span className="tabular text-ink-soft">
            {formatKg(scale.maxVolume)} {unit}
          </span>
        </span>
      </figcaption>

      <div
        className="relative mt-3 border-b border-line"
        style={{ height: PLOT_HEIGHT }}
        role="img"
        aria-label={`${shown.length} ${shown.length === 1 ? "session" : "sessions"}. ${topLabel} went from ${formatKg(first.top)} to ${formatKg(last.top)} ${unit}.`}
      >
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {[0, 0.25, 0.5, 0.75].map((at) => (
            <div
              key={at}
              className="absolute inset-x-0 border-t border-line/70"
              style={{ top: `${at * 100}%` }}
            />
          ))}
        </div>

        <div className="absolute inset-0 grid items-end" style={columns}>
          {shown.map((point) => {
            const bar = scale.bar(point.volume);
            return (
              <div
                key={point.date}
                className="flex h-full items-end justify-center px-[14%]"
                title={`${formatShortDate(point.date)}: ${topLabel.toLowerCase()} ${formatKg(point.top)} ${unit} · ${volumeLabel.toLowerCase()} ${formatKg(point.volume)} ${unit}`}
              >
                {bar > 0 && (
                  <div
                    className="w-full max-w-[36px] rounded-t-[3px]"
                    style={{ height: `${bar * 100}%`, backgroundColor: tint }}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* The viewBox is stretched to the session columns, so the stroke is
            pinned to a constant width. */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          viewBox={`0 0 ${shown.length} 100`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            points={linePoints}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {shown.length <= MAX_DOTS && (
          <div className="pointer-events-none absolute inset-0 grid" style={columns} aria-hidden="true">
            {shown.map((point) => (
              <div key={point.date} className="relative h-full">
                <span
                  className="absolute left-1/2 h-[8px] w-[8px] -translate-x-1/2 rounded-full border-[1.5px] border-surface"
                  style={{
                    bottom: `calc(${scale.line(point.top) * 100}% - 4px)`,
                    backgroundColor: color,
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="tabular mt-1.5 flex justify-between text-[12px] text-muted">
        <span>{formatShortDate(first.date)}</span>
        {shown.length > 1 && <span>{formatShortDate(last.date)}</span>}
      </div>
    </figure>
  );
}
```

- [ ] **Step 7: Run the checks**

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: `✔ No ESLint warnings or errors`

Run: `npm test`
Expected: every test file passes, including `src/lib/workout.lifts.test.ts` (15 tests). 0 failed.

- [ ] **Step 8: Commit**

```bash
git add src/lib/workout.ts src/lib/workout.lifts.test.ts src/components/lifts/LiftChart.tsx
git commit -m "$(cat <<'EOF'
Add lift helpers and the lift progress chart

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

### Task 20: Lifts view, rename, and the Lifts tab

**Files:**
- Modify: `src/components/ui/icons.tsx` (append `PencilIcon`)
- Create: `src/components/lifts/LiftsView.tsx`
- Modify: `src/components/HabitTracker.tsx` (import, hidden-tab constants, `hiddenViews` from the habits, `periodLabel`, render branch)
- Modify: `src/components/calendar/CalendarHeader.tsx` (heading for Lifts, toolbar capped at the row width)
- Modify: `src/components/ui/ViewSwitcher.tsx` (tab strip scrolls sideways on a phone)

**Interfaces:**
- Consumes (Task 19): `liftPoints`, `personalBests`, `PersonalBest`, `splitName`, `liftGroups`, `LiftItem`, `LiftChart` (signatures above).
- Consumes (Task 15): `exerciseHistory(entries, exerciseId): Session[]`, `priorBest(entries, exerciseId, before): Best | null`, `markPRs(sets, prior): boolean[]`, `formatKg(n): string`, `formatSets(sets): string`.
- Consumes (Task 1): `exerciseKey(name: string): string` from `@/lib/data` (re-exported from `normalize.ts`).
- Consumes (Task 14): `data.exercises: Exercise[]`, `data.renameExercise(id: string, name: string): Promise<boolean>` (optimistic, reverts and calls `onError` with the store's message, for example "You already have an exercise with that name.").
- Consumes (Tasks 11–12): `useSettings()` gives `view: ViewKey` and `setView(view)`; `HabitTracker` reads them as `view: savedView, setView`. `VIEWS` includes `"lifts"`. `ViewSwitcher` takes `hidden?: readonly ViewKey[]`. `CalendarHeader` takes `hiddenViews?: readonly ViewKey[]`. `HabitTracker` has, at module scope, `const HIDDEN_VIEWS: readonly ViewKey[] = ["lifts"]` and `function visibleView(saved: ViewKey, hidden: readonly ViewKey[]): ViewKey` (the saved view when it exists and is not hidden, else the first visible view), and in the component `const view = visibleView(savedView, HIDDEN_VIEWS);` and `hiddenViews={HIDDEN_VIEWS}`.
- Produces:
  ```ts
  export function PencilIcon(props: { className?: string; style?: React.CSSProperties }): JSX.Element;   // src/components/ui/icons.tsx
  export function LiftsView(props: {                                                                   // src/components/lifts/LiftsView.tsx
    habits: Habit[]; subtasksByHabit: Record<string, Subtask[]>;
    entries: HabitEntry[]; exercises: Exercise[];
    onRename: (id: string, name: string) => Promise<boolean>;
  }): JSX.Element;
  ```

- [ ] **Step 1: Add the pencil icon**

Append to the end of `src/components/ui/icons.tsx`:

```tsx
export function PencilIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M13.6 3.9a1.8 1.8 0 0 1 2.5 2.5L7.5 15 4 16l1-3.5 8.6-8.6Z" {...stroke} />
      <path d="m12 5.5 2.5 2.5" {...stroke} />
    </svg>
  );
}
```

- [ ] **Step 2: Create the Lifts view**

Create `src/components/lifts/LiftsView.tsx`:

```tsx
"use client";

import { useMemo, useState } from "react";
import { LiftChart } from "@/components/lifts/LiftChart";
import { PencilIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import {
  exerciseKey,
  type Exercise,
  type Habit,
  type HabitEntry,
  type Subtask,
} from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { addDays, formatShortDate, today, type ISODate } from "@/lib/dates";
import {
  exerciseHistory,
  formatKg,
  formatSets,
  liftGroups,
  liftPoints,
  markPRs,
  personalBests,
  priorBest,
  splitName,
  type LiftItem,
  type PersonalBest,
} from "@/lib/workout";

const RANGES = ["3m", "6m", "1y", "all"] as const;
type RangeKey = (typeof RANGES)[number];

const RANGE_LABELS: Record<RangeKey, string> = {
  "3m": "3 months",
  "6m": "6 months",
  "1y": "1 year",
  all: "All",
};

/** How far back each range reaches; `null` keeps everything. */
const RANGE_DAYS: Record<RangeKey, number | null> = { "3m": 91, "6m": 182, "1y": 365, all: null };

const sectionTitle = "text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted";

/** "Dec 14", or "Dec 14, 2025" for another year. */
function sessionDate(date: ISODate, todayISO: ISODate) {
  return date.slice(0, 4) === todayISO.slice(0, 4)
    ? formatShortDate(date)
    : `${formatShortDate(date)}, ${date.slice(0, 4)}`;
}

function bestLabel(best: PersonalBest) {
  return best.weight !== null
    ? `${formatKg(best.weight)} kg`
    : `${best.bodyweightReps ?? 0} reps`;
}

/**
 * Progress per exercise. Sets are read by exercise id across every workout
 * habit and split, so removing a split or renaming an exercise never loses
 * history.
 */
export function LiftsView({
  habits,
  subtasksByHabit,
  entries,
  exercises,
  onRename,
}: {
  habits: Habit[];
  subtasksByHabit: Record<string, Subtask[]>;
  entries: HabitEntry[];
  exercises: Exercise[];
  onRename: (id: string, name: string) => Promise<boolean>;
}) {
  const { notify } = useToast();
  const todayISO = today();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [range, setRange] = useState<RangeKey>("3m");
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");

  const groups = useMemo(
    () => liftGroups(entries, exercises, habits, subtasksByHabit),
    [entries, exercises, habits, subtasksByHabit],
  );
  const bests = useMemo(() => personalBests(entries, exercises), [entries, exercises]);
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises]);

  const items = groups.flatMap((group) => group.items);
  // Until something is picked, open on the lift logged most recently.
  const selected =
    items.find((item) => item.exercise.id === selectedId) ??
    items.reduce<LiftItem | null>(
      (latest, item) => (latest === null || item.last.date > latest.last.date ? item : latest),
      null,
    );
  const exerciseId = selected?.exercise.id ?? null;

  const points = useMemo(() => {
    if (!exerciseId) return [];
    const days = RANGE_DAYS[range];
    return liftPoints(entries, exerciseId, days === null ? null : addDays(todayISO, -days));
  }, [entries, exerciseId, range, todayISO]);

  // Newest first, each flagged when one of its sets beat every earlier date.
  const history = useMemo(() => {
    if (!exerciseId) return [];
    return [...exerciseHistory(entries, exerciseId)].reverse().map((session) => ({
      session,
      pr: markPRs(session.sets, priorBest(entries, exerciseId, session.date)).some(Boolean),
    }));
  }, [entries, exerciseId]);

  if (!selected) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <p className="rounded-md border border-dashed border-line-strong px-5 py-10 text-center text-[15px] text-muted">
          No lifts logged yet. Tick a split on a workout habit, then log its exercises in the
          entry.
        </p>
      </div>
    );
  }

  const color = habitColor(habits.find((h) => h.id === selected.last.habitId)?.color);

  const select = (id: string) => {
    setSelectedId(id);
    setEditing(false);
  };

  const startRename = () => {
    setDraftName(selected.exercise.name);
    setEditing(true);
  };

  const commitRename = () => {
    const name = draftName.trim();
    setEditing(false);
    if (!name || name === selected.exercise.name) return;
    // Checked here as well as in the store, so a clash never flashes the
    // taken name in the list before the optimistic rename reverts.
    const taken = exercises.some(
      (e) => e.id !== selected.exercise.id && exerciseKey(e.name) === exerciseKey(name),
    );
    if (taken) {
      notify("You already have an exercise with that name.", "error");
      return;
    }
    void onRename(selected.exercise.id, name);
  };

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
      <nav
        aria-label="Exercises"
        className="quiet-scroll max-h-64 overflow-auto rounded-sm border border-line bg-surface lg:max-h-none lg:self-start"
      >
        {groups.map((group) => (
          <section key={group.key} className="pb-1.5">
            <h3 className="sticky top-0 bg-surface px-3 pb-1 pt-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
              {group.label}
            </h3>
            <ul>
              {group.items.map((item) => {
                const active = item.exercise.id === selected.exercise.id;
                return (
                  <li key={item.exercise.id}>
                    <button
                      type="button"
                      onClick={() => select(item.exercise.id)}
                      aria-current={active ? "true" : undefined}
                      className={`flex w-full items-baseline justify-between gap-3 px-3 py-1.5 text-left transition-colors duration-150 ${
                        active ? "bg-accent-tint" : "hover:bg-sunken"
                      }`}
                    >
                      <span className="min-w-0">
                        <span
                          className={`block truncate text-[14.5px] text-ink ${
                            active ? "font-semibold" : ""
                          }`}
                        >
                          {item.exercise.name}
                        </span>
                        <span className="block text-[12.5px] text-muted">
                          {sessionDate(item.last.date, todayISO)}
                        </span>
                      </span>
                      <span className="tabular shrink-0 text-[13px] text-ink-soft">
                        ★ {bestLabel(item.best)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </nav>

      <div className="min-w-0 space-y-9">
        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {editing ? (
              <input
                autoFocus
                value={draftName}
                maxLength={80}
                aria-label={`Rename ${selected.exercise.name}`}
                onChange={(event) => setDraftName(event.target.value)}
                onBlur={commitRename}
                onKeyDown={(event) => {
                  if (event.key === "Enter") commitRename();
                  if (event.key === "Escape") setEditing(false);
                }}
                className="min-w-0 flex-1 rounded-sm border border-line-strong bg-surface px-3 py-1.5 text-[17px] font-semibold text-ink transition-colors duration-150 focus:border-accent"
              />
            ) : (
              <h2 className="flex min-w-0 items-center gap-1 text-[19px] font-semibold tracking-[-0.015em] text-ink">
                <span className="truncate">{selected.exercise.name}</span>
                <button
                  type="button"
                  onClick={startRename}
                  aria-label={`Rename ${selected.exercise.name}`}
                  title="Rename"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
                >
                  <PencilIcon className="h-[16px] w-[16px]" />
                </button>
              </h2>
            )}

            <div
              role="group"
              aria-label="Chart range"
              className="inline-flex rounded-sm border border-line-strong bg-sunken p-0.5"
            >
              {RANGES.map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={range === key}
                  onClick={() => setRange(key)}
                  className={`rounded-xs px-2.5 py-1 text-[13px] font-medium transition-colors duration-150 ${
                    range === key
                      ? "bg-surface text-ink shadow-[0_1px_2px_rgba(38,35,31,0.08)]"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {RANGE_LABELS[key]}
                </button>
              ))}
            </div>
          </div>

          <p className="mt-1 text-[14px] text-muted">
            Best <span className="tabular font-semibold text-ink">{bestLabel(selected.best)}</span>{" "}
            on {sessionDate(selected.best.date, todayISO)}
          </p>

          <div className="mt-4 rounded-sm border border-line bg-surface p-4">
            <LiftChart points={points} color={color} />
          </div>
        </section>

        <section>
          <h3 className={sectionTitle}>History</h3>
          <table className="mt-3 w-full text-left text-[14px]">
            <thead>
              <tr className="border-b border-line text-[12.5px] text-muted">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Date
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Split
                </th>
                <th scope="col" className="py-2 font-medium">
                  Sets
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {history.map(({ session, pr }, index) => (
                <tr key={`${session.date}-${index}`}>
                  <td className="tabular whitespace-nowrap py-2 pr-4 align-top text-ink-soft">
                    {sessionDate(session.date, todayISO)}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-4 align-top text-ink-soft">
                    {splitName(habits, subtasksByHabit, session.habitId, session.subtaskId)}
                  </td>
                  <td className="tabular py-2 text-ink">
                    {formatSets(session.sets)}
                    {pr && (
                      <span className="ml-2 whitespace-nowrap text-[12.5px] font-semibold text-accent-strong">
                        ★ PR
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h3 className={sectionTitle}>Personal bests</h3>
          <table className="mt-3 w-full text-left text-[14px]">
            <thead>
              <tr className="border-b border-line text-[12.5px] text-muted">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Exercise
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Best
                </th>
                <th scope="col" className="py-2 font-medium">
                  Date
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {bests.map((best) => (
                <tr
                  key={best.exerciseId}
                  className={best.exerciseId === selected.exercise.id ? "bg-accent-tint" : ""}
                >
                  <td className="py-1 pr-4">
                    <button
                      type="button"
                      onClick={() => select(best.exerciseId)}
                      className="-mx-1 rounded-xs px-1 py-1 text-left text-ink transition-colors duration-150 hover:text-accent-strong"
                    >
                      {names.get(best.exerciseId)}
                    </button>
                  </td>
                  <td className="tabular whitespace-nowrap py-2 pr-4 text-ink">
                    {bestLabel(best)}
                  </td>
                  <td className="tabular whitespace-nowrap py-2 text-ink-soft">
                    {sessionDate(best.date, todayISO)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Import the view in `HabitTracker`**

In `src/components/HabitTracker.tsx`, add the import directly below the
`JournalView` import:

Before:

```tsx
import { JournalView } from "@/components/journal/JournalView";
```

After:

```tsx
import { JournalView } from "@/components/journal/JournalView";
import { LiftsView } from "@/components/lifts/LiftsView";
```

- [ ] **Step 4: Show the tab only while a workout habit exists**

Task 11 put a module-level `HIDDEN_VIEWS` list and a `visibleView(saved,
hidden)` helper in `HabitTracker.tsx`, and Task 12 set the list to `["lifts"]`.
`visibleView` already sends a hidden saved tab to the first visible tab, which
is Today. So the fallback needs no effect: the hidden list just has to depend on
the habits. The saved value is never overwritten, so Lifts comes back with the
first workout habit.

Replace the constant. Before (as Task 12 left it):

```tsx
// Tabs not on offer yet. A saved tab that is hidden, or no longer exists,
// falls back to the first tab that is on offer.
const HIDDEN_VIEWS: readonly ViewKey[] = ["lifts"];
```

After:

```tsx
// Lifts is on offer only while some habit tracks workouts. A saved tab that is
// hidden, or no longer exists, falls back to the first tab that is on offer.
const LIFTS_HIDDEN: readonly ViewKey[] = ["lifts"];
const NONE_HIDDEN: readonly ViewKey[] = [];
```

Derive the hidden list from the habits. Before:

```tsx
  const { gridMode, setGridMode, view: savedView, setView } = useSettings();
  const view = visibleView(savedView, HIDDEN_VIEWS);
```

After:

```tsx
  const { gridMode, setGridMode, view: savedView, setView } = useSettings();
  // A saved "lifts" shows Today while no habit tracks workouts. The saved value
  // stays, so the tab returns with the first workout habit.
  const hasWorkouts = data.habits.some((h) => h.tracking === "workout");
  const hiddenViews = hasWorkouts ? NONE_HIDDEN : LIFTS_HIDDEN;
  const view = visibleView(savedView, hiddenViews);
```

(`data` is declared above this line: `const data = useHabitData(onError);`.)

Pass it to the header. Before:

```tsx
        hiddenViews={HIDDEN_VIEWS}
```

After:

```tsx
        hiddenViews={hiddenViews}
```

Run: `grep -n "HIDDEN_VIEWS" src/components/HabitTracker.tsx`
Expected: no output (no use of the old name is left).

- [ ] **Step 5: Give Lifts no period in the header**

Lifts has no month or week to step through, so it gets the same header as
Journal: no ‹ › buttons and no month selector. (`showMonthSelector` already
stays false: `isGridLike` covers only Grid and Consistency.)

Before (as Task 11 left it):

```tsx
  const periodLabel =
    view === "journal"
      ? null
      : isDayView
```

After:

```tsx
  const periodLabel =
    view === "journal" || view === "lifts"
      ? null
      : isDayView
```

- [ ] **Step 6: Render the view**

In the render, the views other than Grid sit inside
`<div className="h-full overflow-auto quiet-scroll">` as a chain of ternaries.
Add a `view === "lifts"` branch directly before the branch that renders
`<ConsistencyView`.

Before (the end of the chain):

```tsx
            ) : (
              <ConsistencyView
```

After:

```tsx
            ) : view === "lifts" ? (
              <LiftsView
                habits={data.habits}
                subtasksByHabit={data.subtasksByHabit}
                entries={data.entryList}
                exercises={data.exercises}
                onRename={data.renameExercise}
              />
            ) : (
              <ConsistencyView
```

Task 12 renders Today in its own top-level branch, so this inner chain (Journal,
Weekly, Consistency) is still the one from before Phase 2.

- [ ] **Step 7: Name the Lifts header**

In `src/components/calendar/CalendarHeader.tsx`, the header shows "All entries"
whenever there is no period. Lifts needs its own name.

Before:

```tsx
        {periodLabel === null && (
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-ink">All entries</h2>
        )}
```

After:

```tsx
        {periodLabel === null && (
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
            {view === "lifts" ? "Lifts" : "All entries"}
          </h2>
        )}
```

- [ ] **Step 8: Let six tabs fit a phone**

Task 11 narrowed the tab padding below `sm` so five tabs fit at 390px. Lifts is
a sixth: the strip then needs about 410px, and a 390px phone has 358px between
the gutters. Let the strip scroll sideways inside itself instead of pushing the
page wider.

In `src/components/ui/ViewSwitcher.tsx`, before:

```tsx
      className="inline-flex rounded-sm border border-line-strong bg-sunken p-0.5"
```

After:

```tsx
      className="quiet-scroll inline-flex max-w-full overflow-x-auto rounded-sm border border-line-strong bg-sunken p-0.5"
```

In `src/components/calendar/CalendarHeader.tsx` (the toolbar Task 11 made
wrap), before:

```tsx
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
```

After:

```tsx
        <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
```

At 1280px nothing moves. At 390px the switcher wraps onto its own line, is
capped at the row width, and scrolls sideways inside itself.

- [ ] **Step 9: Run the checks**

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: `✔ No ESLint warnings or errors`

Run: `npm test`
Expected: all test files pass, 0 failed.

- [ ] **Step 10: Look at it in demo mode**

Run: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100`

Open `http://localhost:3100` with the demo data from the Phase 3 checkpoint (if
the store is empty: "Create one", any email and password, then "Load demo
data").

1. The tab strip shows **Lifts** after Consistency. Click it. The header reads
   "Lifts" with no ‹ › buttons and no month selector.
2. The left list shows the Gym splits as group titles (Chest, Back, Legs,
   Shoulders, in that order, for the splits that have logged exercises). Each
   row shows a name, a date, and `★` with a weight in kg.
3. The most recently logged exercise is selected. The chart shows bars and a
   line in the Gym colour. Hover a bar: the tooltip reads like
   `Dec 14: top set 70 kg · volume 1,070 kg`.
4. Click the pencil, type `Flat Bench Press`, press Enter. The name changes in
   the heading, the list and the Personal bests table.

Stop the dev server (Ctrl+C).

- [ ] **Step 11: Commit**

```bash
git add src/components/ui/icons.tsx src/components/lifts/LiftsView.tsx src/components/HabitTracker.tsx src/components/calendar/CalendarHeader.tsx src/components/ui/ViewSwitcher.tsx
git commit -m "$(cat <<'EOF'
Add the Lifts view with progress chart, history, bests and rename

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

### Task 21: README, final checks and the full walkthrough

**Files:**
- Modify: `README.md:3-4` (intro), `:19-24` (Day total), `:42` (Today heading), `:109-123` (Views), `:125-135` (Running it), `:137-157` (Connecting Supabase, Deploying), `:159-177` (Layout), `:187-191` (Data loading)

No earlier task touches `README.md`, so the "Before" text below is exact. The
line numbers are those of the file before this task starts. Each step that adds
lines moves everything after it, so match the quoted text, not the numbers.

**Interfaces:**
- Consumes: the finished behaviour of Tasks 1–20, as the spec describes it.
- Produces: documentation only.

- [ ] **Step 1: Update the intro**

Before (`README.md:3-4`):

```markdown
A habit tracker that remembers what actually happened. Rows are habits, columns
are days, and any completion can carry a photo and a note.
```

After:

```markdown
A habit tracker that remembers what actually happened. Rows are habits, columns
are days, and any completion can carry a photo and a note. A habit can be daily,
due on fixed weekdays, or a weekly target. A day can record a tick, a typed
amount, or a gym session with every set.
```

- [ ] **Step 2: Say which habits the day total counts**

Before (`README.md:21-24`):

```markdown
A chart sits under the habits, one bar per day. Each bar is **stacked out of
the habits that earned it**: every habit owns an equal slice of the day, scaled
by how much of it got done, in that habit's own colour. So the stack height is
the day's completion and each band shows who contributed.
```

After:

```markdown
A chart sits under the habits, one bar per day. Each bar is **stacked out of
the habits that earned it**: every habit **due that day** owns an equal slice of
the day, scaled by how much of it got done, in that habit's own colour. So the
stack height is the day's completion and each band shows who contributed.

Daily habits are always due. A weekday habit is due on its listed days only.
Weekly habits never appear in the chart, because they score a week, not a day.
A day with no due habits draws no bar.
```

- [ ] **Step 3: Rename the old "Today" section**

The README's `## Today` section is about today's column in the grid. The app
now has a Today tab, so give the old section a precise name.

Before (`README.md:42`):

```markdown
## Today
```

After:

```markdown
## Today's column
```

- [ ] **Step 4: Add the new feature sections**

Insert this block directly above the line `## Views` (`README.md:109`), with one
blank line after it:

````markdown
## Schedules and tracking

Each habit picks a **schedule** and a **tracking** type in the Habits panel.
Existing habits are daily ticks and behave exactly as before.

| Schedule | Due on | Scored per |
|---|---|---|
| Daily | every day | day |
| Days | the listed weekdays, e.g. Mon · Wed · Fri | day |
| Weekly | no fixed day | week, Monday to Sunday |

- **Tick** — the toggle, or subtasks with equal shares.
- **Amount** — the day stores a number, e.g. 4 questions. The target is per day
  for daily and weekday habits, and a total per week for weekly ones. Amount
  habits hide their subtasks.
- **Workout** — scored like a tick, plus a log of exercises and sets. See
  *Workout log*.

A weekly habit is complete when:

- it has subtasks, and every subtask is ticked at least once that week. Gym with
  Chest, Back, Legs and Shoulders is complete once all four are ticked, on any
  days.
- it tracks an amount, and the week's sum reaches the target. DSA with a target
  of 15 questions: 4 + 5 + 3 + 3 = 15, complete on the Sunday.
- otherwise, it is ticked on `target` days of the week.

In the grid, a weekday habit's off days are hatched. A log on an off day still
shows its mark but adds nothing to %, streaks or the chart. A weekly row shows a
mark only on days something was done: ✓, the amount, or the initials of the
ticked splits. Its label shows this week's progress (`2/4 this week`,
`12/15 questions`), and the Sunday cell carries a week pill.

Changing a habit's settings re-scores its history. No stored data changes.

## Quick ticks

- **Today** is the first tab. It lists the habits due on the selected day, then
  this week's weekly habits, then the weekday habits that are off that day
  (folded). Tap the round button to tick, a chip to tick a subtask, or − / + to
  change an amount. In this tab, ‹ › step one day.
- In the **grid**, a tap on a past or today cell ticks a plain habit straight
  away. A habit with subtasks, an amount or a workout opens a small popover at
  the cell. A tap on a future cell still opens the entry, so a stray tap can't
  mark tomorrow done.
- The ⤢ corner button opens the full entry. It shows on hover in Compact mode
  and always in Detailed mode. On touch, a 500 ms long-press does the same.
- Every quick change raises a toast with **Undo** for 5 seconds.
- An amount saves 600 ms after the last tap, so tapping + five times sends one
  write.
- Unticking keeps photos, the note, the amount and the workout. If the entry
  then holds nothing at all, the app deletes it, so no grey "logged" dot is
  left behind.

## Workout log

A workout habit's entry shows one block per ticked split. Each exercise card
shows the best so far, "Last time" with the sets of the most recent earlier
session, and one row per set: weight in kg (− / + in 2.5 kg steps), reps, ✓, and
★ when the set is a PR.

- **Copy last session.** When you tick a split, the entry copies the exercise
  list and set count of the last session of that split. The copied sets start
  **unconfirmed**: empty inputs with last time's numbers as placeholders. ✓, or
  typing into a set, confirms it. Only confirmed sets are saved. Real copied
  values would record an exercise you skipped as done. Placeholders keep the log
  honest and still show the number to beat.
- **PRs.** A set is a PR when its weight beats every earlier date and every
  earlier set of the same session. A tie is not a PR. Bodyweight sets compare
  reps. The first session of an exercise shows no PRs.
- **Volume** is Σ weight × reps: 60×10 + 65×8 + 70×6 = 1,540 kg.
- Exercises live in their own table, so one name is shared across splits and
  days. Sets live as JSON in the entry row, so one upsert saves the whole day or
  nothing. Removing a split hides its blocks in the entry but keeps them in
  storage, so lift history survives.

## Lifts

The **Lifts** tab shows only while a habit tracks workouts. If the last one
goes while the tab is open, the app falls back to Today.

- The list groups exercises under the split they were last logged in, each with
  its best and its last date.
- The chart has one step per session: a line for the top set and bars for
  volume, each on its own scale. The line spans the lowest to the highest top
  set in view, so 60 → 70 kg reads as a climb. Ranges: 3 months (default),
  6 months, 1 year, all. A bodyweight exercise charts best reps and total reps.
- History lists every session, newest first, with its split, its sets and ★ PR.
- Personal bests lists every exercise with its best weight (or reps) and the
  date it was first reached.
- The pencil renames an exercise. Entries store the exercise id, so history
  follows the new name. A name that is already taken is refused with a toast.

````

- [ ] **Step 5: Update the Views section**

Before (`README.md:109-123`):

```markdown
## Views

- **Grid** — the month, one row per habit. Sticky habit names, sticky dates.
  Two densities, toggled in the header and remembered between sessions:
  - **Compact** — one mark per day, the whole month at a glance.
  - **Detailed** — the same rows and columns, but each cell opens up to show the
    photo thumbnail and note attached to that day, so the grid doubles as the
    dashboard. Columns widen, so a month scrolls horizontally.
- **Journal** — chronological entries; written entries get a card, bare
  completions collapse to one line. Filterable by habit.
- **Weekly** — one week plus a visual review of that week's photos and notes.
- **Consistency** — completion percentage, current streak, best streak.

Clicking any cell opens the entry drawer: completion toggle, photo, notes, save,
delete. `Cmd/Ctrl + Enter` saves.
```

(The line numbers count from before Step 4. After Step 4 the section starts
further down. Match the text, not the numbers.)

After:

```markdown
## Views

The app opens on the tab you used last. A first visit opens on Today.

- **Today** — one day's habits as cards you tick in place. See *Quick ticks*.
- **Grid** — the month, one row per habit. Sticky habit names, sticky dates.
  Two densities, toggled in the header and remembered between sessions:
  - **Compact** — one mark per day, the whole month at a glance.
  - **Detailed** — the same rows and columns, but each cell opens up to show the
    photo thumbnail and note attached to that day, so the grid doubles as the
    dashboard. Columns widen, so a month scrolls horizontally.
- **Journal** — chronological entries; written entries get a card, bare
  completions collapse to one line. An amount reads `4 questions`, and a workout
  adds one line per split, e.g. `Chest · 4 exercises · 1,540 kg · ★ 1 PR`.
  Filterable by habit.
- **Weekly** — one week plus a visual review of that week's photos and notes.
  Weekly habits get a last column with the week's `done/total`.
- **Consistency** — completion percentage, current streak, best streak. Weekday
  habits count their scheduled days only. Weekly habits count weeks, so the
  streak reads "3 week streak".
- **Lifts** — progress per exercise, shown while a habit tracks workouts. See
  *Lifts*.

A tap on a past or today cell ticks it in place (see *Quick ticks*). The ⤢
corner button opens the entry drawer: completion toggle, amount, workout log,
photos, notes, save, delete. `Cmd/Ctrl + Enter` saves.
```

- [ ] **Step 6: Add `npm test` and the new demo habits to "Running it"**

Before (`README.md:127-135`):

````markdown
```bash
npm install
npm run dev
```

Without Supabase credentials the app runs in **demo mode**: accounts and entries
live in `localStorage`, photos in IndexedDB. Everything works, but the data
never leaves the browser. The empty state offers "Load demo data" (development
builds only) to fill six habits and about five weeks of realistic entries.
````

After:

````markdown
```bash
npm install
npm run dev
npm test        # Vitest, once
```

Without Supabase credentials the app runs in **demo mode**: accounts and entries
live in `localStorage`, photos in IndexedDB. Everything works, but the data
never leaves the browser. The empty state offers "Load demo data" (development
builds only) to fill a set of habits with about five weeks of realistic
entries. Among them are a weekly Gym with four splits and logged sets, a weekly
DSA total of 15 questions, and a Swim due Mon · Wed · Fri.

To force demo mode while `.env` or `.env.local` holds Supabase keys, blank them
for one run: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev`.
An empty variable in the shell wins over the files.

## Tests

`npm test` runs Vitest over the `*.test.ts` files that sit next to the code in
`src/lib`. They cover the pure logic: schedule scoring and streaks, week
boundaries across months and years, the quick-tick merge and the untick rule,
last session, PRs, volume and lift points, and the normalizers that read old
rows. The UI has no automated tests. Check it in demo mode in a browser, at
desktop and phone width.
````

- [ ] **Step 7: List every migration and the deploy order**

Before (`README.md:140-144`):

```markdown
2. Run `supabase/migrations/0001_init.sql` in the SQL editor. It creates
   `profiles`, `habits`, and `habit_entries` with indexes, the
   `(user_id, habit_id, date)` unique constraint, row-level security on every
   table, and a private `habit-photos` storage bucket scoped to `auth.uid()`.
3. Add to `.env.local`:
```

After:

```markdown
2. Run `supabase/migrations/0001_init.sql` in the SQL editor. It creates
   `profiles`, `habits`, and `habit_entries` with indexes, the
   `(user_id, habit_id, date)` unique constraint, row-level security on every
   table, and a private `habit-photos` storage bucket scoped to `auth.uid()`.
3. Run `0002` to `0006` in order. Each one is safe to re-run. `0006` adds the
   schedule and tracking columns on `habits`, `amount` and `workout` on
   `habit_entries`, and the `exercises` table with its RLS policies.
4. Add to `.env.local`:
```

Then, in `## Deploying`, before (`README.md:155-157`):

```markdown
Push to GitHub, import into Vercel, add the two environment variables, deploy.
No secrets are committed; the anon key is public by design and every table is
protected by RLS.
```

After:

```markdown
Push to GitHub, import into Vercel, add the two environment variables, deploy.
No secrets are committed; the anon key is public by design and every table is
protected by RLS.

Run each new migration in the SQL editor **before** you deploy the code that
needs it. For this version that is `0006_schedules_amounts_workouts.sql`. Every
new column has a default, so the version already deployed keeps working on the
new schema.
```

- [ ] **Step 8: Update the layout tree**

Before (`README.md:161-177`):

````markdown
```
src/
  app/                     layout, globals, single entry point
  components/
    calendar/              CalendarGrid, CalendarHeader, HabitCell, MonthSelector
    entries/               EntryDialog, PhotoUploader, NotesEditor, EntryPhoto
    habits/                HabitManager, EmptyState
    journal/  weekly/  consistency/
    ui/                    Button, Modal, Toast, Skeleton, ViewSwitcher, icons
  lib/
    dates.ts               calendar-day helpers (ISO strings, never timestamps)
    stats.ts               completion percentage, current streak, best streak
    data/                  HabitStore interface + Supabase and browser-local impls
    hooks/useHabitData.ts  habits + entries, optimistic writes, in-memory lookup
    supabase/client.ts
supabase/migrations/       schema, indexes, RLS, storage policies
```
````

After:

````markdown
```
src/
  app/                     layout, globals, single entry point
  components/
    calendar/              CalendarGrid, CalendarHeader, HabitCell, DayTotalChart,
                           QuickPopover, MonthSelector
    entries/               EntryDialog, AmountInput, WorkoutLog, PhotoUploader,
                           NotesEditor, EntryPhoto
    habits/                HabitManager, ScheduleEditor, EmptyState
    today/                 TodayView
    lifts/                 LiftsView, LiftChart
    journal/  weekly/  consistency/
    ui/                    Button, Modal, Toast, Skeleton, ViewSwitcher, icons
  lib/
    dates.ts               calendar-day helpers (ISO strings, never timestamps)
    progress.ts            one day's fraction for a habit and its subtasks
    schedule.ts            due days, week progress, schedule-aware % and streaks
    quick.ts               one-tap merge and the untick rule
    workout.ts             last session, PRs, volume, lift points
    stats.ts               completion percentage, current streak, best streak
    *.test.ts              Vitest unit tests, next to the code they cover
    data/                  HabitStore interface + Supabase and browser-local impls
    hooks/useHabitData.ts  habits, entries, exercises; optimistic writes, in-memory lookup
    supabase/client.ts
supabase/migrations/       schema, indexes, RLS, storage policies
```
````

- [ ] **Step 9: Update "Data loading"**

Before (`README.md:189-191`, the whole section body):

```markdown
One query for habits, one for entries, then an in-memory `entryMap[habitId][date]`
the grid renders from — no request per cell. Writes are optimistic and revert
with a toast if the backend rejects them.
```

After:

```markdown
One query each for habits, subtasks, exercises and entries, then an in-memory
`entryMap[habitId][date]` the grid renders from — no request per cell. Writes
are optimistic and revert with a toast if the backend rejects them.

A day's amount and workout live in the entry row (`amount`, and `workout` as
JSON), so one upsert saves the whole day or nothing. The Today view, the grid
popover and the entry drawer all write through the same optimistic
`saveEntry`.
```

- [ ] **Step 10: Check the README renders**

Run: `grep -n "^## " README.md`
Expected, in this order: `## The grid is one continuous stream`, `## Day total`,
`## Today's column`, `## Appearance`, `## Pictures`,
`## Habits, subtasks, and colour`, `## Schedules and tracking`,
`## Quick ticks`, `## Workout log`, `## Lifts`, `## Views`, `## Running it`,
`## Tests`, `## Connecting Supabase`, `## Deploying`, `## Layout`,
`## Notes on dates`, `## Data loading`.

Run: `grep -c '```' README.md`
Expected: an even number (every code fence is closed).

- [ ] **Step 11: Commit**

```bash
git add README.md
git commit -m "$(cat <<'EOF'
Document schedules, quick ticks, the workout log and Lifts

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 12: Phase 4 checkpoint — full checks**

Run: `npm test`
Expected: every test file passes, 0 failed. The list includes
`src/lib/data/normalize.test.ts`, the schedule, quick and workout test files
from Phases 1–3, and `src/lib/workout.lifts.test.ts` with 15 tests.

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: `✔ No ESLint warnings or errors`

Run: `npm run build`
Expected: `✓ Compiled successfully`, the route table, exit code 0.

Run: `git status --short`
Expected: no output (everything is committed).

- [ ] **Step 13: Phase 4 checkpoint — start demo mode with fresh data**

Run: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100`

The banner "Demo mode — data is stored in this browser." must show under the
header. If it does not, stop: the app is talking to Supabase.

In the browser, open `http://localhost:3100`. Open DevTools → Application →
Storage → **Clear site data** for `http://localhost:3100` (this clears only the
demo `localStorage` and IndexedDB), then reload. Set the DevTools device toolbar
to **Responsive, 1280 × 800**. Keep the Console open and watch for red errors and
React warnings the whole time.

1. Click "Create one", enter `lifts@example.com` / `demo-pass-1`, click
   "Create account".
2. On the empty state click "Load demo data". Wait for the "Demo data loaded."
   toast.
3. The app opens on **Today** (first visit), with the long date of the day you
   run this in the header, e.g. "Thursday, December 17".

- [ ] **Step 14: Phase 4 checkpoint — every view at 1280px**

1. **Today.** The header summary reads `done/due · %`. Sections **Due today**,
   **This week** and a folded **Not today (n) ▸** are present. **This week**
   holds Gym (chips Chest, Back, Legs, Shoulders, done chips read e.g.
   `Chest · Mon`) and DSA (`[ − ] n [ + ] questions today`). Click ‹: the header
   moves back one day. Click "Today": it returns.
   Tap a plain daily habit's round button: it ticks and a toast with **Undo**
   shows. Click Undo: the tick goes away.
2. **Grid.** Compact mode. Swim's Tue/Thu/Sat/Sun cells are hatched. Gym's
   cells show split initials (e.g. `C`, `BL`), the Gym label reads
   `n/4 this week`, and each started week's Sunday cell has a pill. DSA cells
   show numbers. Tap today's cell of a plain daily habit: it toggles, with an
   Undo toast. Tap today's Gym cell: a popover with split chips and "Open entry"
   opens. Press Escape: it closes. Switch to **Detailed**: the ⤢ button shows in
   the cells without hovering. Click ⤢ on a past Gym cell that has a ticked split: the entry
   drawer opens with a workout block per ticked split, and "Last time" lines
   under the exercises. Close it.
3. **Journal.** A DSA card or line reads like `4 questions`. A Gym entry shows
   lines like `Chest · 4 exercises · 1,540 kg`.
4. **Weekly.** Gym and DSA have a last column with `done/total` (✓ when
   complete). Swim's off days are hatched.
5. **Consistency.** Gym and DSA read "… week streak". Swim reads "… day
   streak", and its month bar hatches Tue, Thu, Sat and Sun.
6. **Lifts.** The tab shows after Consistency. The header reads "Lifts" with no
   ‹ › and no month selector.
   - The list groups exercises under Chest, Back, Legs, Shoulders (split order).
     Each row has a name, a last date and `★ <best> kg`.
   - The most recently logged exercise is selected and highlighted. Under its
     name: "Best X kg on <date>".
   - The chart shows tinted bars and a line with dots in the Gym colour. The
     legend reads `Top set A–B kg` and `Volume up to N kg`. "3 months" is
     pressed. Hover a column: the tooltip reads
     `<date>: top set … kg · volume … kg`.
   - Click "1 year", then "All": the chart redraws, never with fewer sessions
     than "3 months". Click "3 months" again.
   - **History** lists sessions newest first: date, split (e.g. Chest), sets
     like `60×10 · 62.5×8 · 65×6`. Rows that set a record end with `★ PR`. The
     oldest row has no `★ PR`.
   - **Personal bests** lists every logged exercise in name order with
     `N kg` (or `N reps`) and a date. Click another exercise's name: it becomes
     the selection, and its row is tinted.
7. **Rename.** Select the first exercise in the Chest group and note its old
   name. Click the pencil, type `Flat Bench Press`, press Enter. The heading,
   the list and Personal bests all show `Flat Bench Press`. Go to **Grid**, open
   (⤢) a past Gym cell with Chest ticked: the exercise card reads
   `Flat Bench Press`. Close the drawer and go back to **Lifts**.
8. **Rename clash.** Select a different exercise. Click the pencil, type
   `flat bench press`, press Enter. A red toast reads "You already have an
   exercise with that name." and the name stays as it was.
9. **Remembered tab.** With Lifts open, reload the page. The app opens on Lifts.
10. **Fallback.** With Lifts open, click "Habits". Expand Gym, set Track to
    **Tick**, click "Save settings", close the panel. The Lifts tab is gone and
    the app shows Today, with Today selected in the tabs. Reload: it still opens
    on Today. Open "Habits" again, set Gym back to **Workout**, save, close. The
    Lifts tab is back and the app shows Lifts again, because the saved tab was
    never overwritten. `Flat Bench Press` and its whole history are still there.
11. **Theme.** Open the settings menu and pick **Dark**, then **Midnight**. In
    Lifts the bars, the line and the dots stay readable on the dark surface.
    Switch back to **Warm paper**.

- [ ] **Step 15: Phase 4 checkpoint — every view at 390px**

Set the device toolbar to **Responsive, 390 × 844**, device type **Mobile** (so
DevTools emulates touch). In each view below, run this in the Console:
`document.documentElement.scrollWidth <= window.innerWidth`
Expected: `true` (the page never scrolls sideways).

1. **Header.** All six tabs can be reached. The strip scrolls sideways inside
   itself. Swipe or drag the strip: **Lifts** comes into view.
2. **Today.** Cards fill the width. The 44px round tick buttons and the
   − / + buttons are full size and do not overlap the names.
3. **Grid.** The grid scrolls sideways inside its own area. Tap a past Gym cell:
   the popover stays inside the screen. Long-press a cell for half a second: the
   entry drawer opens.
4. **Journal.** Cards fit the width. Workout summary lines wrap without
   cutting off.
5. **Weekly.** The table scrolls sideways inside its box, including the week
   column.
6. **Consistency.** Rows fit. The week-streak text wraps under the name when it
   must.
7. **Lifts.** The exercise list sits on top, at most 256px tall, and scrolls on
   its own. Below it: the name with the pencil, the range buttons (they wrap
   under the name when needed), the chart at full width, then History and
   Personal bests. In History the sets text wraps inside the Sets column. Tap an
   exercise in Personal bests: the selection changes.

Stop the dev server (Ctrl+C).

- [ ] **Step 16: Phase 4 checkpoint — record the result**

If every check above passed, the phase is done. Nothing to commit.

If a check failed, use superpowers:systematic-debugging to find the cause, fix
it in the file that owns it, run
`npm test && npx tsc --noEmit && npm run lint && npm run build`, and repeat the
failed walkthrough step. Commit each fix on its own. Name the files you changed
in `git add`, and write the subject as an imperative sentence that names the
defect. For example, if the Lifts list pushed the page wider than a phone:

```bash
git add src/components/lifts/LiftsView.tsx
git commit -m "$(cat <<'EOF'
Keep the Lifts list inside a phone screen

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Appendix: contracts


Every plan writer MUST use exactly these file paths, names, signatures and
rules. If you need something that is not here, add it inside your own phase and
say so in your report. Never rename or re-shape anything listed here.

Repo: `/home/kirito/habit-journal` (branch `feature/weekly-habits-workouts`).
Spec: `docs/superpowers/specs/2026-12-17-weekly-habits-and-workout-log-design.md`.

### Global constraints (copy into the plan header verbatim)

- Stack: Next 15 (app router, client components), React 19, TypeScript strict,
  Tailwind v4 (tokens: `text-ink`, `text-ink-soft`, `text-muted`, `bg-surface`,
  `bg-sunken`, `bg-page`, `border-line`, `border-line-strong`, `bg-accent`,
  `text-accent-strong`, `bg-accent-tint`, `text-danger`), zustand 5,
  supabase-js 2. Path alias `@/` = `src/`.
- Dates travel as ISO `YYYY-MM-DD` strings. Never `new Date("YYYY-MM-DD")`.
  Use helpers in `src/lib/dates.ts` (`addDays`, `weekStart`, `weekDays`,
  `fromISODate`, `today`, `formatShortDate`, `formatLongDate`, `WEEKDAY_LABELS`).
- A week is Monday–Sunday (`weekStart()`). Weekday numbers: 0 = Mon … 6 = Sun.
- Weight unit is kg only. `reps` is an integer 1–999. `weight` is 0–1000 or
  `null` (bodyweight).
- One new dependency only: `vitest@3.2.4` (dev). No chart or UI libraries.
- Habit colours go through `habitColor()`. Lighter tones use
  `color-mix(in srgb, <hex> N%, var(--color-surface))`, like the existing code.
- Match the surrounding code: comment density and tone, naming, Tailwind
  arbitrary sizes (`text-[14px]`), `"use client"` on components, optimistic
  writes that revert with `onError`.
- Commits: one per task, imperative message in the style of `git log`
  (e.g. "Add weekly schedules to habits"), body optional, and the last line:
  `Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>`.
- Checks: `npm test` (vitest run), `npx tsc --noEmit`, `npm run lint`,
  `npm run build`.
- Browser checks run in DEMO MODE ONLY:
  `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100`
  (empty variables override `.env`, so the app uses the localStorage store).
  Never run UI checks against the real Supabase project.
- The user runs `supabase/migrations/0006_schedules_amounts_workouts.sql` in
  the Supabase SQL editor before deploying. Plans never run it.

### Phases and task numbers (global numbering)

| Phase | Tasks | Writer |
|---|---|---|
| 1 Schedules + amount | 1–9 | agent `plan-p1` |
| 2 Quick ticks | 10–13 | agent `plan-p2` |
| 3 Workout log | 14–18 | agent `plan-p3` |
| 4 Lifts view + docs | 19–21 | agent `plan-p4` |

Phase 1
1. Vitest setup, migration 0006, types, normalizers (+ wire `normalizeHabit`
   into both stores' `listHabits`/`createHabit`, add `amount: null, workout: []`
   wherever an `EntryDraft` is built today: `EntryDialog.handleSave`,
   `lib/seed.ts`). Tests: `src/lib/data/normalize.test.ts`.
2. `src/lib/schedule.ts` — day/week scoring helpers (list A below). Tests.
3. `src/lib/schedule.ts` — `dayTotal`, `monthPercent`, `streaks` (list B). Tests.
4. Stores + hook: `createHabit(..., settings?)`, `updateHabitSettings` in both
   stores and `HabitStore`; `useHabitData.addHabit(..., settings?)`,
   `useHabitData.updateHabitSettings`.
5. Settings helpers (list C) with tests, `ScheduleEditor` component, wire into
   `HabitManager` (add form + expand panel; hide subtasks for amount habits),
   `HabitTracker` passes `onUpdateSettings`.
6. Grid: `HabitCell` (phase-1 props below), `CalendarGrid` (dayTotal, label
   subtitle, Sunday week pills), `DayTotalChart` (types from schedule, `due`),
   `.habit-offday` CSS in `globals.css`.
7. `AmountInput` + `useDebouncedAmount` + `MinusIcon`; `EntryDialog` amount
   section; save uses `storedCompleted`.
8. `ConsistencyView` (monthPercent/streaks, weekly rows as week segments,
   off days hatched), `WeeklyView` (cellState, off days, "Week" column),
   `JournalView` (amount shown, `habitUnit` on `JournalEntry`).
9. Seed (Gym weekly+workout with splits Chest/Back/Legs/Shoulders, DSA weekly
   amount target 15 "questions", Swim weekdays Mon/Wed/Fri) + phase checks +
   browser walkthrough.

Phase 2
10. `src/lib/quick.ts` (list D) + tests; `useHabitData.quickSave` /
    `restoreEntry`; `Toast` action button.
11. Settings store `view`; `ViewSwitcher` (today + lifts, `hidden`);
    `CalendarHeader` `hiddenViews`; `HabitTracker` day stepping for Today.
12. `TodayView` + `HabitTracker.handleQuick` (toast with Undo) + render Today.
13. Grid one-tap: `HabitCell` phase-2 props, ⤢ open button, long-press;
    `QuickPopover`; `CalendarGrid` owns popover state; phase checks.

Phase 3
14. Exercises in `HabitStore`, both stores, `useHabitData` (`exercises`,
    `addExercise`, `renameExercise`).
15. `src/lib/workout.ts` history/PR/stats/summary (list E1) + tests.
16. `src/lib/workout.ts` draft helpers (list E2) + tests.
17. `WorkoutLog` component; `EntryDialog` wiring (prefill on open and on
    split tick, `copiedFrom`, `focus` scroll, save rules).
18. Journal/Weekly workout summary lines; seed workouts with progressive sets;
    phase checks.

Phase 4
19. `workout.ts` lift helpers (list E3) + tests; `LiftChart`.
20. `LiftsView` + rename; `HabitTracker`/`ViewSwitcher` wiring (lifts shown
    only when a workout habit exists; persisted `lifts` falls back to `today`).
21. README update (new sections + layout + `npm test`), final full checks,
    browser walkthrough of every view at 1280px and 390px width.

### Data types — `src/lib/data/types.ts` (Task 1)

```ts
export type Schedule = "daily" | "weekly" | "weekdays";
export type Tracking = "check" | "amount" | "workout";

export type Habit = {
  id: string;
  user_id: string;
  name: string;
  position: number;
  is_active: boolean;
  color: string;
  image_path: string | null;
  /** When the habit is due. */
  schedule: Schedule;
  /** Due days for `weekdays`: 0 = Monday … 6 = Sunday. */
  weekdays: number[];
  tracking: Tracking;
  /** Per day for daily/weekday amounts; per week for weekly habits. */
  target: number | null;
  /** Label for amounts, e.g. "questions". */
  unit: string | null;
  created_at: string;
  updated_at: string;
};

export type HabitSettings = Pick<Habit, "schedule" | "weekdays" | "tracking" | "target" | "unit">;

export const DEFAULT_SETTINGS: HabitSettings = {
  schedule: "daily", weekdays: [], tracking: "check", target: null, unit: null,
};

export type Exercise = { id: string; user_id: string; name: string; created_at: string; updated_at: string };

/** kg; null = bodyweight. */
export type WorkoutSet = { weight: number | null; reps: number };
export type WorkoutBlock = {
  /** The split; null when the habit has no subtasks. */
  subtask_id: string | null;
  exercise_id: string;
  /** Only confirmed sets are ever stored. */
  sets: WorkoutSet[];
};

// HabitEntry and EntryDraft both gain:
//   amount: number | null;
//   workout: WorkoutBlock[];
```

`HabitStore` additions:

```ts
// Task 4
createHabit(name: string, color: string, imagePath?: string | null, settings?: HabitSettings): Promise<Habit>;
updateHabitSettings(id: string, settings: HabitSettings): Promise<void>;
// Task 14
listExercises(): Promise<Exercise[]>;
/** Returns the existing row when the name clashes (case and outer spaces ignored). */
createExercise(name: string): Promise<Exercise>;
/** Throws StoreError("You already have an exercise with that name.") on a clash. */
renameExercise(id: string, name: string): Promise<void>;
```

### Normalizers — `src/lib/data/normalize.ts` (Task 1)

```ts
export const MAX_REPS = 999;
export const MAX_WEIGHT = 1000;
export function normalizeHabit(row: Omit<Habit, keyof HabitSettings> & Partial<HabitSettings>): Habit;
export function normalizeSet(raw: unknown): WorkoutSet | null;   // null when invalid
export function normalizeWorkout(raw: unknown): WorkoutBlock[]; // drops bad sets; drops blocks left with no sets or no exercise_id
// normalizeEntry (existing) also fills amount (finite ≥ 0, else null; numeric strings accepted) and workout (normalizeWorkout).
/** Case and outer spaces ignored: "  Bench Press " and "bench press" clash. */
export function exerciseKey(name: string): string;              // name.trim().toLowerCase()
```

`normalizeHabit`: unknown/missing `schedule` → "daily", `tracking` → "check";
`weekdays` → unique integers 0–6, sorted, else `[]`; `target` → finite > 0
(numeric strings accepted) else null; `unit` → trimmed non-empty string else null.

### Migration — `supabase/migrations/0006_schedules_amounts_workouts.sql` (Task 1)

Exactly the shape in spec §7, written in the style of 0002–0005 (header comment,
"Safe to re-run.", `add column if not exists`, `drop constraint if exists` +
`add constraint`, section rules `-- name ----`). Constraint names:
`habits_schedule_valid`, `habits_weekdays_valid`, `habits_tracking_valid`,
`habits_target_valid`, `habits_unit_valid`, `habit_entries_amount_valid`
(`amount is null or amount >= 0`), `habit_entries_workout_array`
(`jsonb_typeof(workout) = 'array'`). Index `exercises_user_name_idx`. Trigger
`exercises_touch_updated_at`. Policies `exercises_select_own`,
`exercises_insert_own`, `exercises_update_own`, `exercises_delete_own`.

#### `src/lib/schedule.ts`

Imports types only from `@/lib/data/types` (never `@/lib/data`, which pulls in
the Supabase client). May import `@/lib/dates`, `@/lib/progress`,
`@/lib/stats`, `@/lib/colors`.

#### List A (Task 2)

```ts
export type EntryLookup = (date: ISODate) => HabitEntry | undefined;
export function weekdayIndex(date: ISODate): number;                 // 0 = Mon … 6 = Sun
export function isDue(habit: Habit, date: ISODate): boolean;         // daily: true; weekdays: listed day; weekly: false
export function isOffDay(habit: Habit, date: ISODate): boolean;      // weekdays habit on an unlisted day
export function isWeekly(habit: Habit): boolean;
export function dayProgressFor(habit: Habit, entry: HabitEntry | undefined, subtasks: Subtask[]): DayProgress;
//   amount: done = amount ?? 0, total = target ?? 1, fraction = min(done/total, 1), complete = done >= total (subtasks ignored)
//   otherwise: dayProgress(entry, subtasks) from lib/progress
export function didAnything(habit: Habit, entry: HabitEntry | undefined, subtasks: Subtask[]): boolean;
//   no entry → false; amount → amount > 0; with subtasks → any LIVE subtask ticked; else entry.completed
export function weekProgress(habit: Habit, weekStartISO: ISODate, lookup: EntryLookup, subtasks: Subtask[]): DayProgress;
//   amount: done = Σ amount over the 7 days, total = target ?? 1
//   subtasks (check/workout): done = distinct LIVE subtasks ticked across the week, total = subtasks.length
//   else: done = days with entry.completed, total = target ?? 1
//   fraction = total > 0 ? min(done/total, 1) : 0; complete = done >= total
export function firstDayTicked(weekStartISO: ISODate, lookup: EntryLookup, subtaskId: string): ISODate | null;
export type CellState = {
  /** Fill, 0–1. Weekly rows fill fully on any day something was done. */
  fraction: number;
  complete: boolean;
  /** Text to print instead of a check: an amount, split initials, or "2/3". */
  label: string | null;
  kind: "check" | "label" | "logged" | "empty";
};
export function cellState(habit: Habit, entry: HabitEntry | undefined, subtasks: Subtask[]): CellState;
//   weekly = habit.schedule === "weekly"; p = dayProgressFor(...); did = didAnything(...)
//   fraction = weekly ? (did ? 1 : 0) : p.fraction; complete = weekly ? did : p.complete
//   label: amount habit with amount > 0 → formatAmount(amount);
//          weekly with subtasks → initials (first char, upper case) of ticked LIVE subtasks in subtask order, joined, if any;
//          otherwise !complete && p.total > 0 && p.done > 0 → `${p.done}/${p.total}`
//   kind = label ? "label" : complete ? "check" : entry ? "logged" : "empty"
export function storedCompleted(
  habit: Habit,
  draft: Pick<EntryDraft, "completed" | "completed_subtasks" | "amount">,
  subtasks: Subtask[],
): boolean;
//   amount: weekly → amount > 0; else amount >= (target ?? 1)
//   weekly with subtasks → any LIVE subtask ticked
//   else derivedCompleted(draft.completed_subtasks, subtasks, draft.completed)
export function formatAmount(n: number): string;          // String(Math.round(n * 100) / 100)
export function weekdaysLabel(days: number[]): string;    // [0,2,4] → "Mon · Wed · Fri"
export function habitSubtitle(habit: Habit, week: DayProgress | null): string | null;
//   weekly && week → `${formatAmount(done)}/${formatAmount(total)} ${amount ? unit ?? "" : "this week"}`.trim()
//   weekdays → weekdaysLabel(weekdays)
//   daily amount with target → `${formatAmount(target)} ${unit ?? ""} a day`.trim()
//   else null
```

#### List B (Task 3)

```ts
export type DaySegment = { habitId: string; color: string; share: number };
export type DayTotal = { fraction: number; done: number; due: number; segments: DaySegment[] };
export function dayTotal(
  habits: Habit[], date: ISODate,
  entryMap: Record<string, Record<ISODate, HabitEntry>>,
  subtasksByHabit: Record<string, Subtask[]>,
): DayTotal;
//   only isDue habits; share = 1/due; segment only when fraction > 0, color = habitColor(habit.color)
export function monthPercent(habit: Habit, monthDaysISO: ISODate[], lookup: EntryLookup, subtasks: Subtask[], todayISO: ISODate): number;
//   integer 0–100. daily: mean dayProgressFor fraction over days ≤ today.
//   weekdays: same over days ≤ today that are isDue.
//   weekly: weeks = distinct weekStart of the month's days with weekStart ≤ today; a week counts when it has
//   ended (addDays(w, 6) < todayISO) or is complete; mean fraction over counted weeks. No counted days/weeks → 0.
export function streaks(habit: Habit, lookup: EntryLookup, entryDates: ISODate[], subtasks: Subtask[], todayISO: ISODate):
  { current: number; best: number; unit: "day" | "week" };
//   daily: completeDays = entryDates where dayProgressFor complete → currentStreak/bestStreak from lib/stats.
//   weekdays: complete AND isDue days only; walk scheduled days; an unfinished scheduled today is skipped, not a break.
//   weekly: weeks from weekStart(min entryDate) to weekStart(today); current skips this week while it is incomplete.
//   No entries → zeros.
```

`DayTotalChart.tsx` re-exports: `export type { DaySegment, DayTotal } from "@/lib/schedule";`
and its title text uses `total.due` instead of the removed `habitCount` prop.

#### List C (Task 5)

```ts
export function targetLabel(settings: HabitSettings, hasSubtasks: boolean): string | null;
//   weekly && tracking !== "amount" && hasSubtasks → null
//   weekly && amount → "Total per week"; weekly → "Times per week"; amount → "Per day"; else null
export function settingsProblem(settings: HabitSettings, hasSubtasks: boolean): string | null;
//   weekdays with none → "Pick at least one day."
//   amount and !(target > 0) → "Set a target above 0."
//   weekly, not amount, no subtasks, target not an integer 1–7 → "Times per week must be 1 to 7."
//   unit longer than 24 → "Keep the unit to 24 characters."
//   else null
export function cleanSettings(settings: HabitSettings, hasSubtasks: boolean): HabitSettings;
//   weekdays kept only for "weekdays" (sorted unique), else []; target kept only when targetLabel(...) !== null;
//   unit kept (trimmed, non-empty) only for amount, else null
```

#### `src/lib/quick.ts` (Task 10), list D

```ts
export type QuickChange =
  | { kind: "toggle" }
  | { kind: "subtask"; id: string }
  | { kind: "amount"; value: number };
export function emptyDraft(habitId: string, date: ISODate): EntryDraft;   // completed false, [] / null everywhere, subtask_photos {}
export function draftFromEntry(entry: HabitEntry): EntryDraft;
export function isEmptyDraft(draft: EntryDraft, subtasks: Subtask[]): boolean;
//   !completed && no LIVE completed_subtasks && !(amount > 0) && workout empty && note blank && no photos && no subtask photos
export function applyQuick(habit: Habit, date: ISODate, entry: HabitEntry | undefined, subtasks: Subtask[], change: QuickChange): EntryDraft | null;
//   start from draftFromEntry(entry) or emptyDraft; toggle flips completed; subtask toggles the id; amount sets
//   value > 0 ? value : null; then completed = storedCompleted(habit, next, subtasks);
//   return isEmptyDraft(next) ? null : next   (null → caller deletes the entry)
```

#### `src/lib/workout.ts`

Imports types only from `@/lib/data/types`, plus `normalizeSet` from
`@/lib/data/normalize` (safe: no Supabase import there).

#### List E1 (Task 15)

```ts
export type Session = { date: ISODate; habitId: string; subtaskId: string | null; sets: WorkoutSet[] };
export type Best = { weight: number | null; bodyweightReps: number | null };
export function exerciseHistory(entries: HabitEntry[], exerciseId: string): Session[];         // oldest first, any habit/split
export function lastSession(entries: HabitEntry[], habitId: string, subtaskId: string | null, before: ISODate):
  { date: ISODate; blocks: WorkoutBlock[] } | null;                                         // latest entry of the habit with date < before holding blocks for that split with ≥1 set
export function previousSession(entries: HabitEntry[], exerciseId: string, before: ISODate): Session | null;
export function bestOf(sets: WorkoutSet[]): Best;          // max weight over weighted sets; max reps over bodyweight sets; null when none of that kind
export function priorBest(entries: HabitEntry[], exerciseId: string, before: ISODate): Best | null;  // null when no earlier date
export function markPRs(sets: WorkoutSet[], prior: Best | null): boolean[];
//   prior null → all false. Weighted set: PR when prior.weight !== null and weight > running max (prior + earlier sets
//   today); tie is not a PR. Bodyweight set: same with reps vs prior.bodyweightReps. Running max updates every set.
export function sessionStats(sets: WorkoutSet[]): { topWeight: number | null; volume: number; topReps: number; totalReps: number };
//   volume = Σ (weight ?? 0) × reps
export function formatKg(n: number): string;              // n.toLocaleString("en-US", { maximumFractionDigits: 1 })
export function formatSets(sets: WorkoutSet[]): string;   // "60×10 · 62.5×8 · BW×12"
export function workoutSummary(entry: HabitEntry, subtasks: Subtask[], allEntries: HabitEntry[]): string[];
//   one line per split present in entry.workout (live subtasks in subtask order, then null group as "Workout"):
//   "Chest · 4 exercises · 1,540 kg · ★ 1 PR" — volume part only when > 0, PR part only when > 0, "1 exercise"/"1 PR" singular
```

#### List E2 (Task 16)

```ts
export type DraftSet = { weight: string; reps: string; confirmed: boolean; hint: WorkoutSet | null };
export type DraftBlock = { key: string; subtaskId: string | null; exerciseId: string; sets: DraftSet[] };
export function draftFromBlocks(blocks: WorkoutBlock[]): DraftBlock[];                 // saved sets → confirmed, hint null
export function draftFromPrevious(blocks: WorkoutBlock[], subtaskId: string | null): DraftBlock[]; // unconfirmed, empty fields, hint = old set
export function newBlock(exerciseId: string, subtaskId: string | null, previous: Session | null): DraftBlock;
//   previous → one unconfirmed hinted row per previous set; else one empty row with hint null
export function confirmSet(set: DraftSet): DraftSet;      // confirmed true; empty field takes the hint's value ("" when hint weight is null)
export function addSet(block: DraftBlock): DraftBlock;    // appends unconfirmed row hinting the last row's value (draftSetValue or its hint)
export function draftSetValue(set: DraftSet): WorkoutSet | null;   // confirmed → normalizeSet of confirmSet(set) values; else null
export function blocksFromDraft(draft: DraftBlock[]): WorkoutBlock[]; // confirmed valid sets only; drop blocks with none
// DraftBlock.key uses crypto.randomUUID().
```

#### List E3 (Task 19)

```ts
export type LiftPoint = { date: ISODate; top: number; volume: number; bodyweight: boolean };
export function liftPoints(entries: HabitEntry[], exerciseId: string, since: ISODate | null): LiftPoint[];
//   sessions merged per date (oldest first), date >= since when given. Weighted (any set with weight):
//   top = max weight, volume = Σ weight×reps, bodyweight false. Else top = max reps, volume = total reps, bodyweight true.
export type PersonalBest = { exerciseId: string; weight: number | null; bodyweightReps: number | null; date: ISODate };
export function personalBests(entries: HabitEntry[], exercises: Exercise[]): PersonalBest[];
//   only exercises with history; date = first date the best weight (or, if no weighted sets, best reps) was reached;
//   sorted by exercise name
```

### Hook — `useHabitData` additions

```ts
// Task 4
addHabit(name: string, color?: string, imagePath?: string | null, settings?: HabitSettings): Promise<Habit | null>;
updateHabitSettings(id: string, settings: HabitSettings): Promise<void>;   // optimistic, reverts + onError
// Task 10
quickSave(habit: Habit, date: ISODate, change: QuickChange): Promise<{ ok: boolean; previous: HabitEntry | undefined }>;
//   applyQuick → saveEntry(draft), or removeEntry when null and an entry exists. Reads the latest entries via a ref.
restoreEntry(habitId: string, date: ISODate, snapshot: HabitEntry | undefined): Promise<void>;
//   snapshot → saveEntry(draftFromEntry(snapshot)); undefined → removeEntry(habitId, date)
// Task 14
exercises: Exercise[];                                   // loaded in reload() with the rest
addExercise(name: string): Promise<Exercise | null>;
renameExercise(id: string, name: string): Promise<boolean>;  // optimistic, reverts + onError, false on failure
```

### UI contracts

#### `src/components/ui/Toast.tsx` (Task 10)

```ts
export type ToastAction = { label: string; onClick: () => void };
notify(message: string, tone?: ToastTone, action?: ToastAction): void;
// A toast with an action stays 5000 ms (others 4500 ms) and renders the action as a
// button after the message; clicking runs onClick and dismisses that toast.
```

### Settings store (Task 11)

`useSettings` gains `view: ViewKey` (default `"today"`) and `setView(view)`,
persisted with the rest.

#### `ViewSwitcher` (Task 11)

```ts
export const VIEWS = ["today", "grid", "journal", "weekly", "consistency", "lifts"] as const;
// LABELS: today "Today", lifts "Lifts"
export function ViewSwitcher(props: { value: ViewKey; onChange: (v: ViewKey) => void; hidden?: readonly ViewKey[] });
```
`CalendarHeader` gains `hiddenViews?: readonly ViewKey[]` and passes it through.
Until Task 20, `HabitTracker` passes `hiddenViews={["lifts"]}`.

#### `EntryTarget` (Task 12)

`export type EntryTarget = { habit: Habit; date: ISODate; focus?: string };`
`HabitTracker.openCell(habitId: string, date: ISODate, focus?: string)`.
`focus` is a subtask id (or `"day"`); Task 17 makes `EntryDialog` scroll to
`#workout-${focus}` on mount.

#### `AmountInput` — `src/components/entries/AmountInput.tsx` (Task 7)

```ts
export function AmountInput(props: {
  value: number; onChange: (value: number) => void;
  unit: string | null; label: string; step?: number /* default 1 */; compact?: boolean;
}): JSX.Element;   // − button, number input (inputMode decimal, min 0, step any, empty when 0), + button, unit text; values clamp ≥ 0, rounded to 2 dp
export function useDebouncedAmount(saved: number, commit: (value: number) => void, delay?: number /* 600 */):
  readonly [value: number, change: (value: number) => void];
//   local value; commit after `delay` ms idle; flush pending on unmount; re-sync from `saved` when nothing is pending
```
`icons.tsx` gains `MinusIcon` (path `M4.5 10h11`). Task 13 may add `ExpandIcon`;
Task 17 may add `StarIcon`, `PencilIcon` (Task 20).

#### `ScheduleEditor` — `src/components/habits/ScheduleEditor.tsx` (Task 5)

```ts
export function ScheduleEditor(props: {
  value: HabitSettings; onChange: (next: HabitSettings) => void; hasSubtasks: boolean; label: string;
}): JSX.Element;
// Segmented: Daily · Weekly · Days (7 day toggles; switching to Days with none prefills [0, 2, 4]).
// Segmented: Tick · Amount · Workout. Target number input labelled by targetLabel(); Unit text input for amount.
// Shows settingsProblem() text under the controls.
```
`HabitManager` gains `onUpdateSettings: (id: string, settings: HabitSettings) => void`
and `onAdd(name, color, imagePath, settings: HabitSettings)`. The expand panel holds a
local draft with a "Save settings" button (enabled when changed and valid), and
commits `cleanSettings(...)`.

#### `HabitCell` props

Phase 1 (Task 6) — replaces `habitId`/`habitName`/`colorKey` with `habit`:
```ts
type Props = {
  habit: Habit; subtasks: Subtask[]; date: ISODate; entry?: HabitEntry; mode: GridMode;
  isToday: boolean; isFuture: boolean; isWeekend: boolean;
  /** A weekday habit on a day it isn't scheduled for. */
  offDay: boolean;
  /** Set only on the Sunday cell of a weekly habit for a week that has started. */
  weekResult: DayProgress | null;
  onOpen: (habitId: string, date: ISODate) => void;
};
```
Phase 2 (Task 13) adds `onActivate: (habit: Habit, date: ISODate, anchor: DOMRect) => void;`
— a tap on a non-future cell calls `onActivate`; a future cell calls `onOpen`.
The root becomes a `div` (role "gridcell") holding a full-cell main `button` and a
corner ⤢ `button` (calls `onOpen`; visible on hover / focus-within in compact,
always in detailed). Touch long-press 500 ms calls `onOpen` and swallows the click.

#### `CalendarGrid` (Task 13)

Adds prop `onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void`.
Owns popover state `{ habitId, date, rect } | null`. `onActivate`: plain check
habit (`tracking === "check"` and no subtasks) → `onQuick(habit, date, { kind: "toggle" })`;
otherwise open `QuickPopover`. Grid scroll closes the popover.

#### `QuickPopover` — `src/components/calendar/QuickPopover.tsx` (Task 13)

```ts
export function QuickPopover(props: {
  habit: Habit; date: ISODate; entry: HabitEntry | undefined; subtasks: Subtask[]; anchor: DOMRect;
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  onOpen: (habitId: string, date: ISODate) => void;
  onClose: () => void;
}): JSX.Element;   // fixed position under (or above) the anchor, clamped to the viewport; Escape / outside pointerdown close
```

#### `TodayView` — `src/components/today/TodayView.tsx` (Task 12)

```ts
export function TodayView(props: {
  habits: Habit[]; dateISO: ISODate;
  entryMap: Record<string, Record<ISODate, HabitEntry>>;
  subtasksByHabit: Record<string, Subtask[]>;
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  onOpen: (habitId: string, date: ISODate, focus?: string) => void;
}): JSX.Element;
```
Sections per spec §3. "Log exercises ›" on a workout habit's split ticked on the
selected day calls `onOpen(habit.id, dateISO, subtaskId)` (or `"day"` with no splits).

#### `WorkoutLog` — `src/components/entries/WorkoutLog.tsx` (Task 17)

```ts
export function WorkoutLog(props: {
  habit: Habit; date: ISODate;
  /** Ticked split ids in subtask order, or [null] for a habit without splits. */
  groups: (string | null)[];
  subtasks: Subtask[];
  draft: DraftBlock[]; onChange: (next: DraftBlock[]) => void;
  /** Group key (subtaskId ?? "day") → the date its list was copied from. */
  copiedFrom: Record<string, ISODate>;
  history: HabitEntry[]; exercises: Exercise[];
  onCreateExercise: (name: string) => Promise<Exercise | null>;
  color: string;
}): JSX.Element;
// Each group renders in an element with id `workout-${subtaskId ?? "day"}`.
```
`EntryDialog` gains props `history: HabitEntry[]`, `exercises: Exercise[]`,
`onCreateExercise: (name: string) => Promise<Exercise | null>`. On save, a workout
habit stores `blocksFromDraft(draft for visible groups)` plus the entry's saved
blocks whose `subtask_id` is not a live subtask (kept, hidden). Blocks of a split
the user unticked are dropped.

#### `LiftsView` / `LiftChart` (Tasks 19–20)

```ts
export function LiftChart(props: { points: LiftPoint[]; color: string }): JSX.Element;  // src/components/lifts/LiftChart.tsx
export function LiftsView(props: {                                                    // src/components/lifts/LiftsView.tsx
  habits: Habit[]; subtasksByHabit: Record<string, Subtask[]>;
  entries: HabitEntry[]; exercises: Exercise[];
  onRename: (id: string, name: string) => Promise<boolean>;
}): JSX.Element;
```

#### `JournalEntry` (Task 8, extended Task 18)

```ts
export type JournalEntry = HabitEntry & {
  habitName: string; habitColor: string; habitImage: string | null;
  habitUnit: string | null;          // Task 8
  workoutLines: string[];            // Task 18 (Task 8 sets [])
};
```
`hasContent(entry)` also returns true for `entry.workout.length > 0` (Task 18).
