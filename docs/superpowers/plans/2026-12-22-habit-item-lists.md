# A list for a habit (books, topics) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An amount habit can name what it counts: pick a book or a topic from a list, or type a new one, also offline.

**Architecture:** The amount stays the score, so streaks, percentages and the chart do not change. A new table `habit_items` holds each habit's list, and an entry's `items` says what its amount was made of. The rules are pure functions in `src/lib/items.ts`. A new name travels through the outbox as `item.create`, like a new exercise does.

**Tech Stack:** Next 15, React 19, TypeScript strict, Tailwind v4, supabase-js 2, Vitest 3 (node environment), IndexedDB.

**Spec:** `docs/superpowers/specs/2026-12-22-habit-item-lists-design.md`

## Global Constraints

- No new dependency.
- The branch starts from `main` **after** `feature/archive-habits` is merged. Every diff here is against commit `097fc7b` of that branch.
- `usesList(habit)` is the only test for "this habit has a list": `tracking === "amount" && has_list`.
- `unnamed = max(0, amount − sum of counts)`. After an item change, `amount = unnamed + sum of counts`, rounded to 2 decimals. An item at 0 leaves the array. An amount of 0 clears `items`.
- A quick tap sends a change of +1 or −1, never a total.
- Never connect to the real Supabase project in Tasks 1–8. Browser checks run in demo mode, with `NEXT_PUBLIC_SUPABASE_URL=` and `NEXT_PUBLIC_SUPABASE_ANON_KEY=` empty. Never create `.env.local`.
- Do not apply the migration, push, open a PR or merge without the user's yes (Task 9). Migration `0008` runs **before** the deploy.
- UI copy, verbatim: `Pick from a list`, `Name what you did, e.g. a book or a topic`, `Choose…`, `Add “<name>”`, `Finished (n)`, `Type a name to add your first one.`, `No name`, `Removed item`, `Used in 5 entries. Mark it finished instead.`, `That name is already in the list.`, `This name is still syncing. Try again in a moment.`, `New list item · <name>`.
- The unit prints as the user typed it: `1 chapters`.
- Match the surrounding code: short "why" comments, Tailwind tokens (`text-muted`, `bg-surface`, `border-line`).
- Commit messages: sentence case, imperative. End each with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## How to read the code blocks

Each code step holds one diff per file, complete and exact. The diffs were written and run in a throwaway copy of `097fc7b` first. Apply them by hand, or take them out of this file with the script from Task 0:

```bash
python3 /tmp/plan-patch.py docs/superpowers/plans/2026-12-22-habit-item-lists.md 1 tests | git apply
python3 /tmp/plan-patch.py docs/superpowers/plans/2026-12-22-habit-item-lists.md 1 code | git apply
```

If a diff does not apply, `main` changed since. Read the diff and make the same change by hand. Do not force it.

## File map

| File | Task | Responsibility |
|---|---|---|
| `supabase/migrations/0008_habit_items.sql` | 1 | The table and two columns |
| `src/lib/data/types.ts`, `normalize.ts` | 1 | `HabitItem`, `EntryItem`, `has_list`, `items` |
| `src/lib/items.ts` (new) | 2 | The amount rule, suggestions, search, names |
| `src/lib/quick.ts` | 2 | One tap on an item |
| `src/lib/data/supabaseStore.ts`, `localStore.ts` | 3 | Read and write the list |
| `src/lib/offline/*` | 3 | `item.create`, aliases, the phone's copy |
| `src/lib/hooks/useHabitData.ts` | 3, 4 | List state and actions |
| `src/components/items/ItemsContext.tsx`, `ItemListEditor.tsx` (new) | 4 | Share the lists, manage them |
| `src/components/habits/*` | 4 | The switch and the List section |
| `src/components/items/ItemRows.tsx`, `QuickItems.tsx`, `ItemPicker.tsx` (new) | 5 | Quick log |
| `TodayView.tsx`, `QuickPopover.tsx`, `QuickSheet.tsx` | 5 | Use it |
| `EntryDialog.tsx` | 6 | The day editor |
| `JournalView.tsx`, `WeeklyView.tsx`, `HabitCell.tsx`, `*Grid.tsx` | 7 | Names on past days |
| `seed.ts`, `README.md` | 8 | Demo list, docs |

---

### Task 0: Workspace

- [ ] **Step 1: Check that the archive feature is in `main`**

```bash
cd /home/kirito/habit-journal
git fetch origin && git merge-base --is-ancestor 097fc7b origin/main && echo merged
```

Expected: `merged`. If not, stop and report: this plan builds on that code.

- [ ] **Step 2: Create the worktree and install**

```bash
git worktree add ../habit-journal.worktrees/item-lists -b feature/item-lists origin/main
cp docs/superpowers/specs/2026-12-22-habit-item-lists-design.md ../habit-journal.worktrees/item-lists/docs/superpowers/specs/
cp docs/superpowers/plans/2026-12-22-habit-item-lists.md ../habit-journal.worktrees/item-lists/docs/superpowers/plans/
cd ../habit-journal.worktrees/item-lists
npm ci
```

- [ ] **Step 3: Save the script that takes a diff out of this plan**

Save as `/tmp/plan-patch.py`:

```python
import re, sys
plan, task, part = sys.argv[1:4]
text = open(plan).read()
section = re.search(rf"^### Task {task}:.*?(?=^### Task |\Z)", text, re.S | re.M).group(0)
print("".join(re.findall(rf"^````diff {part}\n(.*?)^````$", section, re.S | re.M)), end="")
```

- [ ] **Step 4: Check the baseline**

Run: `npm test & npx tsc --noEmit & wait; git diff --stat 097fc7b HEAD -- src supabase README.md`
Expected: 531 tests pass, no type errors, no changed files. If files are listed, `main` moved on: expect to adjust diffs in those files.

- [ ] **Step 5: Commit the documents**

```bash
git add docs/superpowers
git commit -m "Plan a list for amount habits" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

Every later path is relative to this worktree.

---

### Task 1: Store the list and what a day picked

**Files:**
- Create: `supabase/migrations/0008_habit_items.sql`
- Modify: `src/components/entries/EntryDialog.tsx`, `src/components/habits/HabitManager.tsx`, `src/lib/data/localStore.ts`, `src/lib/data/normalize.ts`, `src/lib/data/supabaseStore.ts`, `src/lib/data/types.ts`, `src/lib/offline/fakeRemote.ts`, `src/lib/offline/ops.ts`, `src/lib/quick.ts`, `src/lib/schedule.ts`, `src/lib/seed.ts`
- Test: `src/lib/data/localStore.test.ts`, `src/lib/data/normalize.test.ts`, `src/lib/data/supabaseStore.test.ts`, `src/lib/offline/describe.test.ts`, `src/lib/offline/idb.test.ts`, `src/lib/offline/offlineStore.test.ts`, `src/lib/offline/ops.test.ts`, `src/lib/offline/sync.test.ts`, `src/lib/quick.test.ts`, `src/lib/schedule.settings.test.ts`, `src/lib/testFixtures.ts`, `src/lib/workout-draft.test.ts`, `src/lib/workout.lifts.test.ts`, `src/lib/workout.test.ts`

**Interfaces:**
- Produces: `Habit.has_list: boolean` (also in `HabitSettings`); `HabitItem { id, habit_id, user_id, name, finished_on, created_at, updated_at }`; `EntryItem { item_id: string; count: number }`; `items: EntryItem[]` on `HabitEntry` and `EntryDraft`; `normalizeItems(value: unknown): EntryItem[]`

- [ ] **Step 1: Write the failing tests**

Most of these edits only add the new required fields to existing literals. The new behaviour is in `normalize.test.ts`, `ops.test.ts` and `schedule.settings.test.ts`.

`src/lib/data/localStore.test.ts`

````diff tests
diff --git a/src/lib/data/localStore.test.ts b/src/lib/data/localStore.test.ts
index 85c8232..5e92edb 100644
--- a/src/lib/data/localStore.test.ts
+++ b/src/lib/data/localStore.test.ts
@@ -103,6 +103,7 @@ describe("localStore for the sync engine", () => {
     subtask_photos: {},
     amount: null,
     workout: [],
+    items: [],
   };
 
   it("reads one entry, or null", async () => {
@@ -136,7 +137,7 @@ describe("localStore for the sync engine", () => {
 });
 
 describe("localStore sync calls made for another user", () => {
-  const DRAFT = { habit_id: "habit-gym", date: "2026-12-18", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {}, amount: null, workout: [] };
+  const DRAFT = { habit_id: "habit-gym", date: "2026-12-18", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {}, amount: null, workout: [], items: [] };
 
   // user-1 is signed in. The calls come from user-2's outbox.
   it.each([
````

`src/lib/data/normalize.test.ts`

````diff tests
diff --git a/src/lib/data/normalize.test.ts b/src/lib/data/normalize.test.ts
index 2f56dbf..d4381ed 100644
--- a/src/lib/data/normalize.test.ts
+++ b/src/lib/data/normalize.test.ts
@@ -3,6 +3,7 @@ import {
   exerciseKey,
   normalizeEntry,
   normalizeHabit,
+  normalizeItems,
   normalizeSet,
   normalizeWorkout,
 } from "./normalize";
@@ -49,6 +50,7 @@ describe("normalizeHabit", () => {
       tracking: "check",
       target: null,
       unit: null,
+      has_list: false,
       archived_on: null,
     });
   });
@@ -62,6 +64,7 @@ describe("normalizeHabit", () => {
       tracking: "amount" as const,
       target: 15,
       unit: "questions",
+      has_list: false,
       archived_on: null,
     };
     expect(normalizeHabit(dsa)).toEqual(dsa);
@@ -185,3 +188,29 @@ describe("exerciseKey", () => {
     expect(exerciseKey("  Bench Press ")).toBe("bench press");
   });
 });
+
+describe("lists", () => {
+  it("reads a habit's list setting, and nothing but true turns it on", () => {
+    expect(normalizeHabit({ ...oldHabit, has_list: true }).has_list).toBe(true);
+    expect(normalizeHabit(oldHabit).has_list).toBe(false);
+  });
+
+  it("drops bad items and adds up an item named twice", () => {
+    expect(
+      normalizeItems([
+        { item_id: "a", count: 1.1 },
+        { item_id: "b", count: "2" },
+        { item_id: "a", count: 2.2 },
+        { item_id: "c", count: 0 },
+        { item_id: "", count: 1 },
+        { count: 1 },
+        null,
+      ]),
+    ).toEqual([
+      { item_id: "a", count: 3.3 },
+      { item_id: "b", count: 2 },
+    ]);
+    expect(normalizeItems(undefined)).toEqual([]);
+    expect(normalizeItems({ item_id: "a", count: 1 })).toEqual([]);
+  });
+});
````

`src/lib/data/supabaseStore.test.ts`

````diff tests
diff --git a/src/lib/data/supabaseStore.test.ts b/src/lib/data/supabaseStore.test.ts
index 8ba8c1f..44e6328 100644
--- a/src/lib/data/supabaseStore.test.ts
+++ b/src/lib/data/supabaseStore.test.ts
@@ -54,10 +54,11 @@ const ENTRY = {
   subtask_photos: {},
   amount: null,
   workout: [],
+  items: [],
   created_at: "2026-12-18T08:00:00+00:00",
   updated_at: "2026-12-18T10:00:05.123456+00:00",
 };
-const DRAFT = { habit_id: "habit-gym", date: "2026-12-18", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {}, amount: null, workout: [] };
+const DRAFT = { habit_id: "habit-gym", date: "2026-12-18", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {}, amount: null, workout: [], items: [] };
 
 beforeEach(async () => {
   answer = (call) => (call.url.pathname === "/auth/v1/user" ? userReply() : json([]));
````

`src/lib/offline/describe.test.ts`

````diff tests
diff --git a/src/lib/offline/describe.test.ts b/src/lib/offline/describe.test.ts
index 9341999..9c6aa3a 100644
--- a/src/lib/offline/describe.test.ts
+++ b/src/lib/offline/describe.test.ts
@@ -17,6 +17,7 @@ function put(change: Partial<EntryDraft>): StoredOp & EntryPutOp {
     subtask_photos: {},
     amount: null,
     workout: [],
+    items: [],
     ...change,
   };
   return { ...base, type: "entry.put", key: entryKey("habit-gym", "2026-12-18"), draft, editedAt: "x", baseStamp: null };
````

`src/lib/offline/idb.test.ts`

````diff tests
diff --git a/src/lib/offline/idb.test.ts b/src/lib/offline/idb.test.ts
index d4c5e56..0813a2c 100644
--- a/src/lib/offline/idb.test.ts
+++ b/src/lib/offline/idb.test.ts
@@ -23,7 +23,7 @@ function tick(userId: string, key: string): Op {
   return {
     type: "entry.put",
     key,
-    draft: { habit_id: key, date: "2026-12-18", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {}, amount: null, workout: [] },
+    draft: { habit_id: key, date: "2026-12-18", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {}, amount: null, workout: [], items: [] },
     editedAt: "2026-12-18T09:00:00.000Z",
     baseStamp: null,
     userId,
````

`src/lib/offline/offlineStore.test.ts`

````diff tests
diff --git a/src/lib/offline/offlineStore.test.ts b/src/lib/offline/offlineStore.test.ts
index 3996b13..3fbb1b5 100644
--- a/src/lib/offline/offlineStore.test.ts
+++ b/src/lib/offline/offlineStore.test.ts
@@ -40,6 +40,7 @@ function draft(habitId: string, change: Partial<EntryDraft> = {}): EntryDraft {
     subtask_photos: {},
     amount: null,
     workout: [],
+    items: [],
     ...change,
   };
 }
````

`src/lib/offline/ops.test.ts`

````diff tests
diff --git a/src/lib/offline/ops.test.ts b/src/lib/offline/ops.test.ts
index c72cc67..efcf118 100644
--- a/src/lib/offline/ops.test.ts
+++ b/src/lib/offline/ops.test.ts
@@ -36,6 +36,7 @@ function draft(change: Partial<EntryDraft> = {}): EntryDraft {
     subtask_photos: {},
     amount: null,
     workout: [],
+    items: [],
     ...change,
   };
 }
@@ -277,3 +278,11 @@ describe("orphanedPhotos", () => {
     expect(orphanedPhotos(edit, row("S2", { photo_paths: ["B"] }), row("S1", { subtask_photos: { s1: "C" } }))).toEqual(["A"]);
   });
 });
+
+describe("sameContent with items", () => {
+  it("sees another book with the same amount as a change", () => {
+    const server = row("2026-12-18T10:00:00.000Z", { amount: 1, items: [{ item_id: "a", count: 1 }] });
+    expect(sameContent(server, draft({ amount: 1, items: [{ item_id: "a", count: 1 }] }))).toBe(true);
+    expect(sameContent(server, draft({ amount: 1, items: [{ item_id: "b", count: 1 }] }))).toBe(false);
+  });
+});
````

`src/lib/offline/sync.test.ts`

````diff tests
diff --git a/src/lib/offline/sync.test.ts b/src/lib/offline/sync.test.ts
index 9625ca3..a486015 100644
--- a/src/lib/offline/sync.test.ts
+++ b/src/lib/offline/sync.test.ts
@@ -26,6 +26,7 @@ function draft(change: Partial<EntryDraft> = {}): EntryDraft {
     subtask_photos: {},
     amount: null,
     workout: [],
+    items: [],
     ...change,
   };
 }
````

`src/lib/quick.test.ts`

````diff tests
diff --git a/src/lib/quick.test.ts b/src/lib/quick.test.ts
index aad718e..0275c44 100644
--- a/src/lib/quick.test.ts
+++ b/src/lib/quick.test.ts
@@ -40,6 +40,7 @@ function entry(overrides: Partial<HabitEntry> = {}): HabitEntry {
     subtask_photos: {},
     amount: null,
     workout: [],
+    items: [],
     created_at: STAMP,
     updated_at: STAMP,
     ...overrides,
@@ -94,6 +95,7 @@ describe("emptyDraft", () => {
       subtask_photos: {},
       amount: null,
       workout: [],
+      items: [],
     });
   });
 });
@@ -116,6 +118,7 @@ describe("draftFromEntry", () => {
       subtask_photos: {},
       amount: null,
       workout: [],
+      items: [],
     });
     expect(draft).not.toHaveProperty("id");
     expect(draft).not.toHaveProperty("user_id");
@@ -285,6 +288,7 @@ describe("applyQuick", () => {
       completed: false,
       note: "Felt good",
       workout: [],
+      items: [],
     });
     // Ticking it again never touches the blocks.
     const again = entry({ habit_id: "h-solo", date: "2026-12-14", completed: false, workout: [pushups] });
````

`src/lib/schedule.settings.test.ts`

````diff tests
diff --git a/src/lib/schedule.settings.test.ts b/src/lib/schedule.settings.test.ts
index 78412c5..250c9a9 100644
--- a/src/lib/schedule.settings.test.ts
+++ b/src/lib/schedule.settings.test.ts
@@ -2,12 +2,12 @@ import { describe, expect, it } from "vitest";
 import type { HabitSettings } from "./data/types";
 import { cleanSettings, settingsProblem, targetLabel } from "./schedule";
 
-const DAILY_TICK: HabitSettings = { schedule: "daily", weekdays: [], tracking: "check", target: null, unit: null };
-const READ: HabitSettings = { schedule: "daily", weekdays: [], tracking: "amount", target: 20, unit: "pages" };
-const SWIM: HabitSettings = { schedule: "weekdays", weekdays: [0, 2, 4], tracking: "check", target: null, unit: null };
-const DSA: HabitSettings = { schedule: "weekly", weekdays: [], tracking: "amount", target: 15, unit: "questions" };
-const GYM: HabitSettings = { schedule: "weekly", weekdays: [], tracking: "workout", target: null, unit: null };
-const STRETCH: HabitSettings = { schedule: "weekly", weekdays: [], tracking: "check", target: 3, unit: null };
+const DAILY_TICK: HabitSettings = { schedule: "daily", weekdays: [], tracking: "check", target: null, unit: null, has_list: false };
+const READ: HabitSettings = { schedule: "daily", weekdays: [], tracking: "amount", target: 20, unit: "pages", has_list: false };
+const SWIM: HabitSettings = { schedule: "weekdays", weekdays: [0, 2, 4], tracking: "check", target: null, unit: null, has_list: false };
+const DSA: HabitSettings = { schedule: "weekly", weekdays: [], tracking: "amount", target: 15, unit: "questions", has_list: false };
+const GYM: HabitSettings = { schedule: "weekly", weekdays: [], tracking: "workout", target: null, unit: null, has_list: false };
+const STRETCH: HabitSettings = { schedule: "weekly", weekdays: [], tracking: "check", target: 3, unit: null, has_list: false };
 
 describe("targetLabel", () => {
   it("labels the target by what it counts", () => {
@@ -79,7 +79,12 @@ describe("cleanSettings", () => {
     expect(cleanSettings({ ...STRETCH, unit: "sessions" }, false).unit).toBeNull();
   });
 
-  it("returns the five settings and nothing else", () => {
+  it("keeps the list only for an amount", () => {
+    expect(cleanSettings({ ...READ, has_list: true }, false).has_list).toBe(true);
+    expect(cleanSettings({ ...DAILY_TICK, has_list: true }, false).has_list).toBe(false);
+  });
+
+  it("returns the settings and nothing else", () => {
     expect(cleanSettings(DSA, false)).toEqual(DSA);
   });
 });
````

`src/lib/testFixtures.ts`

````diff tests
diff --git a/src/lib/testFixtures.ts b/src/lib/testFixtures.ts
index 389ec99..27d3683 100644
--- a/src/lib/testFixtures.ts
+++ b/src/lib/testFixtures.ts
@@ -51,6 +51,7 @@ export function makeEntry(habitId: string, date: ISODate, overrides: Partial<Hab
     subtask_photos: {},
     amount: null,
     workout: [],
+    items: [],
     created_at: STAMP,
     updated_at: STAMP,
     ...overrides,
````

`src/lib/workout-draft.test.ts`

````diff tests
diff --git a/src/lib/workout-draft.test.ts b/src/lib/workout-draft.test.ts
index 85e43d7..539072b 100644
--- a/src/lib/workout-draft.test.ts
+++ b/src/lib/workout-draft.test.ts
@@ -51,6 +51,7 @@ function entry(date: string, workout: WorkoutBlock[], habitId = "gym"): HabitEnt
     subtask_photos: {},
     amount: null,
     workout,
+    items: [],
     created_at: "",
     updated_at: "",
   };
````

`src/lib/workout.lifts.test.ts`

````diff tests
diff --git a/src/lib/workout.lifts.test.ts b/src/lib/workout.lifts.test.ts
index af8f0c1..31c547a 100644
--- a/src/lib/workout.lifts.test.ts
+++ b/src/lib/workout.lifts.test.ts
@@ -26,6 +26,7 @@ const gym: Habit = {
   tracking: "workout",
   target: null,
   unit: null,
+  has_list: false,
   created_at: STAMP,
   updated_at: STAMP,
 };
@@ -89,6 +90,7 @@ function entry(habitId: string, date: string, workout: WorkoutBlock[]): HabitEnt
     subtask_photos: {},
     amount: null,
     workout,
+    items: [],
     created_at: STAMP,
     updated_at: STAMP,
   };
````

`src/lib/workout.test.ts`

````diff tests
diff --git a/src/lib/workout.test.ts b/src/lib/workout.test.ts
index 8c42891..72b2d28 100644
--- a/src/lib/workout.test.ts
+++ b/src/lib/workout.test.ts
@@ -42,6 +42,7 @@ function entry(habitId: string, date: string, workout: WorkoutBlock[]): HabitEnt
     subtask_photos: {},
     amount: null,
     workout,
+    items: [],
     created_at: "",
     updated_at: "",
   };
````

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib`
Expected: 9 failed, for example `normalizeItems is not a function`. The rest pass.

- [ ] **Step 3: Write the code**

`sameContent` must compare `items`. Without that, a different book with the same count looks already synced. The day editor passes the stored items through until Task 6, so a save there cannot erase them.

`src/components/entries/EntryDialog.tsx`

````diff code
diff --git a/src/components/entries/EntryDialog.tsx b/src/components/entries/EntryDialog.tsx
index 428647f..7287ca7 100644
--- a/src/components/entries/EntryDialog.tsx
+++ b/src/components/entries/EntryDialog.tsx
@@ -250,6 +250,7 @@ export function EntryDialog({
       subtask_photos: keptSubtaskPhotos,
       amount: savedAmount,
       workout: savedWorkout,
+      items: entry?.items ?? [],
     });
     setSaving(false);
     if (!ok) return;
````

`src/components/habits/HabitManager.tsx`

````diff code
diff --git a/src/components/habits/HabitManager.tsx b/src/components/habits/HabitManager.tsx
index 2b7c2af..b9373b1 100644
--- a/src/components/habits/HabitManager.tsx
+++ b/src/components/habits/HabitManager.tsx
@@ -612,6 +612,7 @@ function settingsOf(habit: Habit): HabitSettings {
     tracking: habit.tracking,
     target: habit.target,
     unit: habit.unit,
+    has_list: habit.has_list,
   };
 }
 
````

`src/lib/data/localStore.ts`

````diff code
diff --git a/src/lib/data/localStore.ts b/src/lib/data/localStore.ts
index 5a0b4fe..676eff5 100644
--- a/src/lib/data/localStore.ts
+++ b/src/lib/data/localStore.ts
@@ -206,8 +206,8 @@ export const localStore: RemoteStore = {
     const db = read();
     const habit = db.habits.find((h) => h.id === id && h.user_id === userId);
     if (!habit) throw new StoreError("That habit no longer exists.");
-    const { schedule, weekdays, tracking, target, unit } = settings;
-    Object.assign(habit, { schedule, weekdays, tracking, target, unit, updated_at: now() });
+    const { schedule, weekdays, tracking, target, unit, has_list } = settings;
+    Object.assign(habit, { schedule, weekdays, tracking, target, unit, has_list, updated_at: now() });
     write(db);
   },
 
````

`src/lib/data/normalize.ts`

````diff code
diff --git a/src/lib/data/normalize.ts b/src/lib/data/normalize.ts
index 85d0f22..090048d 100644
--- a/src/lib/data/normalize.ts
+++ b/src/lib/data/normalize.ts
@@ -1,5 +1,6 @@
 import {
   DEFAULT_SETTINGS,
+  type EntryItem,
   type Habit,
   type HabitEntry,
   type HabitSettings,
@@ -27,7 +28,7 @@ function toNumber(value: unknown): number | null {
 }
 
 /**
- * Habits written before schedules existed carry none of the five settings —
+ * Habits written before schedules existed carry none of these settings —
  * old localStorage rows, or a database read before migration 0006 ran. They
  * come out as daily tick habits, which is exactly how they behaved.
  */
@@ -55,6 +56,7 @@ export function normalizeHabit(
     tracking,
     target: target !== null && target > 0 ? target : null,
     unit,
+    has_list: row.has_list === true,
     // Missing before migration 0007, and in rows saved before archives existed.
     archived_on:
       typeof row.archived_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.archived_on)
@@ -98,10 +100,25 @@ export function normalizeWorkout(raw: unknown): WorkoutBlock[] {
   return blocks;
 }
 
+/** Items with bad counts dropped. An item named twice becomes one, with the counts added. */
+export function normalizeItems(raw: unknown): EntryItem[] {
+  if (!Array.isArray(raw)) return [];
+  const counts = new Map<string, number>();
+  for (const item of raw) {
+    if (!item || typeof item !== "object") continue;
+    const { item_id, count } = item as Record<string, unknown>;
+    const n = toNumber(count);
+    if (typeof item_id !== "string" || !item_id || n === null || n <= 0) continue;
+    counts.set(item_id, Math.round(((counts.get(item_id) ?? 0) + n) * 100) / 100);
+  }
+  return [...counts].map(([item_id, count]) => ({ item_id, count }));
+}
+
 /** An entry row as either store might hand it over, old shapes included. */
-type StoredEntry = Omit<HabitEntry, "amount" | "workout"> & {
+type StoredEntry = Omit<HabitEntry, "amount" | "workout" | "items"> & {
   amount?: unknown;
   workout?: unknown;
+  items?: unknown;
   /** Rows from before the photo gallery. */
   photo_path?: string | null;
 };
@@ -129,6 +146,7 @@ export function normalizeEntry(row: StoredEntry): HabitEntry {
     subtask_photos: subtaskPhotos,
     amount: amount !== null && amount >= 0 ? amount : null,
     workout: normalizeWorkout(row.workout),
+    items: normalizeItems(row.items),
   };
   delete next.photo_path;
   return next;
@@ -139,7 +157,7 @@ export function entryPhotoPaths(entry: HabitEntry): string[] {
   return [...entry.photo_paths, ...Object.values(entry.subtask_photos ?? {})];
 }
 
-/** Case and outer spaces ignored: "  Bench Press " and "bench press" clash. */
+/** Case and outer spaces ignored: "  Bench Press " and "bench press" clash. List items use it too. */
 export function exerciseKey(name: string): string {
   return name.trim().toLowerCase();
 }
````

`src/lib/data/supabaseStore.ts`

````diff code
diff --git a/src/lib/data/supabaseStore.ts b/src/lib/data/supabaseStore.ts
index 37bc4b1..6aa8b76 100644
--- a/src/lib/data/supabaseStore.ts
+++ b/src/lib/data/supabaseStore.ts
@@ -183,10 +183,10 @@ export const supabaseStore: RemoteStore = {
   },
 
   async updateHabitSettings(id, settings) {
-    const { schedule, weekdays, tracking, target, unit } = settings;
+    const { schedule, weekdays, tracking, target, unit, has_list } = settings;
     const { error, status } = await supabaseClient()
       .from("habits")
-      .update({ schedule, weekdays, tracking, target, unit })
+      .update({ schedule, weekdays, tracking, target, unit, has_list })
       .eq("id", id);
     if (error) fail("Could not save the habit settings", error, status);
   },
````

`src/lib/data/types.ts`

````diff code
diff --git a/src/lib/data/types.ts b/src/lib/data/types.ts
index 1bf04ad..7514c43 100644
--- a/src/lib/data/types.ts
+++ b/src/lib/data/types.ts
@@ -21,13 +21,15 @@ export type Habit = {
   target: number | null;
   /** Label for amounts, e.g. "questions". */
   unit: string | null;
+  /** An amount habit whose days name what was counted: books, topics. */
+  has_list: boolean;
   /** The first day the habit is no longer active; null while it is not archived. */
   archived_on: ISODate | null;
   created_at: string;
   updated_at: string;
 };
 
-export type HabitSettings = Pick<Habit, "schedule" | "weekdays" | "tracking" | "target" | "unit">;
+export type HabitSettings = Pick<Habit, "schedule" | "weekdays" | "tracking" | "target" | "unit" | "has_list">;
 
 /** How every habit behaved before schedules existed: due daily, one tick. */
 export const DEFAULT_SETTINGS: HabitSettings = {
@@ -36,6 +38,7 @@ export const DEFAULT_SETTINGS: HabitSettings = {
   tracking: "check",
   target: null,
   unit: null,
+  has_list: false,
 };
 
 export type Subtask = {
@@ -51,6 +54,21 @@ export type Subtask = {
 
 export type Exercise = { id: string; user_id: string; name: string; created_at: string; updated_at: string };
 
+/** One book or topic in a habit's list. */
+export type HabitItem = {
+  id: string;
+  habit_id: string;
+  user_id: string;
+  name: string;
+  /** The day it was finished; null while it is open. */
+  finished_on: ISODate | null;
+  created_at: string;
+  updated_at: string;
+};
+
+/** What one day logged against one item, e.g. 2 chapters of a book. */
+export type EntryItem = { item_id: string; count: number };
+
 /** kg; null = bodyweight. */
 export type WorkoutSet = { weight: number | null; reps: number };
 export type WorkoutBlock = {
@@ -79,6 +97,8 @@ export type HabitEntry = {
   amount: number | null;
   /** Exercise blocks for a workout habit; [] for every other habit. */
   workout: WorkoutBlock[];
+  /** What the amount was made of, for a habit with a list; [] for every other habit. */
+  items: EntryItem[];
   created_at: string;
   updated_at: string;
 };
@@ -93,6 +113,7 @@ export type EntryDraft = {
   subtask_photos: SubtaskPhotos;
   amount: number | null;
   workout: WorkoutBlock[];
+  items: EntryItem[];
 };
 
 export type SessionUser = { id: string; email: string | null };
@@ -124,7 +145,7 @@ export interface HabitStore {
     imagePath?: string | null,
     settings?: HabitSettings,
   ): Promise<Habit>;
-  /** Schedule, tracking, target and unit, saved together. History is re-scored, not rewritten. */
+  /** Schedule, tracking, target, unit and list, saved together. History is re-scored, not rewritten. */
   updateHabitSettings(id: string, settings: HabitSettings): Promise<void>;
   renameHabit(id: string, name: string): Promise<void>;
   recolorHabit(id: string, color: string): Promise<void>;
````

`src/lib/offline/fakeRemote.ts`

````diff code
diff --git a/src/lib/offline/fakeRemote.ts b/src/lib/offline/fakeRemote.ts
index 0590b06..06863b2 100644
--- a/src/lib/offline/fakeRemote.ts
+++ b/src/lib/offline/fakeRemote.ts
@@ -95,6 +95,7 @@ export function createFakeRemote(start = "2026-12-18T11:00:00.000Z") {
         tracking: "check",
         target: null,
         unit: null,
+        has_list: false,
         created_at: at,
         updated_at: at,
       };
````

`src/lib/offline/ops.ts`

````diff code
diff --git a/src/lib/offline/ops.ts b/src/lib/offline/ops.ts
index f675b1c..de6f462 100644
--- a/src/lib/offline/ops.ts
+++ b/src/lib/offline/ops.ts
@@ -166,7 +166,7 @@ export function rewriteExerciseId(queue: StoredOp[], from: string, to: string):
   return changed;
 }
 
-const CONTENT = ["completed", "completed_subtasks", "note", "photo_paths", "subtask_photos", "amount", "workout"] as const;
+const CONTENT = ["completed", "completed_subtasks", "note", "photo_paths", "subtask_photos", "amount", "workout", "items"] as const;
 
 /** JSON with object keys sorted, so two equal objects always print the same. */
 function stable(value: unknown): string {
````

`src/lib/quick.ts`

````diff code
diff --git a/src/lib/quick.ts b/src/lib/quick.ts
index f77e348..6f5446f 100644
--- a/src/lib/quick.ts
+++ b/src/lib/quick.ts
@@ -19,6 +19,7 @@ export function emptyDraft(habitId: string, date: ISODate): EntryDraft {
     subtask_photos: {},
     amount: null,
     workout: [],
+    items: [],
   };
 }
 
@@ -34,6 +35,7 @@ export function draftFromEntry(entry: HabitEntry): EntryDraft {
     subtask_photos: { ...entry.subtask_photos },
     amount: entry.amount,
     workout: entry.workout,
+    items: entry.items,
   };
 }
 
````

`src/lib/schedule.ts`

````diff code
diff --git a/src/lib/schedule.ts b/src/lib/schedule.ts
index d75976c..461bb23 100644
--- a/src/lib/schedule.ts
+++ b/src/lib/schedule.ts
@@ -432,5 +432,6 @@ export function cleanSettings(settings: HabitSettings, hasSubtasks: boolean): Ha
     tracking: settings.tracking,
     target: targetLabel(settings, hasSubtasks) !== null ? settings.target : null,
     unit: settings.tracking === "amount" && unit ? unit : null,
+    has_list: settings.tracking === "amount" && settings.has_list,
   };
 }
````

`src/lib/seed.ts`

````diff code
diff --git a/src/lib/seed.ts b/src/lib/seed.ts
index 0b1e714..a59190a 100644
--- a/src/lib/seed.ts
+++ b/src/lib/seed.ts
@@ -14,11 +14,11 @@ const HABITS = ["Gym", "Read", "DSA", "Swim", "Drink water", "Meditation", "Slee
 // One habit per schedule and tracking type. Anything not listed is a daily tick.
 const SETTINGS: Record<string, HabitSettings> = {
   // Four splits, each once a week, on whichever day suits.
-  Gym: { schedule: "weekly", weekdays: [], tracking: "workout", target: null, unit: null },
-  Read: { schedule: "daily", weekdays: [], tracking: "amount", target: 20, unit: "pages" },
+  Gym: { schedule: "weekly", weekdays: [], tracking: "workout", target: null, unit: null, has_list: false },
+  Read: { schedule: "daily", weekdays: [], tracking: "amount", target: 20, unit: "pages", has_list: false },
   // A weekly total, done on whichever days suit.
-  DSA: { schedule: "weekly", weekdays: [], tracking: "amount", target: 15, unit: "questions" },
-  Swim: { schedule: "weekdays", weekdays: [0, 2, 4], tracking: "check", target: null, unit: null },
+  DSA: { schedule: "weekly", weekdays: [], tracking: "amount", target: 15, unit: "questions", has_list: false },
+  Swim: { schedule: "weekdays", weekdays: [0, 2, 4], tracking: "check", target: null, unit: null, has_list: false },
 };
 
 const SUBTASKS: Record<string, string[]> = {
@@ -220,6 +220,7 @@ export async function seedDemoData(days = 38) {
         subtask_photos: {},
         amount,
         workout: [],
+        items: [],
       });
     }
   }
````

`supabase/migrations/0008_habit_items.sql`

````diff code
diff --git a/supabase/migrations/0008_habit_items.sql b/supabase/migrations/0008_habit_items.sql
new file mode 100644
index 0000000..bca49e3
--- /dev/null
+++ b/supabase/migrations/0008_habit_items.sql
@@ -0,0 +1,57 @@
+-- Habit Journal — a list for an amount habit: books, topics.
+-- Run this in the Supabase SQL editor BEFORE deploying the code that uses it.
+-- The new code reads habit_items at start and sends `items` with every entry, so
+-- without this nothing loads or syncs. The deploy already running ignores all of
+-- it. Safe to re-run.
+
+-- has_list: an amount habit that names what it counts.
+alter table public.habits add column if not exists has_list boolean not null default false;
+
+-- the list -------------------------------------------------------------------------
+-- finished_on: the day the user finished the book or topic; null while it is open.
+create table if not exists public.habit_items (
+  id uuid primary key default gen_random_uuid(),
+  habit_id uuid not null references public.habits (id) on delete cascade,
+  user_id uuid not null references auth.users (id) on delete cascade,
+  name text not null check (char_length(trim(name)) between 1 and 120),
+  finished_on date,
+  created_at timestamptz not null default now(),
+  updated_at timestamptz not null default now()
+);
+
+-- Case and outer spaces don't make a new name, as for exercises.
+create unique index if not exists habit_items_name_idx
+  on public.habit_items (user_id, habit_id, lower(trim(name)));
+
+drop trigger if exists habit_items_touch_updated_at on public.habit_items;
+create trigger habit_items_touch_updated_at
+  before update on public.habit_items
+  for each row execute function public.touch_updated_at();
+
+alter table public.habit_items enable row level security;
+
+drop policy if exists "habit_items_select_own" on public.habit_items;
+create policy "habit_items_select_own" on public.habit_items
+  for select using (auth.uid() = user_id);
+
+drop policy if exists "habit_items_insert_own" on public.habit_items;
+create policy "habit_items_insert_own" on public.habit_items
+  for insert with check (auth.uid() = user_id);
+
+drop policy if exists "habit_items_update_own" on public.habit_items;
+create policy "habit_items_update_own" on public.habit_items
+  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
+
+drop policy if exists "habit_items_delete_own" on public.habit_items;
+create policy "habit_items_delete_own" on public.habit_items
+  for delete using (auth.uid() = user_id);
+
+-- what a day's amount was made of ----------------------------------------------------
+-- [{ item_id, count }]. JSON on the entry, like `workout`, so one upsert saves the
+-- whole day or nothing. `amount` stays the score.
+alter table public.habit_entries
+  add column if not exists items jsonb not null default '[]'::jsonb;
+
+alter table public.habit_entries drop constraint if exists habit_entries_items_array;
+alter table public.habit_entries add constraint habit_entries_items_array
+  check (jsonb_typeof(items) = 'array');
````

- [ ] **Step 4: Run every check**

Run: `npm test & npx tsc --noEmit & npm run lint & wait`
Expected: 535 tests pass, no type errors, no lint warnings.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "Store a list per habit and what each day picked" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 2: The rules

**Files:**
- Create: `src/lib/items.test.ts`, `src/lib/items.ts`
- Modify: `src/lib/quick.ts`
- Test: `src/lib/quick.test.ts`, `src/lib/schedule.totals.test.ts`

**Interfaces:**
- Consumes: `HabitItem`, `EntryItem`, `items`, `has_list` (Task 1)
- Produces, in `src/lib/items.ts`: `REMOVED_ITEM`, `UNNAMED`, `MAX_ITEM_NAME`; `DayItems { amount: number | null; items: EntryItem[] }`; `usesList(habit)`; `unnamedAmount(day)`; `changeItem(day, id, delta): DayItems`; `changeUnnamed(day, delta): DayItems`; `ItemUsage { total, entries, last }`; `itemUsage(entries): Map<string, ItemUsage>`; `sortItems(items, usage)`; `suggestItems(items, logged, usage, limit = 3)`; `searchItems(items, usage, query): { open, finished, add }`; `parseNames(text, items): { names, skipped }`; `itemName(items, id)`; `countText(count, unit)`; `itemLines(habit, entry, items): string[]`
- Produces, in `src/lib/quick.ts`: `QuickChange` gains `{ kind: "item"; id: string | null; delta: 1 | -1 }` (`null` is the part with no name); `describeQuick` takes the habit's `items` last

- [ ] **Step 1: Write the failing tests**

`src/lib/items.test.ts`

````diff tests
diff --git a/src/lib/items.test.ts b/src/lib/items.test.ts
new file mode 100644
index 0000000..c451925
--- /dev/null
+++ b/src/lib/items.test.ts
@@ -0,0 +1,131 @@
+import { describe, expect, it } from "vitest";
+import type { HabitItem } from "@/lib/data/types";
+import {
+  changeItem,
+  changeUnnamed,
+  itemLines,
+  itemUsage,
+  parseNames,
+  searchItems,
+  suggestItems,
+  unnamedAmount,
+  usesList,
+} from "./items";
+import { makeEntry, makeHabit } from "./testFixtures";
+
+const reading = makeHabit({ id: "reading", name: "Book reading", tracking: "amount", target: 1, unit: "chapters", has_list: true });
+
+function item(id: string, name: string, change: Partial<HabitItem> = {}): HabitItem {
+  return { id, habit_id: "reading", user_id: "user", name, finished_on: null, created_at: `2026-12-01T00:00:0${id.length}.000Z`, updated_at: "x", ...change };
+}
+
+const atomic = item("a", "Atomic Habits", { created_at: "2026-12-01T00:00:01.000Z" });
+const deep = item("b", "Deep Work", { created_at: "2026-12-01T00:00:02.000Z" });
+const ddia = item("c", "Designing Data-Intensive Applications", { created_at: "2026-12-01T00:00:03.000Z" });
+const done = item("d", "Sapiens", { created_at: "2026-12-01T00:00:00.000Z", finished_on: "2026-12-10" });
+const list = [atomic, deep, ddia, done];
+
+describe("usesList", () => {
+  it("applies only while the habit tracks an amount", () => {
+    expect(usesList(reading)).toBe(true);
+    expect(usesList({ ...reading, tracking: "check" })).toBe(false);
+    expect(usesList({ ...reading, has_list: false })).toBe(false);
+  });
+});
+
+describe("the amount rule", () => {
+  it("follows the spec's day: log, log again, pick another, clear both", () => {
+    let day = changeItem({ amount: null, items: [] }, "a", 1);
+    expect(day).toEqual({ amount: 1, items: [{ item_id: "a", count: 1 }] });
+    day = changeItem(day, "a", 1);
+    day = changeItem(day, "b", 1);
+    expect(day).toEqual({ amount: 3, items: [{ item_id: "a", count: 2 }, { item_id: "b", count: 1 }] });
+    day = changeItem(changeItem(day, "a", -2), "b", -1);
+    expect(day).toEqual({ amount: null, items: [] });
+  });
+
+  it("keeps an amount logged before the list existed", () => {
+    const day = changeItem({ amount: 2, items: [] }, "a", 1);
+    expect(day.amount).toBe(3);
+    expect(unnamedAmount(day)).toBe(2);
+    expect(changeUnnamed(day, -2)).toEqual({ amount: 1, items: [{ item_id: "a", count: 1 }] });
+  });
+
+  it("trusts the items again once an old tab wrote a smaller amount", () => {
+    const stale = { amount: 1, items: [{ item_id: "a", count: 3 }] };
+    expect(unnamedAmount(stale)).toBe(0);
+    expect(changeItem(stale, "a", 1).amount).toBe(4);
+  });
+
+  it("stays at 2 decimals and never goes below 0", () => {
+    const day = changeItem({ amount: 0.1, items: [{ item_id: "a", count: 0.1 }] }, "a", 0.2);
+    expect(day).toEqual({ amount: 0.3, items: [{ item_id: "a", count: 0.3 }] });
+    expect(changeItem(day, "a", -1)).toEqual({ amount: null, items: [] });
+    expect(changeItem({ amount: null, items: [] }, "a", -1)).toEqual({ amount: null, items: [] });
+  });
+});
+
+describe("itemUsage", () => {
+  it("adds up the counts and the days, and keeps the last date in any order", () => {
+    const usage = itemUsage([
+      makeEntry("reading", "2026-12-20", { items: [{ item_id: "a", count: 2 }] }),
+      makeEntry("reading", "2026-12-18", { items: [{ item_id: "a", count: 1 }, { item_id: "b", count: 1 }] }),
+    ]);
+    expect(usage.get("a")).toEqual({ total: 3, entries: 2, last: "2026-12-20" });
+    expect(usage.get("b")).toEqual({ total: 1, entries: 1, last: "2026-12-18" });
+  });
+});
+
+describe("suggestItems", () => {
+  const usage = itemUsage([makeEntry("reading", "2026-12-20", { items: [{ item_id: "c", count: 1 }, { item_id: "d", count: 1 }] })]);
+
+  it("offers the last logged first, then the oldest never logged, and no finished one", () => {
+    expect(suggestItems(list, [], usage).map((i) => i.id)).toEqual(["c", "a", "b"]);
+  });
+
+  it("leaves out what the day already holds, and stops at the limit", () => {
+    expect(suggestItems(list, [{ item_id: "c", count: 1 }], usage).map((i) => i.id)).toEqual(["a", "b"]);
+    expect(suggestItems(list, [], usage, 1).map((i) => i.id)).toEqual(["c"]);
+  });
+});
+
+describe("searchItems", () => {
+  const none = itemUsage([]);
+
+  it("shows everything for an empty search, with finished ones apart", () => {
+    const found = searchItems(list, none, "  ");
+    expect(found.open.map((i) => i.id)).toEqual(["a", "b", "c"]);
+    expect(found.finished.map((i) => i.id)).toEqual(["d"]);
+    expect(found.add).toBeNull();
+  });
+
+  it("offers to add a name only when no item has it, finished ones included", () => {
+    expect(searchItems(list, none, "deep").add).toBe("deep");
+    expect(searchItems(list, none, " deep WORK ").add).toBeNull();
+    expect(searchItems(list, none, "sapiens").add).toBeNull();
+    expect(searchItems(list, none, " Consistent hashing ").add).toBe("Consistent hashing");
+  });
+});
+
+describe("parseNames", () => {
+  it("takes one name per line, and counts what the list or the text already has", () => {
+    expect(parseNames("Dune\r\n\n  deep work \nEmma\nDUNE\n", list)).toEqual({ names: ["Dune", "Emma"], skipped: 2 });
+  });
+
+  it("cuts a name to the length the database takes", () => {
+    expect(parseNames("x".repeat(200), []).names[0]).toHaveLength(120);
+  });
+});
+
+describe("itemLines", () => {
+  it("writes one line per item, then the unnamed rest", () => {
+    const entry = makeEntry("reading", "2026-12-20", { amount: 4, items: [{ item_id: "a", count: 2 }, { item_id: "gone", count: 1 }] });
+    expect(itemLines(reading, entry, list)).toEqual(["Atomic Habits · 2 chapters", "Removed item · 1 chapters", "No name · 1 chapters"]);
+  });
+
+  it("writes nothing for a plain amount, or while the list is off", () => {
+    expect(itemLines(reading, makeEntry("reading", "2026-12-20", { amount: 2 }), list)).toEqual([]);
+    const entry = makeEntry("reading", "2026-12-20", { amount: 1, items: [{ item_id: "a", count: 1 }] });
+    expect(itemLines({ ...reading, has_list: false }, entry, list)).toEqual([]);
+  });
+});
````

`src/lib/quick.test.ts`

````diff tests
diff --git a/src/lib/quick.test.ts b/src/lib/quick.test.ts
index 0275c44..538b72d 100644
--- a/src/lib/quick.test.ts
+++ b/src/lib/quick.test.ts
@@ -376,3 +376,45 @@ describe("describeQuick", () => {
     expect(describeQuick(water, undefined, [], { kind: "amount", value: 2.5 })).toBe("Water · 2.5");
   });
 });
+
+describe("a habit with a list", () => {
+  const reading = habit({ id: "h-book", name: "Book reading", tracking: "amount", target: 1, unit: "chapters", has_list: true });
+  const topics = habit({ id: "h-sd", name: "System design", schedule: "weekly", tracking: "amount", target: 3, unit: "topics", has_list: true });
+  const names = [
+    { id: "a", habit_id: "h-book", user_id: "u-1", name: "Atomic Habits", finished_on: null, created_at: STAMP, updated_at: STAMP },
+  ];
+  const plus = (id: string | null) => ({ kind: "item", id, delta: 1 }) as const;
+  const minus = (id: string | null) => ({ kind: "item", id, delta: -1 }) as const;
+
+  it("logs one, and the day is complete at its target", () => {
+    const draft = applyQuick(reading, "2026-12-22", undefined, [], plus("a"));
+    expect(draft).toMatchObject({ amount: 1, items: [{ item_id: "a", count: 1 }], completed: true });
+  });
+
+  it("completes a weekly day at any amount", () => {
+    expect(applyQuick(topics, "2026-12-22", undefined, [], plus("t"))).toMatchObject({ amount: 1, completed: true });
+  });
+
+  it("removes the row once the last item goes, and keeps one that has a note", () => {
+    const logged = entry({ habit_id: "h-book", amount: 1, items: [{ item_id: "a", count: 1 }], completed: true });
+    expect(applyQuick(reading, logged.date, logged, [], minus("a"))).toBeNull();
+    expect(applyQuick(reading, logged.date, { ...logged, note: "Ch. 3" }, [], minus("a"))).toMatchObject({ amount: null, items: [], completed: false });
+  });
+
+  it("lowers the part with no name on its own", () => {
+    const logged = entry({ habit_id: "h-book", amount: 3, items: [{ item_id: "a", count: 1 }] });
+    expect(applyQuick(reading, logged.date, logged, [], minus(null))).toMatchObject({ amount: 2, items: [{ item_id: "a", count: 1 }] });
+  });
+
+  it("drops the names when a plain amount goes to 0", () => {
+    const logged = entry({ habit_id: "h-book", amount: 1, items: [{ item_id: "a", count: 1 }] });
+    expect(applyQuick({ ...reading, has_list: false }, logged.date, logged, [], { kind: "amount", value: 0 })).toBeNull();
+  });
+
+  it("says what a tap did", () => {
+    const logged = entry({ habit_id: "h-book", amount: 1, items: [{ item_id: "a", count: 1 }] });
+    expect(describeQuick(reading, undefined, [], plus("a"), names)).toBe("Book reading · Atomic Habits · 1 chapters");
+    expect(describeQuick(reading, logged, [], plus("a"), names)).toBe("Book reading · Atomic Habits · 2 chapters");
+    expect(describeQuick(reading, logged, [], minus("a"), names)).toBe("Book reading · Atomic Habits · cleared");
+  });
+});
````

`src/lib/schedule.totals.test.ts`

````diff tests
diff --git a/src/lib/schedule.totals.test.ts b/src/lib/schedule.totals.test.ts
index f10171e..17b41dc 100644
--- a/src/lib/schedule.totals.test.ts
+++ b/src/lib/schedule.totals.test.ts
@@ -239,3 +239,34 @@ describe("streaks", () => {
     expect(streaks(swim, lookupFrom([]), [], [], "2026-12-17")).toEqual({ current: 0, best: 0, unit: "day" });
   });
 });
+
+describe("a habit with a list", () => {
+  const named = [
+    makeEntry("read", "2026-12-15", { amount: 20, items: [{ item_id: "a", count: 20 }] }),
+    makeEntry("read", "2026-12-16", { amount: 10, items: [{ item_id: "a", count: 4 }, { item_id: "b", count: 6 }] }),
+    makeEntry("dsa", "2026-12-14", { amount: 7, items: [{ item_id: "x", count: 7 }] }),
+    makeEntry("dsa", "2026-12-16", { amount: 8, items: [{ item_id: "x", count: 8 }] }),
+  ];
+  const plain = named.map((entry) => ({ ...entry, items: [] }));
+
+  it("scores a day like the same amount without names, daily and weekly", () => {
+    const listed = [read, dsa].map((habit) => ({ ...habit, has_list: true }));
+    for (const date of ["2026-12-14", "2026-12-15", "2026-12-16"]) {
+      expect(dayTotal(listed, date, entryMapOf(named), {})).toEqual(dayTotal([read, dsa], date, entryMapOf(plain), {}));
+    }
+  });
+
+  it("gives the same month % and streaks", () => {
+    for (const habit of [read, dsa]) {
+      const listed = { ...habit, has_list: true };
+      const mine = named.filter((entry) => entry.habit_id === habit.id);
+      const same = plain.filter((entry) => entry.habit_id === habit.id);
+      expect(monthPercent(listed, DECEMBER, lookupFrom(mine), [], "2026-12-20")).toBe(
+        monthPercent(habit, DECEMBER, lookupFrom(same), [], "2026-12-20"),
+      );
+      expect(streaks(listed, lookupFrom(mine), datesOf(mine), [], "2026-12-20")).toEqual(
+        streaks(habit, lookupFrom(same), datesOf(same), [], "2026-12-20"),
+      );
+    }
+  });
+});
````

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/items.test.ts src/lib/quick.test.ts src/lib/schedule.totals.test.ts`
Expected: `items.test.ts` cannot load `./items`, and 5 tests in `quick.test.ts` fail. The scoring tests already pass: they guard the scores, they do not drive new code.

- [ ] **Step 3: Write the code**

A tap is a change, not a total, so two fast taps add up. The scoring test needs no scoring code: it proves that a list changes no score.

`src/lib/items.ts`

````diff code
diff --git a/src/lib/items.ts b/src/lib/items.ts
new file mode 100644
index 0000000..a252020
--- /dev/null
+++ b/src/lib/items.ts
@@ -0,0 +1,150 @@
+/**
+ * A list for an amount habit: the books or topics its amount was made of.
+ *
+ * `amount` is the score, and `items` says what it was made of. A day logged
+ * before the list was turned on, or edited by an old tab, has more amount than
+ * items: that rest is "unnamed", and it stays until the user lowers it.
+ *
+ * Types come from `@/lib/data/types`, never `@/lib/data`, as in schedule.ts.
+ */
+import { exerciseKey as nameKey } from "@/lib/data/normalize";
+import type { EntryItem, Habit, HabitEntry, HabitItem } from "@/lib/data/types";
+import type { ISODate } from "@/lib/dates";
+import { formatAmount } from "@/lib/schedule";
+
+export const REMOVED_ITEM = "Removed item";
+export const UNNAMED = "No name";
+export const MAX_ITEM_NAME = 120;
+
+/** What one day holds that a list touches. */
+export type DayItems = { amount: number | null; items: EntryItem[] };
+
+const round = (n: number) => Math.round(n * 100) / 100;
+const sum = (items: EntryItem[]) => round(items.reduce((total, item) => total + item.count, 0));
+
+/** The list applies only while the habit tracks an amount. */
+export function usesList(habit: Pick<Habit, "tracking" | "has_list">): boolean {
+  return habit.tracking === "amount" && habit.has_list;
+}
+
+/** The part of the amount that no item explains. */
+export function unnamedAmount(day: DayItems): number {
+  return Math.max(0, round((day.amount ?? 0) - sum(day.items)));
+}
+
+function withTotal(unnamed: number, items: EntryItem[]): DayItems {
+  const amount = round(unnamed + sum(items));
+  return { amount: amount > 0 ? amount : null, items };
+}
+
+/** Adds `delta` to one item. An item at 0 leaves the day; a new one joins at the end. */
+export function changeItem(day: DayItems, itemId: string, delta: number): DayItems {
+  const unnamed = unnamedAmount(day);
+  const known = day.items.some((item) => item.item_id === itemId);
+  const items = (known ? day.items : [...day.items, { item_id: itemId, count: 0 }])
+    .map((item) => (item.item_id === itemId ? { ...item, count: Math.max(0, round(item.count + delta)) } : item))
+    .filter((item) => item.count > 0);
+  return withTotal(unnamed, items);
+}
+
+/** Adds `delta` to the part no item explains, never below 0. */
+export function changeUnnamed(day: DayItems, delta: number): DayItems {
+  return withTotal(Math.max(0, round(unnamedAmount(day) + delta)), day.items);
+}
+
+export type ItemUsage = { total: number; entries: number; last: ISODate };
+
+/** How much each item was logged, on how many days, and when last. */
+export function itemUsage(entries: Iterable<HabitEntry>): Map<string, ItemUsage> {
+  const usage = new Map<string, ItemUsage>();
+  for (const entry of entries) {
+    for (const { item_id, count } of entry.items) {
+      const seen = usage.get(item_id);
+      usage.set(item_id, {
+        total: round((seen?.total ?? 0) + count),
+        entries: (seen?.entries ?? 0) + 1,
+        last: seen && seen.last > entry.date ? seen.last : entry.date,
+      });
+    }
+  }
+  return usage;
+}
+
+/** Last logged first, then never logged, oldest first. */
+export function sortItems(items: HabitItem[], usage: Map<string, ItemUsage>): HabitItem[] {
+  return [...items].sort((a, b) => {
+    const lastA = usage.get(a.id)?.last ?? "";
+    const lastB = usage.get(b.id)?.last ?? "";
+    if (lastA !== lastB) return lastA > lastB ? -1 : 1;
+    return a.created_at.localeCompare(b.created_at) || a.name.localeCompare(b.name);
+  });
+}
+
+/** The one-tap chips: open items that this day does not hold yet. */
+export function suggestItems(
+  items: HabitItem[],
+  logged: EntryItem[],
+  usage: Map<string, ItemUsage>,
+  limit = 3,
+): HabitItem[] {
+  const taken = new Set(logged.map((item) => item.item_id));
+  return sortItems(
+    items.filter((item) => !item.finished_on && !taken.has(item.id)),
+    usage,
+  ).slice(0, limit);
+}
+
+/** What the picker shows for a search. `add` is the name to offer when no item has it yet. */
+export function searchItems(
+  items: HabitItem[],
+  usage: Map<string, ItemUsage>,
+  query: string,
+): { open: HabitItem[]; finished: HabitItem[]; add: string | null } {
+  const text = query.trim();
+  const wanted = nameKey(text);
+  const found = sortItems(
+    items.filter((item) => nameKey(item.name).includes(wanted)),
+    usage,
+  );
+  const exists = items.some((item) => nameKey(item.name) === wanted);
+  return {
+    open: found.filter((item) => !item.finished_on),
+    finished: found.filter((item) => item.finished_on),
+    add: text && !exists ? text.slice(0, MAX_ITEM_NAME) : null,
+  };
+}
+
+/** Pasted text, one name per line. Blank lines go; names the list or the text already has are counted. */
+export function parseNames(text: string, items: HabitItem[]): { names: string[]; skipped: number } {
+  const seen = new Set(items.map((item) => nameKey(item.name)));
+  const names: string[] = [];
+  let skipped = 0;
+  for (const line of text.split(/\r?\n/)) {
+    const name = line.trim().slice(0, MAX_ITEM_NAME).trim();
+    if (!name) continue;
+    if (seen.has(nameKey(name))) {
+      skipped += 1;
+      continue;
+    }
+    seen.add(nameKey(name));
+    names.push(name);
+  }
+  return { names, skipped };
+}
+
+export function itemName(items: HabitItem[], id: string): string {
+  return items.find((item) => item.id === id)?.name ?? REMOVED_ITEM;
+}
+
+/** "2 chapters", or "2" for a habit with no unit. The unit prints as the user typed it. */
+export function countText(count: number, unit: string | null): string {
+  return [formatAmount(count), unit].filter(Boolean).join(" ");
+}
+
+/** "Atomic Habits · 2 chapters" for each item of the day, then the unnamed rest. */
+export function itemLines(habit: Habit, entry: HabitEntry | undefined, items: HabitItem[]): string[] {
+  if (!entry || !usesList(habit) || entry.items.length === 0) return [];
+  const lines = entry.items.map(({ item_id, count }) => `${itemName(items, item_id)} · ${countText(count, habit.unit)}`);
+  const rest = unnamedAmount(entry);
+  return rest > 0 ? [...lines, `${UNNAMED} · ${countText(rest, habit.unit)}`] : lines;
+}
````

`src/lib/quick.ts`

````diff code
diff --git a/src/lib/quick.ts b/src/lib/quick.ts
index 6f5446f..8dbf0b6 100644
--- a/src/lib/quick.ts
+++ b/src/lib/quick.ts
@@ -1,12 +1,15 @@
-import type { EntryDraft, Habit, HabitEntry, Subtask } from "@/lib/data/types";
+import type { EntryDraft, Habit, HabitEntry, HabitItem, Subtask } from "@/lib/data/types";
 import type { ISODate } from "@/lib/dates";
+import { UNNAMED, changeItem, changeUnnamed, countText, itemName, unnamedAmount } from "@/lib/items";
 import { formatAmount, storedCompleted } from "@/lib/schedule";
 
 /** What one tap in the Today view or the grid asks for. */
 export type QuickChange =
   | { kind: "toggle" }
   | { kind: "subtask"; id: string }
-  | { kind: "amount"; value: number };
+  | { kind: "amount"; value: number }
+  /** One more or one less of a book or topic; null is the part with no name. A step, not a total, so fast taps add up. */
+  | { kind: "item"; id: string | null; delta: 1 | -1 };
 
 export function emptyDraft(habitId: string, date: ISODate): EntryDraft {
   return {
@@ -51,6 +54,7 @@ export function isEmptyDraft(draft: EntryDraft, subtasks: Subtask[]): boolean {
     !draft.completed_subtasks.some((id) => live.has(id)) &&
     !((draft.amount ?? 0) > 0) &&
     draft.workout.length === 0 &&
+    draft.items.length === 0 &&
     !draft.note?.trim() &&
     draft.photo_paths.length === 0 &&
     Object.keys(draft.subtask_photos).length === 0
@@ -90,8 +94,15 @@ export function applyQuick(
     } else {
       next.completed_subtasks = [...next.completed_subtasks, change.id];
     }
+  } else if (change.kind === "item") {
+    Object.assign(
+      next,
+      change.id === null ? changeUnnamed(next, change.delta) : changeItem(next, change.id, change.delta),
+    );
   } else {
     next.amount = change.value > 0 ? change.value : null;
+    // Nothing logged means nothing to name.
+    if (next.amount === null) next.items = [];
   }
 
   next.completed = storedCompleted(habit, next, subtasks);
@@ -104,6 +115,7 @@ export function describeQuick(
   previous: HabitEntry | undefined,
   subtasks: Subtask[],
   change: QuickChange,
+  items: HabitItem[] = [],
 ): string {
   if (change.kind === "toggle") {
     return `${habit.name} ${previous?.completed ? "unticked" : "done"}`;
@@ -113,6 +125,14 @@ export function describeQuick(
     const wasTicked = previous?.completed_subtasks.includes(change.id) ?? false;
     return `${habit.name} · ${name} ${wasTicked ? "unticked" : "done"}`;
   }
+  if (change.kind === "item") {
+    const day = { amount: previous?.amount ?? null, items: previous?.items ?? [] };
+    const name = change.id === null ? UNNAMED : itemName(items, change.id);
+    const after = change.id === null ? changeUnnamed(day, change.delta) : changeItem(day, change.id, change.delta);
+    const count =
+      change.id === null ? unnamedAmount(after) : (after.items.find((item) => item.item_id === change.id)?.count ?? 0);
+    return `${habit.name} · ${name} · ${count > 0 ? countText(count, habit.unit) : "cleared"}`;
+  }
   if (change.value <= 0) return `${habit.name} · cleared`;
   return `${habit.name} · ${formatAmount(change.value)}${habit.unit ? ` ${habit.unit}` : ""}`;
 }
````

- [ ] **Step 4: Run every check**

Run: `npm test & npx tsc --noEmit & npm run lint & wait`
Expected: 557 tests pass, no type errors, no lint warnings.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "Add the rules for picking from a list" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 3: Stores, the outbox and sync

**Files:**
- Modify: `src/lib/data/localStore.ts`, `src/lib/data/supabaseStore.ts`, `src/lib/data/types.ts`, `src/lib/hooks/useHabitData.ts`, `src/lib/offline/describe.ts`, `src/lib/offline/fakeRemote.ts`, `src/lib/offline/idb.ts`, `src/lib/offline/offlineStore.ts`, `src/lib/offline/ops.ts`, `src/lib/offline/sync.ts`
- Test: `src/lib/data/localStore.test.ts`, `src/lib/data/supabaseStore.test.ts`, `src/lib/offline/describe.test.ts`, `src/lib/offline/offlineStore.test.ts`, `src/lib/offline/ops.test.ts`, `src/lib/offline/sync.test.ts`

**Interfaces:**
- Consumes: `HabitItem`, `normalizeItems` (Task 1)
- Produces, on `HabitStore`: `listItems(): Promise<HabitItem[]>`; `createItem(habitId, name, id?): Promise<HabitItem>`; `renameItem(id, name)`; `setItemFinished(id, finishedOn: ISODate | null)`; `deleteItem(id)`, the last three `Promise<void>`
- Produces, in `ops.ts`: `ItemCreateOp { type: "item.create"; id; habitId; name }`; `Snapshot.items`, `Snapshot.itemAliases`; `View.items`; `withServerItems(items, aliases)`; `rewriteItemId(queue, from, to)`
- Produces, from `useHabitData`: `itemsByHabit: Record<string, HabitItem[]>`

- [ ] **Step 1: Write the failing tests**

`src/lib/data/localStore.test.ts`

````diff tests
diff --git a/src/lib/data/localStore.test.ts b/src/lib/data/localStore.test.ts
index 5e92edb..ed80c08 100644
--- a/src/lib/data/localStore.test.ts
+++ b/src/lib/data/localStore.test.ts
@@ -171,3 +171,37 @@ describe("localStore archive", () => {
     await expect(localStore.setHabitArchived("nope", "2026-12-22")).rejects.toThrow("That habit no longer exists.");
   });
 });
+
+describe("localStore lists", () => {
+  it("adds a name once per habit, and lists it", async () => {
+    const reading = await localStore.createHabit("Book reading", "#e11d48");
+    const topics = await localStore.createHabit("System design", "#0ea5e9");
+    const dune = await localStore.createItem(reading.id, "  Dune ", "item-phone");
+    expect(dune).toMatchObject({ id: "item-phone", name: "Dune", finished_on: null });
+    expect((await localStore.createItem(reading.id, "dune")).id).toBe("item-phone");
+    expect((await localStore.createItem(topics.id, "Dune")).id).not.toBe("item-phone");
+    expect(await localStore.listItems()).toHaveLength(2);
+  });
+
+  it("renames, finishes, reopens and deletes", async () => {
+    const reading = await localStore.createHabit("Book reading", "#e11d48");
+    const dune = await localStore.createItem(reading.id, "Dune");
+    await localStore.createItem(reading.id, "Emma");
+    await expect(localStore.renameItem(dune.id, " emma ")).rejects.toThrow("That name is already in the list.");
+    await localStore.renameItem(dune.id, "Dune Messiah");
+    await localStore.setItemFinished(dune.id, "2026-12-22");
+    expect((await localStore.listItems()).find((i) => i.id === dune.id)).toMatchObject({ name: "Dune Messiah", finished_on: "2026-12-22" });
+    await localStore.setItemFinished(dune.id, null);
+    expect((await localStore.listItems()).find((i) => i.id === dune.id)?.finished_on).toBeNull();
+    await localStore.deleteItem(dune.id);
+    expect((await localStore.listItems()).map((i) => i.name)).toEqual(["Emma"]);
+  });
+
+  it("refuses a name for a habit that is gone, and a deleted habit takes its list along", async () => {
+    await expect(localStore.createItem("nope", "Dune")).rejects.toMatchObject({ code: "23503" });
+    const reading = await localStore.createHabit("Book reading", "#e11d48");
+    await localStore.createItem(reading.id, "Dune");
+    await localStore.deleteHabit(reading.id);
+    expect(await localStore.listItems()).toEqual([]);
+  });
+});
````

`src/lib/data/supabaseStore.test.ts`

````diff tests
diff --git a/src/lib/data/supabaseStore.test.ts b/src/lib/data/supabaseStore.test.ts
index 44e6328..3ea14f0 100644
--- a/src/lib/data/supabaseStore.test.ts
+++ b/src/lib/data/supabaseStore.test.ts
@@ -211,3 +211,33 @@ describe("a sync call made for another user", () => {
     expect(await supabaseStore.getEntry("habit-gym", "2026-12-18", USER.id)).toMatchObject({ id: "row-1" });
   });
 });
+
+describe("createItem with the phone's id", () => {
+  const row = { id: "item-phone", habit_id: "habit-read", user_id: USER.id, name: "Dune", finished_on: null, created_at: "x", updated_at: "x" };
+
+  it("inserts the row under that id", async () => {
+    answer = (call) => {
+      if (call.url.pathname === "/auth/v1/user") return userReply();
+      return call.method === "POST" ? json(row, 201) : json([{ ...row, id: "other", habit_id: "habit-sd" }]);
+    };
+    expect((await supabaseStore.createItem("habit-read", " Dune ", "item-phone")).id).toBe("item-phone");
+    const insert = calls.find((c) => c.method === "POST" && c.url.pathname === "/rest/v1/habit_items");
+    expect(insert?.body).toEqual({ id: "item-phone", habit_id: "habit-read", name: "Dune", user_id: USER.id });
+  });
+
+  it("returns the server's twin when another device added the name first", async () => {
+    let lists = 0;
+    answer = (call) => {
+      if (call.url.pathname === "/auth/v1/user") return userReply();
+      if (call.method === "POST") return json({ code: "23505", message: "duplicate key value", details: null, hint: null }, 409);
+      lists += 1;
+      return json(lists === 1 ? [] : [{ ...row, id: "item-server", name: "dune" }]);
+    };
+    expect((await supabaseStore.createItem("habit-read", "Dune", "item-phone")).id).toBe("item-server");
+  });
+
+  it("names the clash when a rename meets another item", async () => {
+    answer = () => json({ code: "23505", message: "duplicate key value", details: null, hint: null }, 409);
+    await expect(supabaseStore.renameItem("item-1", "Dune")).rejects.toThrow("That name is already in the list.");
+  });
+});
````

`src/lib/offline/describe.test.ts`

````diff tests
diff --git a/src/lib/offline/describe.test.ts b/src/lib/offline/describe.test.ts
index 9c6aa3a..4730c7f 100644
--- a/src/lib/offline/describe.test.ts
+++ b/src/lib/offline/describe.test.ts
@@ -24,6 +24,10 @@ function put(change: Partial<EntryDraft>): StoredOp & EntryPutOp {
 }
 
 describe("describeOp", () => {
+  it("names a new list item", () => {
+    expect(describeOp({ ...base, type: "item.create", id: "i", habitId: "habit-gym", name: "Dune" }, name)).toBe("New list item · Dune");
+  });
+
   it("names the habit, the day and what changed", () => {
     expect(describeOp(put({ completed: true }), name)).toBe("Gym · Dec 18 — tick");
     expect(describeOp(put({ amount: 4 }), name)).toBe("Gym · Dec 18 — 4");
````

`src/lib/offline/offlineStore.test.ts`

````diff tests
diff --git a/src/lib/offline/offlineStore.test.ts b/src/lib/offline/offlineStore.test.ts
index 3fbb1b5..75b36b3 100644
--- a/src/lib/offline/offlineStore.test.ts
+++ b/src/lib/offline/offlineStore.test.ts
@@ -339,7 +339,7 @@ describe("a tap while the engine sends", () => {
 });
 
 /** The fake server holds its answer to `method` until `deliver()`. The rows are read when the call starts. */
-function holdRead(method: "listAllEntries" | "listEntries" | "listExercises" | "listHabits") {
+function holdRead(method: "listAllEntries" | "listEntries" | "listExercises" | "listHabits" | "listItems") {
   const original = fake.remote[method] as (...args: unknown[]) => Promise<unknown>;
   let deliver = () => {};
   let asked = () => {};
@@ -571,3 +571,69 @@ describe("a tap made during a slow refresh", () => {
     expect((await db.getSnapshot(USER))?.exercises.map((e) => e.id)).toEqual([exercise.id]);
   });
 });
+
+describe("lists", () => {
+  it("adds a name offline once per habit", async () => {
+    online = false;
+    const first = await store.createItem("habit-read", "Dune");
+    const second = await store.createItem("habit-read", "  dune ");
+    const other = await store.createItem("habit-sd", "Dune");
+    expect(second.id).toBe(first.id);
+    expect(other.id).not.toBe(first.id);
+    expect(await db.listOps(USER)).toMatchObject([
+      { type: "item.create", id: first.id, habitId: "habit-read", name: "Dune" },
+      { type: "item.create", id: other.id, habitId: "habit-sd" },
+    ]);
+  });
+
+  it("saves a day under the server's item id once the phone knows it", async () => {
+    await db.updateSnapshot(USER, (s) => ({ ...s, itemAliases: { "i-phone": "i-server" } }));
+    await store.upsertEntry(draft("habit-read", { amount: 1, items: [{ item_id: "i-phone", count: 1 }] }));
+    expect(await db.listOps(USER)).toMatchObject([{ draft: { items: [{ item_id: "i-server", count: 1 }] } }]);
+  });
+
+  it("changes an item on the server and in the phone's copy", async () => {
+    const item = await fake.remote.createItem("habit-read", "Dune");
+    await store.listItems();
+    await store.renameItem(item.id, " Dune Messiah ");
+    await store.setItemFinished(item.id, "2026-12-22");
+    expect((await db.getSnapshot(USER))?.items).toMatchObject([{ name: "Dune Messiah", finished_on: "2026-12-22" }]);
+    expect(fake.items).toMatchObject([{ name: "Dune Messiah", finished_on: "2026-12-22" }]);
+    await store.deleteItem(item.id);
+    expect((await db.getSnapshot(USER))?.items).toEqual([]);
+    expect(fake.items).toEqual([]);
+  });
+
+  it("refuses to change the list offline, or an item that still waits to sync", async () => {
+    const item = await store.createItem("habit-read", "Dune");
+    await expect(store.deleteItem(item.id)).rejects.toThrow("This name is still syncing. Try again in a moment.");
+    online = false;
+    await expect(store.renameItem(item.id, "Emma")).rejects.toThrow("Needs a connection");
+    expect(fake.calls).not.toContain("deleteItem");
+  });
+
+  it("keeps a name typed during a slow refresh of the list", async () => {
+    await store.listItems();
+    const held = holdRead("listItems");
+    const reading = store.listItems();
+    await held.asked;
+    const typed = await store.createItem("habit-read", "Dune");
+    const engine = store.startSync(USER);
+    await engine.syncNow();
+    store.stopSync();
+    held.deliver();
+    expect((await reading).map((i) => i.id)).toEqual([typed.id]);
+    expect((await db.getSnapshot(USER))?.items.map((i) => i.id)).toEqual([typed.id]);
+  });
+
+  it("reads a copy saved by an older build", async () => {
+    await db.updateSnapshot(USER, (s) => {
+      const old: Partial<typeof s> = { ...s };
+      delete old.items;
+      delete old.itemAliases;
+      return old as typeof s;
+    });
+    fake.failNext("listItems", unreachable());
+    expect(await store.listItems()).toEqual([]);
+  });
+});
````

`src/lib/offline/ops.test.ts`

````diff tests
diff --git a/src/lib/offline/ops.test.ts b/src/lib/offline/ops.test.ts
index efcf118..a81a0ae 100644
--- a/src/lib/offline/ops.test.ts
+++ b/src/lib/offline/ops.test.ts
@@ -10,6 +10,7 @@ import {
   photoKey,
   rebaseAfterWrite,
   rewriteExerciseId,
+  rewriteItemId,
   sameContent,
   stampMs,
   type EntryDeleteOp,
@@ -123,6 +124,7 @@ describe("applyPending", () => {
     habits: [],
     subtasks: [],
     exercises: [{ id: "ex-squat", user_id: USER, name: "Squat", created_at: "x", updated_at: "x" }],
+    items: [],
     entries: [row("2026-12-18T08:00:00.000Z", { amount: 1 })],
   };
 
@@ -286,3 +288,24 @@ describe("sameContent with items", () => {
     expect(sameContent(server, draft({ amount: 1, items: [{ item_id: "b", count: 1 }] }))).toBe(false);
   });
 });
+
+describe("list items in the queue", () => {
+  it("shows a name typed offline before it syncs", () => {
+    const op: StoredOp = { seq: 1, type: "item.create", id: "i-1", habitId: READ, name: "Dune", userId: USER, createdAt: "2026-12-18T09:00:00.000Z", status: "queued" };
+    const view: View = { habits: [], subtasks: [], exercises: [], items: [], entries: [] };
+    expect(applyPending(view, [op]).items).toMatchObject([{ id: "i-1", habit_id: READ, name: "Dune", finished_on: null }]);
+  });
+
+  it("points queued entries at the server's id, and adds the counts of one item named twice", () => {
+    const both = put(2, { draft: draft({ amount: 3, items: [{ item_id: "server", count: 1 }, { item_id: "phone", count: 2 }] }) });
+    const other = put(3, { draft: draft({ amount: 1, items: [{ item_id: "x", count: 1 }] }) });
+    const changed = rewriteItemId([both, other], "phone", "server");
+    expect(changed).toMatchObject([{ seq: 2, draft: { amount: 3, items: [{ item_id: "server", count: 3 }] } }]);
+  });
+
+  it("leaves an op from an older build alone", () => {
+    const old = put(1);
+    if (old.type === "entry.put") delete (old.draft as Partial<EntryDraft>).items;
+    expect(rewriteItemId([old], "phone", "server")).toEqual([]);
+  });
+});
````

`src/lib/offline/sync.test.ts`

````diff tests
diff --git a/src/lib/offline/sync.test.ts b/src/lib/offline/sync.test.ts
index a486015..8bcca09 100644
--- a/src/lib/offline/sync.test.ts
+++ b/src/lib/offline/sync.test.ts
@@ -581,3 +581,44 @@ describe("createSyncEngine", () => {
     expect(await db.listOps(USER)).toEqual([]);
   });
 });
+
+describe("list items", () => {
+  const create = (): Op => ({ type: "item.create", id: "i-phone", habitId: GYM, name: "Dune", userId: USER, createdAt: "x", status: "queued" });
+
+  it("sends the name before the entry that uses it", async () => {
+    await queue(create(), put({ draft: draft({ amount: 1, items: [{ item_id: "i-phone", count: 1 }] }) }));
+    await engine.syncNow();
+    expect(fake.calls.indexOf("createItem")).toBeLessThan(fake.calls.indexOf("upsertEntry"));
+    expect(fake.items.map((i) => i.id)).toEqual(["i-phone"]);
+    expect((await db.getSnapshot(USER))?.items.map((i) => i.id)).toEqual(["i-phone"]);
+    expect(await db.listOps(USER)).toEqual([]);
+  });
+
+  it("points the entry at the server's item when the name was already there", async () => {
+    fake.items.push({ id: "i-server", habit_id: GYM, user_id: USER, name: "dune", finished_on: null, created_at: "x", updated_at: "x" });
+    await queue(create(), put({ draft: draft({ amount: 1, items: [{ item_id: "i-phone", count: 1 }] }) }));
+    await engine.syncNow();
+    expect(fake.entries.get(KEY)?.items).toEqual([{ item_id: "i-server", count: 1 }]);
+    const snapshot = await db.getSnapshot(USER);
+    expect(snapshot?.itemAliases).toEqual({ "i-phone": "i-server" });
+    expect(snapshot?.items.map((i) => i.id)).toEqual(["i-server"]);
+  });
+
+  it("drops the name when another device deleted the habit", async () => {
+    await queue(create());
+    fake.failNext("createItem", new StoreError("Could not add it to the list", { code: "23503", status: 409 }));
+    await engine.syncNow();
+    expect(await db.listOps(USER)).toEqual([]);
+    expect(lastState()).toMatchObject({ state: "idle" });
+  });
+
+  it("parks any other error, so the sync sheet can offer Retry", async () => {
+    await queue(create());
+    fake.failNext("createItem", new StoreError("Could not add it to the list: bad value", { status: 400 }));
+    await engine.syncNow();
+    const [failed] = await db.listOps(USER);
+    expect(failed).toMatchObject({ type: "item.create", status: "failed" });
+    await engine.retry(failed.seq);
+    expect(fake.items).toHaveLength(1);
+  });
+});
````

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/data src/lib/offline`
Expected: 21 failed, most with `createItem is not a function` or `listItems is not a function`.

- [ ] **Step 3: Write the code**

`item.create` copies `exercise.create`: the phone chooses the ID, so a retry finds its own row. Three points need care:

- If the server already has the name, the phone keeps an alias and corrects the entries that still wait. `normalizeItems` adds the counts when one entry then names the same item twice.
- Rename, Finished and Delete need the server's row. While its `item.create` still waits there is no row, so they fail with a clear message.
- A list read that was in flight when the user typed a name must not remove that name (`keepPending`).

`src/lib/data/localStore.ts`

````diff code
diff --git a/src/lib/data/localStore.ts b/src/lib/data/localStore.ts
index 676eff5..3c60200 100644
--- a/src/lib/data/localStore.ts
+++ b/src/lib/data/localStore.ts
@@ -16,6 +16,7 @@ import {
   type Exercise,
   type Habit,
   type HabitEntry,
+  type HabitItem,
   type RemoteStore,
   type Subtask,
 } from "./types";
@@ -32,12 +33,13 @@ type Db = {
   entries: HabitEntry[];
   subtasks: Subtask[];
   exercises: Exercise[];
+  items: HabitItem[];
 };
 
 // A new object per read. One shared constant would let a push into a list the
 // saved data lacks (say `exercises`, in data saved before it existed) leak into
 // every later read.
-const empty = (): Db => ({ accounts: [], habits: [], entries: [], subtasks: [], exercises: [] });
+const empty = (): Db => ({ accounts: [], habits: [], entries: [], subtasks: [], exercises: [], items: [] });
 
 function read(): Db {
   if (typeof window === "undefined") return empty();
@@ -227,6 +229,7 @@ export const localStore: RemoteStore = {
     db.habits = db.habits.filter((h) => !(h.id === id && h.user_id === userId));
     db.entries = db.entries.filter((e) => e.habit_id !== id);
     db.subtasks = db.subtasks.filter((s) => s.habit_id !== id);
+    db.items = db.items.filter((item) => item.habit_id !== id);
     write(db);
   },
 
@@ -394,6 +397,70 @@ export const localStore: RemoteStore = {
     write(db);
   },
 
+  async listItems() {
+    const userId = currentUserId();
+    return read()
+      .items.filter((item) => item.user_id === userId)
+      .sort((a, b) => a.created_at.localeCompare(b.created_at));
+  },
+
+  async createItem(habitId, name, id?: string, asUser?: string) {
+    const userId = currentUserId(asUser);
+    const db = read();
+    if (!db.habits.some((h) => h.id === habitId && h.user_id === userId)) {
+      throw new StoreError("That habit no longer exists.", { code: "23503" });
+    }
+    const clean = name.trim();
+    const existing = db.items.find(
+      (item) => item.habit_id === habitId && exerciseKey(item.name) === exerciseKey(clean),
+    );
+    if (existing) return existing;
+    const item: HabitItem = {
+      id: id ?? crypto.randomUUID(),
+      habit_id: habitId,
+      user_id: userId,
+      name: clean,
+      finished_on: null,
+      created_at: now(),
+      updated_at: now(),
+    };
+    db.items.push(item);
+    write(db);
+    return item;
+  },
+
+  async renameItem(id, name) {
+    const userId = currentUserId();
+    const db = read();
+    const item = db.items.find((i) => i.id === id && i.user_id === userId);
+    if (!item) throw new StoreError("That name is no longer in the list.");
+    const clean = name.trim();
+    const clash = db.items.some(
+      (i) => i.id !== id && i.habit_id === item.habit_id && exerciseKey(i.name) === exerciseKey(clean),
+    );
+    if (clash) throw new StoreError("That name is already in the list.");
+    item.name = clean;
+    item.updated_at = now();
+    write(db);
+  },
+
+  async setItemFinished(id, finishedOn) {
+    const userId = currentUserId();
+    const db = read();
+    const item = db.items.find((i) => i.id === id && i.user_id === userId);
+    if (!item) throw new StoreError("That name is no longer in the list.");
+    item.finished_on = finishedOn;
+    item.updated_at = now();
+    write(db);
+  },
+
+  async deleteItem(id) {
+    const userId = currentUserId();
+    const db = read();
+    db.items = db.items.filter((i) => !(i.id === id && i.user_id === userId));
+    write(db);
+  },
+
   async uploadPhoto(file, habitId, date) {
     const path = photoPath(currentUserId(), habitId, date, file.name);
     await localStore.uploadPhotoAt(path, file, file.type);
````

`src/lib/data/supabaseStore.ts`

````diff code
diff --git a/src/lib/data/supabaseStore.ts b/src/lib/data/supabaseStore.ts
index 6aa8b76..1839645 100644
--- a/src/lib/data/supabaseStore.ts
+++ b/src/lib/data/supabaseStore.ts
@@ -10,6 +10,7 @@ import {
   type Exercise,
   type Habit,
   type HabitEntry,
+  type HabitItem,
   type HabitSettings,
   type RemoteStore,
   type SessionUser,
@@ -355,6 +356,55 @@ export const supabaseStore: RemoteStore = {
     if (error) fail("Could not rename the exercise", error, status);
   },
 
+  async listItems() {
+    const { data, error, status } = await supabaseClient()
+      .from("habit_items")
+      .select("*")
+      .order("created_at", { ascending: true });
+    if (error) fail("Could not load the lists", error, status);
+    return (data ?? []) as HabitItem[];
+  },
+
+  async createItem(habitId, name, id?: string, asUser?: string) {
+    const userId = await requireUserId(asUser);
+    const clean = name.trim();
+    const match = (rows: HabitItem[]) =>
+      rows.find((item) => item.habit_id === habitId && exerciseKey(item.name) === exerciseKey(clean));
+    const existing = match(await this.listItems());
+    if (existing) return existing;
+    const { data, error, status } = await supabaseClient()
+      .from("habit_items")
+      .insert({ habit_id: habitId, user_id: userId, name: clean, ...(id ? { id } : {}) })
+      .select()
+      .single();
+    // As for exercises: another device added the name, or a retry finds its own row, since the read.
+    if (error?.code === "23505") {
+      const twin = match(await this.listItems());
+      if (twin) return twin;
+    }
+    if (error || !data) fail("Could not add it to the list", error, status);
+    return data as HabitItem;
+  },
+
+  async renameItem(id, name) {
+    const { error, status } = await supabaseClient().from("habit_items").update({ name: name.trim() }).eq("id", id);
+    if (error?.code === "23505") throw new StoreError("That name is already in the list.");
+    if (error) fail("Could not rename it", error, status);
+  },
+
+  async setItemFinished(id, finishedOn) {
+    const { error, status } = await supabaseClient()
+      .from("habit_items")
+      .update({ finished_on: finishedOn })
+      .eq("id", id);
+    if (error) fail("Could not update the list", error, status);
+  },
+
+  async deleteItem(id) {
+    const { error, status } = await supabaseClient().from("habit_items").delete().eq("id", id);
+    if (error) fail("Could not delete it from the list", error, status);
+  },
+
   async uploadPhoto(file, habitId, date) {
     const path = photoPath(await requireUserId(), habitId, date, file.name);
     await this.uploadPhotoAt(path, file, file.type);
````

`src/lib/data/types.ts`

````diff code
diff --git a/src/lib/data/types.ts b/src/lib/data/types.ts
index 7514c43..f38a12b 100644
--- a/src/lib/data/types.ts
+++ b/src/lib/data/types.ts
@@ -175,6 +175,20 @@ export interface HabitStore {
   /** Throws StoreError("You already have an exercise with that name.") on a clash. */
   renameExercise(id: string, name: string): Promise<void>;
 
+  /** Every item of every habit, finished ones included. */
+  listItems(): Promise<HabitItem[]>;
+  /**
+   * Returns the existing row when the habit's list already has the name (case
+   * and outer spaces ignored). `id` is the ID a phone chose offline.
+   */
+  createItem(habitId: string, name: string, id?: string): Promise<HabitItem>;
+  /** Throws StoreError("That name is already in the list.") on a clash. */
+  renameItem(id: string, name: string): Promise<void>;
+  /** The day it was finished; null opens it again. */
+  setItemFinished(id: string, finishedOn: ISODate | null): Promise<void>;
+  /** Days that name the item keep their count. */
+  deleteItem(id: string): Promise<void>;
+
   uploadPhoto(file: File, habitId: string, date: ISODate): Promise<string>;
   /** Upload an identifying image for a habit or subtask. */
   uploadIcon(file: File, kind: "habits" | "subtasks"): Promise<string>;
@@ -194,6 +208,7 @@ export interface SyncRemote {
   upsertEntry(draft: EntryDraft, asUser?: string): Promise<HabitEntry>;
   deleteEntry(habitId: string, date: ISODate, asUser?: string): Promise<void>;
   createExercise(name: string, id?: string, asUser?: string): Promise<Exercise>;
+  createItem(habitId: string, name: string, id?: string, asUser?: string): Promise<HabitItem>;
   /** Uploads to a path chosen in advance. A file already there counts as done: the op may be a retry. */
   uploadPhotoAt(path: string, file: Blob, contentType: string, asUser?: string): Promise<void>;
   removePhoto(path: string, asUser?: string): Promise<void>;
````

`src/lib/hooks/useHabitData.ts`

````diff code
diff --git a/src/lib/hooks/useHabitData.ts b/src/lib/hooks/useHabitData.ts
index ee808a5..355bf45 100644
--- a/src/lib/hooks/useHabitData.ts
+++ b/src/lib/hooks/useHabitData.ts
@@ -9,6 +9,7 @@ import {
   type Exercise,
   type Habit,
   type HabitEntry,
+  type HabitItem,
   type HabitSettings,
   type Subtask,
 } from "@/lib/data";
@@ -46,6 +47,7 @@ export function useHabitData(userId: string, onError: (message: string) => void)
   const [habits, setHabits] = useState<Habit[]>([]);
   const [subtasks, setSubtasks] = useState<Subtask[]>([]);
   const [exercises, setExercises] = useState<Exercise[]>([]);
+  const [items, setItems] = useState<HabitItem[]>([]);
   const [entries, setEntries] = useState<Record<string, HabitEntry>>({});
   const [loading, setLoading] = useState(true);
   const loadedAll = useRef(false);
@@ -81,6 +83,7 @@ export function useHabitData(userId: string, onError: (message: string) => void)
     setHabits(view.habits);
     setSubtasks(view.subtasks);
     setExercises(view.exercises);
+    setItems(view.items);
     setEntries((current) => {
       const next: Record<string, HabitEntry> = Object.fromEntries(
         view.entries.map((e) => [key(e.habit_id, e.date), e]),
@@ -112,11 +115,12 @@ export function useHabitData(userId: string, onError: (message: string) => void)
     async (quiet = false) => {
       if (!quiet) setLoading(true);
       try {
-        const [nextHabits, nextSubtasks, allEntries, nextExercises] = await Promise.all([
+        const [nextHabits, nextSubtasks, allEntries, nextExercises, nextItems] = await Promise.all([
           store.listHabits(),
           store.listSubtasks(),
           store.listAllEntries(),
           store.listExercises(),
+          store.listItems(),
         ]);
         loadedAll.current = true;
         // Each list read the outbox when it answered, so a tap queued after the
@@ -124,7 +128,15 @@ export function useHabitData(userId: string, onError: (message: string) => void)
         // the screen. The copy now holds the server's rows with every waiting
         // change over them; a sign-out during the reload leaves only the lists.
         const view = await offlineStore.readSnapshotView(userId).catch(() => null);
-        applyView(view ?? { habits: nextHabits, subtasks: nextSubtasks, exercises: nextExercises, entries: allEntries });
+        applyView(
+          view ?? {
+            habits: nextHabits,
+            subtasks: nextSubtasks,
+            exercises: nextExercises,
+            items: nextItems,
+            entries: allEntries,
+          },
+        );
       } catch (error) {
         // Behind the phone's copy, a lost network or an ended session changes
         // nothing on screen: SessionGate and the sync badge ask for a sign-in.
@@ -534,6 +546,13 @@ export function useHabitData(userId: string, onError: (message: string) => void)
     [exercises, onError],
   );
 
+  /** itemsByHabit[habitId] — the list of a habit that names what it counts. */
+  const itemsByHabit = useMemo(() => {
+    const map: Record<string, HabitItem[]> = {};
+    for (const item of items) (map[item.habit_id] ??= []).push(item);
+    return map;
+  }, [items]);
+
   const entryList = useMemo(() => Object.values(entries), [entries]);
 
   /** subtasksByHabit[habitId] — ordered, so the grid and dialog agree. */
@@ -619,6 +638,7 @@ export function useHabitData(userId: string, onError: (message: string) => void)
     exercises,
     addExercise,
     renameExercise,
+    itemsByHabit,
     reload,
   };
 }
````

`src/lib/offline/describe.ts`

````diff code
diff --git a/src/lib/offline/describe.ts b/src/lib/offline/describe.ts
index 47f1273..ed0780a 100644
--- a/src/lib/offline/describe.ts
+++ b/src/lib/offline/describe.ts
@@ -30,6 +30,8 @@ export function describeOp(op: StoredOp, habitName: HabitName): string {
       return `${habitName(op.habitId)} · ${formatMonthDay(op.date)} — cleared`;
     case "exercise.create":
       return `New exercise · ${op.name}`;
+    case "item.create":
+      return `New list item · ${op.name}`;
     case "photo.upload":
     case "photo.remove": {
       const label = op.type === "photo.upload" ? "Photo" : "Remove photo";
````

`src/lib/offline/fakeRemote.ts`

````diff code
diff --git a/src/lib/offline/fakeRemote.ts b/src/lib/offline/fakeRemote.ts
index 06863b2..a227c3c 100644
--- a/src/lib/offline/fakeRemote.ts
+++ b/src/lib/offline/fakeRemote.ts
@@ -1,5 +1,5 @@
 import { exerciseKey, normalizeEntry } from "@/lib/data/normalize";
-import { StoreError, type EntryDraft, type Exercise, type Habit, type HabitEntry, type RemoteStore, type SessionUser, type Subtask } from "@/lib/data/types";
+import { StoreError, type EntryDraft, type Exercise, type Habit, type HabitEntry, type HabitItem, type RemoteStore, type SessionUser, type Subtask } from "@/lib/data/types";
 import { entryKey } from "./ops";
 
 /**
@@ -17,6 +17,7 @@ export function createFakeRemote(start = "2026-12-18T11:00:00.000Z") {
   const habits: Habit[] = [];
   const subtasks: Subtask[] = [];
   const exercises: Exercise[] = [];
+  const items: HabitItem[] = [];
   const entries = new Map<string, HabitEntry>();
   const photos = new Map<string, Blob>();
   const failures = new Map<string, unknown>();
@@ -191,6 +192,36 @@ export function createFakeRemote(start = "2026-12-18T11:00:00.000Z") {
     async renameExercise() {
       call("renameExercise");
     },
+    async listItems() {
+      call("listItems");
+      return [...items];
+    },
+    async createItem(habitId, name, id?: string, asUser?: string) {
+      call("createItem");
+      checkUser(asUser);
+      const clean = name.trim();
+      const twin = items.find((i) => i.habit_id === habitId && exerciseKey(i.name) === exerciseKey(clean));
+      if (twin) return twin;
+      const at = tick();
+      const item: HabitItem = { id: id ?? `item-${items.length + 1}`, habit_id: habitId, user_id: FAKE_USER.id, name: clean, finished_on: null, created_at: at, updated_at: at };
+      items.push(item);
+      return item;
+    },
+    async renameItem(id, name) {
+      call("renameItem");
+      const index = items.findIndex((i) => i.id === id);
+      if (index >= 0) items[index] = { ...items[index], name };
+    },
+    async setItemFinished(id, finishedOn) {
+      call("setItemFinished");
+      const index = items.findIndex((i) => i.id === id);
+      if (index >= 0) items[index] = { ...items[index], finished_on: finishedOn };
+    },
+    async deleteItem(id) {
+      call("deleteItem");
+      const index = items.findIndex((i) => i.id === id);
+      if (index >= 0) items.splice(index, 1);
+    },
     async uploadPhoto(file, habitId, date) {
       call("uploadPhoto");
       const path = `${FAKE_USER.id}/${habitId}/${date}-direct.jpg`;
@@ -222,6 +253,7 @@ export function createFakeRemote(start = "2026-12-18T11:00:00.000Z") {
     habits,
     subtasks,
     exercises,
+    items,
     entries,
     photos,
     calls,
````

`src/lib/offline/idb.ts`

````diff code
diff --git a/src/lib/offline/idb.ts b/src/lib/offline/idb.ts
index 44f9627..d391caa 100644
--- a/src/lib/offline/idb.ts
+++ b/src/lib/offline/idb.ts
@@ -39,8 +39,10 @@ export function emptySnapshot(userId: string): Snapshot {
     habits: [],
     subtasks: [],
     exercises: [],
+    items: [],
     entries: [],
     exerciseAliases: {},
+    itemAliases: {},
     savedAt: new Date(0).toISOString(),
   };
 }
````

`src/lib/offline/offlineStore.ts`

````diff code
diff --git a/src/lib/offline/offlineStore.ts b/src/lib/offline/offlineStore.ts
index 5df490c..07d689e 100644
--- a/src/lib/offline/offlineStore.ts
+++ b/src/lib/offline/offlineStore.ts
@@ -5,6 +5,7 @@ import {
   type Exercise,
   type Habit,
   type HabitEntry,
+  type HabitItem,
   type HabitStore,
   type RemoteStore,
   type Subtask,
@@ -18,6 +19,7 @@ import {
   isEntryOp,
   mergeEntryOp,
   photoKey,
+  withServerItems,
   type EntryOp,
   type Op,
   type Snapshot,
@@ -59,6 +61,12 @@ const mapHabit = (id: string, change: Partial<Habit>) => (s: Snapshot): Snapshot
   habits: s.habits.map((h) => (h.id === id ? { ...h, ...change } : h)),
 });
 
+/** `id` may be the one this phone chose before it met the server's twin. */
+const mapItem = (id: string, change: Partial<HabitItem>) => (s: Snapshot): Snapshot => ({
+  ...s,
+  items: s.items.map((i) => (i.id === (s.itemAliases[id] ?? id) ? { ...i, ...change } : i)),
+});
+
 const mapSubtask = (id: string, change: Partial<Subtask>) => (s: Snapshot): Snapshot => ({
   ...s,
   subtasks: s.subtasks.map((t) => (t.id === id ? { ...t, ...change } : t)),
@@ -84,6 +92,7 @@ export function createOfflineStore(remote: RemoteStore, options: OfflineStoreOpt
   let queuedCount = 0;
   const queuedEntryKeys = new Map<string, number>();
   const queuedExerciseIds = new Map<string, number>();
+  const queuedItemIds = new Map<string, number>();
   const markQueued = (marks: Map<string, number>, id: string) => marks.set(id, ++queuedCount);
   const queuedSince = (marks: Map<string, number>, count: number) =>
     [...marks].flatMap(([id, at]) => (at > count ? [id] : []));
@@ -131,15 +140,31 @@ export function createOfflineStore(remote: RemoteStore, options: OfflineStoreOpt
         ...queuedSince(queuedExerciseIds, count),
       ].flatMap((id) => (current.exerciseAliases[id] ? [id, current.exerciseAliases[id]] : [id])),
     );
-    if (keys.size === 0 && ids.size === 0) return next;
+    const itemIds = new Set(
+      [
+        ...pending.flatMap((op) => (op.type === "item.create" ? [op.id] : [])),
+        ...queuedSince(queuedItemIds, count),
+      ].flatMap((id) => (current.itemAliases[id] ? [id, current.itemAliases[id]] : [id])),
+    );
+    if (keys.size === 0 && ids.size === 0 && itemIds.size === 0) return next;
     const keyOf = (e: HabitEntry) => entryKey(e.habit_id, e.date);
     return {
       ...next,
       entries: [...next.entries.filter((e) => !keys.has(keyOf(e))), ...current.entries.filter((e) => keys.has(keyOf(e)))],
       exercises: [...next.exercises.filter((e) => !ids.has(e.id)), ...current.exercises.filter((e) => ids.has(e.id))],
+      items: [...next.items.filter((i) => !itemIds.has(i.id)), ...current.items.filter((i) => itemIds.has(i.id))],
     };
   }
 
+  /** The server's id for an item. One that has not synced yet has no row to change there. */
+  async function serverItemId(id: string): Promise<string> {
+    const uid = await userId();
+    if ((await db.listOps(uid)).some((op) => op.type === "item.create" && op.id === id)) {
+      throw new StoreError("This name is still syncing. Try again in a moment.");
+    }
+    return (await db.getSnapshot(uid))?.itemAliases[id] ?? id;
+  }
+
   /** Asks the server and keeps its answer; answers from the copy when the network is gone. */
   async function read<T>(
     fetchRows: () => Promise<T>,
@@ -205,6 +230,7 @@ export function createOfflineStore(remote: RemoteStore, options: OfflineStoreOpt
     listHabits: () => read(() => remote.listHabits(), (s, habits) => ({ ...s, habits }), (v) => v.habits),
     listSubtasks: () => read(() => remote.listSubtasks(), (s, subtasks) => ({ ...s, subtasks }), (v) => v.subtasks),
     listExercises: () => read(() => remote.listExercises(), (s, exercises) => ({ ...s, exercises }), (v) => v.exercises),
+    listItems: () => read(() => remote.listItems(), (s, items) => ({ ...s, items }), (v) => v.items),
     listAllEntries: () => read(() => remote.listAllEntries(), (s, entries) => ({ ...s, entries }), (v) => v.entries),
     listEntries: (from, to) =>
       read(
@@ -232,6 +258,7 @@ export function createOfflineStore(remote: RemoteStore, options: OfflineStoreOpt
           habits: s.habits.filter((h) => h.id !== id),
           subtasks: s.subtasks.filter((t) => t.habit_id !== id),
           entries: s.entries.filter((e) => e.habit_id !== id),
+          items: s.items.filter((i) => i.habit_id !== id),
         }),
       ),
     reorderHabits: (orderedIds) =>
@@ -256,6 +283,15 @@ export function createOfflineStore(remote: RemoteStore, options: OfflineStoreOpt
         () => remote.renameExercise(id, name),
         (s) => ({ ...s, exercises: s.exercises.map((e) => (e.id === id ? { ...e, name: name.trim() } : e)) }),
       ),
+    renameItem: (id, name) =>
+      setup(async () => remote.renameItem(await serverItemId(id), name.trim()), mapItem(id, { name: name.trim() })),
+    setItemFinished: (id, finishedOn) =>
+      setup(async () => remote.setItemFinished(await serverItemId(id), finishedOn), mapItem(id, { finished_on: finishedOn })),
+    deleteItem: (id) =>
+      setup(
+        async () => remote.deleteItem(await serverItemId(id)),
+        (s) => ({ ...s, items: s.items.filter((i) => i.id !== (s.itemAliases[id] ?? id)) }),
+      ),
     uploadIcon: (file, kind) => setup(() => remote.uploadIcon(file, kind)),
 
     async upsertEntry(draft) {
@@ -269,6 +305,7 @@ export function createOfflineStore(remote: RemoteStore, options: OfflineStoreOpt
         const clean = {
           ...draft,
           workout: draft.workout.map((b) => (aliases[b.exercise_id] ? { ...b, exercise_id: aliases[b.exercise_id] } : b)),
+          items: withServerItems(draft.items, snapshot?.itemAliases ?? {}),
         };
         const row = snapshot?.entries.find((e) => entryKey(e.habit_id, e.date) === key);
         const editedAt = now();
@@ -326,6 +363,28 @@ export function createOfflineStore(remote: RemoteStore, options: OfflineStoreOpt
       return exercise;
     },
 
+    async createItem(habitId, name, id) {
+      const uid = await writerId();
+      const clean = name.trim();
+      const known = (await currentView(uid)).items.find(
+        (i) => i.habit_id === habitId && exerciseKey(i.name) === exerciseKey(clean),
+      );
+      if (known) return known;
+      const at = now();
+      const item: HabitItem = {
+        id: id ?? crypto.randomUUID(),
+        habit_id: habitId,
+        user_id: uid,
+        name: clean,
+        finished_on: null,
+        created_at: at,
+        updated_at: at,
+      };
+      await queue({ type: "item.create", id: item.id, habitId, name: clean, userId: uid, createdAt: at, status: "queued" });
+      markQueued(queuedItemIds, item.id);
+      return item;
+    },
+
     async uploadPhoto(file, habitId, date) {
       const uid = await writerId();
       const path = photoPath(uid, habitId, date, file.name);
````

`src/lib/offline/ops.ts`

````diff code
diff --git a/src/lib/offline/ops.ts b/src/lib/offline/ops.ts
index de6f462..17a253c 100644
--- a/src/lib/offline/ops.ts
+++ b/src/lib/offline/ops.ts
@@ -1,5 +1,5 @@
-import { entryPhotoPaths, normalizeEntry } from "@/lib/data/normalize";
-import type { EntryDraft, Exercise, Habit, HabitEntry, Subtask } from "@/lib/data/types";
+import { entryPhotoPaths, normalizeEntry, normalizeItems } from "@/lib/data/normalize";
+import type { EntryDraft, EntryItem, Exercise, Habit, HabitEntry, HabitItem, Subtask } from "@/lib/data/types";
 import type { ISODate } from "@/lib/dates";
 
 /**
@@ -38,11 +38,13 @@ export type EntryDeleteOp = OpBase & {
 };
 
 export type ExerciseCreateOp = OpBase & { type: "exercise.create"; id: string; name: string };
+/** A book or topic typed while logging: it goes to the server before the entry that names it. */
+export type ItemCreateOp = OpBase & { type: "item.create"; id: string; habitId: string; name: string };
 export type PhotoUploadOp = OpBase & { type: "photo.upload"; path: string; contentType: string };
 export type PhotoRemoveOp = OpBase & { type: "photo.remove"; path: string };
 
 export type EntryOp = EntryPutOp | EntryDeleteOp;
-export type Op = EntryOp | ExerciseCreateOp | PhotoUploadOp | PhotoRemoveOp;
+export type Op = EntryOp | ExerciseCreateOp | ItemCreateOp | PhotoUploadOp | PhotoRemoveOp;
 /** An op as the outbox holds it: `seq` is its place in the queue. */
 export type StoredOp = Op & { seq: number };
 
@@ -52,14 +54,17 @@ export type Snapshot = {
   habits: Habit[];
   subtasks: Subtask[];
   exercises: Exercise[];
+  items: HabitItem[];
   entries: HabitEntry[];
   /** An exercise made on this phone that the server already had: phone id → server id. */
   exerciseAliases: Record<string, string>;
+  /** The same for list items. */
+  itemAliases: Record<string, string>;
   savedAt: string;
 };
 
 /** What the screens show: the snapshot with the pending ops over it. */
-export type View = Pick<Snapshot, "habits" | "subtasks" | "exercises" | "entries">;
+export type View = Pick<Snapshot, "habits" | "subtasks" | "exercises" | "items" | "entries">;
 
 /** How the outbox changes: ops to delete by seq, and ops to append. */
 export type OutboxChange = { remove: number[]; add: Op[] };
@@ -109,6 +114,7 @@ export function entryFromDraft(
 export function applyPending(snapshot: View, ops: StoredOp[]): View {
   const entries = new Map(snapshot.entries.map((e) => [entryKey(e.habit_id, e.date), e]));
   const exercises = [...snapshot.exercises];
+  const items = [...snapshot.items];
   for (const op of [...ops].sort((a, b) => a.seq - b.seq)) {
     if (op.type === "entry.put") {
       entries.set(op.key, entryFromDraft(op.draft, entries.get(op.key), op.userId, op.editedAt));
@@ -116,12 +122,23 @@ export function applyPending(snapshot: View, ops: StoredOp[]): View {
       entries.delete(op.key);
     } else if (op.type === "exercise.create" && !exercises.some((e) => e.id === op.id)) {
       exercises.push({ id: op.id, user_id: op.userId, name: op.name, created_at: op.createdAt, updated_at: op.createdAt });
+    } else if (op.type === "item.create" && !items.some((i) => i.id === op.id)) {
+      items.push({
+        id: op.id,
+        habit_id: op.habitId,
+        user_id: op.userId,
+        name: op.name,
+        finished_on: null,
+        created_at: op.createdAt,
+        updated_at: op.createdAt,
+      });
     }
   }
   return {
     habits: snapshot.habits,
     subtasks: snapshot.subtasks,
     exercises: exercises.sort((a, b) => a.name.localeCompare(b.name)),
+    items,
     entries: [...entries.values()].sort((a, b) => a.date.localeCompare(b.date)),
   };
 }
@@ -166,6 +183,20 @@ export function rewriteExerciseId(queue: StoredOp[], from: string, to: string):
   return changed;
 }
 
+/** A day's items under the server's ids. Two that turn out to be the same become one, with the counts added. */
+export function withServerItems(items: EntryItem[], aliases: Record<string, string>): EntryItem[] {
+  return normalizeItems(items.map((item) => ({ ...item, item_id: aliases[item.item_id] ?? item.item_id })));
+}
+
+/** The server already had this item under another id: point queued entries at it. */
+export function rewriteItemId(queue: StoredOp[], from: string, to: string): StoredOp[] {
+  return queue.flatMap((op): StoredOp[] => {
+    // An op queued by an older build has no items.
+    if (op.type !== "entry.put" || !op.draft.items?.some((item) => item.item_id === from)) return [];
+    return [{ ...op, draft: { ...op.draft, items: withServerItems(op.draft.items, { [from]: to }) } }];
+  });
+}
+
 const CONTENT = ["completed", "completed_subtasks", "note", "photo_paths", "subtask_photos", "amount", "workout", "items"] as const;
 
 /** JSON with object keys sorted, so two equal objects always print the same. */
````

`src/lib/offline/sync.ts`

````diff code
diff --git a/src/lib/offline/sync.ts b/src/lib/offline/sync.ts
index 2e621f5..23df383 100644
--- a/src/lib/offline/sync.ts
+++ b/src/lib/offline/sync.ts
@@ -12,6 +12,7 @@ import {
   photoKey,
   rebaseAfterWrite,
   rewriteExerciseId,
+  rewriteItemId,
   type EntryOp,
   type EntryPutOp,
   type Op,
@@ -258,6 +259,20 @@ export function createSyncEngine(deps: SyncEngineDeps): SyncEngine {
       emit({ type: "changed" });
       return;
     }
+    if (op.type === "item.create") {
+      const saved = await remote.createItem(op.habitId, op.name, op.id, userId);
+      await saveSnapshot((s) => ({
+        ...s,
+        items: s.items.some((i) => i.id === saved.id) ? s.items : [...s.items, saved],
+        itemAliases: saved.id === op.id ? s.itemAliases : { ...s.itemAliases, [op.id]: saved.id },
+      }));
+      await outbox.run(async () => {
+        const ops = await db.listOps(userId);
+        await db.changeOps({ remove: [op.seq], put: saved.id === op.id ? [] : rewriteItemId(ops, op.id, saved.id) });
+      });
+      emit({ type: "changed" });
+      return;
+    }
     if (op.type === "photo.upload") {
       const photo = await db.getPhoto(op.path);
       // A photo removed before it uploaded leaves nothing to send.
@@ -277,6 +292,9 @@ export function createSyncEngine(deps: SyncEngineDeps): SyncEngine {
     if (kind === "habitGone" && isEntryOp(op)) {
       await outbox.run(() => dropEntryOp(op, null));
       emit({ type: "habitDeleted", op });
+    } else if (kind === "habitGone" && op.type === "item.create") {
+      // Its list went with the habit. The entry that names it says so in its own turn.
+      await outbox.run(() => db.changeOps({ remove: [op.seq] }));
     } else if (op.type === "photo.upload") {
       await outbox.run(() => dropUpload(op));
       emit({ type: "photoFailed", op });
````

- [ ] **Step 4: Run every check**

Run: `npm test & npx tsc --noEmit & npm run lint & wait`
Expected: 577 tests pass, no type errors, no lint warnings.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "Keep the list on the server and add names offline" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 4: The switch and the List section in Manage habits

**Files:**
- Create: `src/components/items/ItemListEditor.tsx`, `src/components/items/ItemsContext.tsx`
- Modify: `src/components/HabitTracker.tsx`, `src/components/habits/HabitManager.tsx`, `src/components/habits/ScheduleEditor.tsx`, `src/lib/hooks/useHabitData.ts`

**Interfaces:**
- Consumes: `parseNames`, `sortItems`, `itemUsage`, `countText`, `usesList` (Task 2); the store methods (Task 3)
- Produces, from `useHabitData`: `itemUsage`, `addItem(habitId, name): Promise<HabitItem | null>`, `addItems(habitId, names): Promise<number>`, `renameItem(id, name)`, `finishItem(id, finished)`, `removeItem(id)`
- Produces: `ItemsProvider`, `useItems(): ItemsValue`, `useHabitItems(habitId): HabitItem[]`; `ItemsValue.choose(habit, date)` does nothing until Task 5

- [ ] **Step 1: Write the code**

A context carries the lists, because five components at different depths need them. `HabitTracker` only gains the provider, so most of its diff is indentation. Bulk add stops at the first failure and leaves the rest in the box, so the user sees one message and pastes nothing twice.

`src/components/HabitTracker.tsx`

````diff code
diff --git a/src/components/HabitTracker.tsx b/src/components/HabitTracker.tsx
index 0aff4ef..b8265e5 100644
--- a/src/components/HabitTracker.tsx
+++ b/src/components/HabitTracker.tsx
@@ -9,6 +9,7 @@ import { EntryDialog, type EntryTarget } from "@/components/entries/EntryDialog"
 import { RestTimerPill } from "@/components/entries/RestTimerPill";
 import { EmptyState } from "@/components/habits/EmptyState";
 import { HabitManager } from "@/components/habits/HabitManager";
+import { ItemsProvider, type ItemsValue } from "@/components/items/ItemsContext";
 import { JournalView } from "@/components/journal/JournalView";
 import { LiftsView } from "@/components/lifts/LiftsView";
 import { SignOutDialog } from "@/components/sync/SignOutDialog";
@@ -225,6 +226,21 @@ export function HabitTracker({ user, onSignedOut }: { user: SessionUser; onSigne
     [archiveHabit, data.habits, notify, restoreHabit],
   );
 
+  const { itemsByHabit, itemUsage, addItem, addItems, renameItem, finishItem, removeItem } = data;
+  const lists = useMemo<ItemsValue>(
+    () => ({
+      itemsByHabit,
+      usage: itemUsage,
+      addItem,
+      addItems,
+      renameItem,
+      finishItem,
+      removeItem: (id) => void removeItem(id),
+      choose: () => {},
+    }),
+    [addItem, addItems, finishItem, itemUsage, itemsByHabit, removeItem, renameItem],
+  );
+
   const isDayView = view === "today";
   const isWeekly = view === "weekly";
   // The phone's Grid names the seven days on screen, and its arrows move seven days.
@@ -353,216 +369,218 @@ export function HabitTracker({ user, onSignedOut }: { user: SessionUser; onSigne
   const clearOfTabBar = isPhone ? { paddingBottom: MAIN_PAD_BOTTOM } : undefined;
 
   return (
-    <div className="flex h-dvh flex-col">
-      <CalendarHeader
-        phone={isPhone}
-        view={view}
-        onViewChange={setView}
-        hiddenViews={hiddenViews}
-        periodLabel={periodLabel}
-        showMonthSelector={isGridLike}
-        year={anchorYear}
-        month={anchorMonth}
-        onMonthChange={jumpToMonth}
-        onPrev={() => step(-1)}
-        onNext={() => step(1)}
-        onToday={goToToday}
-        todayLabel="Today"
-        prevLabel={`Previous ${stepUnit}`}
-        nextLabel={`Next ${stepUnit}`}
-        gridMode={view === "grid" ? gridMode : null}
-        onGridModeChange={setGridMode}
-        onManageHabits={() => setManagerOpen(true)}
-        email={user.email}
-        onSignOut={() => void handleSignOut()}
-        syncBadge={<SyncBadge phone={isPhone} onOpen={() => setSyncOpen(true)} />}
-      />
-
-      {isDemoBackend && (
-        <p
-          className={`shrink-0 border-b border-line bg-accent-tint px-4 py-1.5 text-center text-[13px] text-accent-strong sm:px-6 ${
-            isPhone ? "truncate" : ""
-          }`}
-        >
-          {isPhone
-            ? "Demo mode — data stays in this browser."
-            : "Demo mode — data is stored in this browser. Set Supabase env vars to persist to a real account."}
-        </p>
-      )}
-
-      {!online && (
-        <p
-          role="status"
-          className="shrink-0 border-b border-line bg-sunken px-4 py-1.5 text-center text-[13px] text-ink-soft sm:px-6"
-        >
-          {"Offline — changes save on this phone and sync when you're back online."}
-        </p>
-      )}
-
-      <main className="flex-1 overflow-hidden" style={clearOfTabBar}>
-        {data.loading ? (
-          <GridSkeleton />
-        ) : noHabits ? (
-          <div className="h-full overflow-auto quiet-scroll">
-            <EmptyState
-              onAddHabit={() => setManagerOpen(true)}
-              onSeeded={() => void data.reload()}
+    <ItemsProvider value={lists}>
+      <div className="flex h-dvh flex-col">
+        <CalendarHeader
+          phone={isPhone}
+          view={view}
+          onViewChange={setView}
+          hiddenViews={hiddenViews}
+          periodLabel={periodLabel}
+          showMonthSelector={isGridLike}
+          year={anchorYear}
+          month={anchorMonth}
+          onMonthChange={jumpToMonth}
+          onPrev={() => step(-1)}
+          onNext={() => step(1)}
+          onToday={goToToday}
+          todayLabel="Today"
+          prevLabel={`Previous ${stepUnit}`}
+          nextLabel={`Next ${stepUnit}`}
+          gridMode={view === "grid" ? gridMode : null}
+          onGridModeChange={setGridMode}
+          onManageHabits={() => setManagerOpen(true)}
+          email={user.email}
+          onSignOut={() => void handleSignOut()}
+          syncBadge={<SyncBadge phone={isPhone} onOpen={() => setSyncOpen(true)} />}
+        />
+
+        {isDemoBackend && (
+          <p
+            className={`shrink-0 border-b border-line bg-accent-tint px-4 py-1.5 text-center text-[13px] text-accent-strong sm:px-6 ${
+              isPhone ? "truncate" : ""
+            }`}
+          >
+            {isPhone
+              ? "Demo mode — data stays in this browser."
+              : "Demo mode — data is stored in this browser. Set Supabase env vars to persist to a real account."}
+          </p>
+        )}
+
+        {!online && (
+          <p
+            role="status"
+            className="shrink-0 border-b border-line bg-sunken px-4 py-1.5 text-center text-[13px] text-ink-soft sm:px-6"
+          >
+            {"Offline — changes save on this phone and sync when you're back online."}
+          </p>
+        )}
+
+        <main className="flex-1 overflow-hidden" style={clearOfTabBar}>
+          {data.loading ? (
+            <GridSkeleton />
+          ) : noHabits ? (
+            <div className="h-full overflow-auto quiet-scroll">
+              <EmptyState
+                onAddHabit={() => setManagerOpen(true)}
+                onSeeded={() => void data.reload()}
+              />
+            </div>
+          ) : view === "today" ? (
+            <div className="h-full overflow-auto quiet-scroll">
+              <TodayView
+                habits={data.habits}
+                dateISO={dayISO}
+                entryMap={data.entryMap}
+                subtasksByHabit={data.subtasksByHabit}
+                onQuick={handleQuick}
+                onOpen={openCell}
+                onStepDay={stepDay}
+              />
+            </div>
+          ) : isPhoneGrid ? (
+            <PhoneGrid
+              ref={gridApi}
+              habits={data.habits}
+              days={days}
+              entryMap={data.entryMap}
+              subtasksByHabit={data.subtasksByHabit}
+              onOpenCell={openCell}
+              onQuick={handleQuick}
+              onVisibleDateChange={setAnchor}
+              onNeedMore={growRange}
             />
-          </div>
-        ) : view === "today" ? (
-          <div className="h-full overflow-auto quiet-scroll">
-            <TodayView
+          ) : view === "grid" ? (
+            <CalendarGrid
+              ref={gridApi}
               habits={data.habits}
-              dateISO={dayISO}
+              days={days}
               entryMap={data.entryMap}
               subtasksByHabit={data.subtasksByHabit}
+              mode={gridMode}
+              onOpenCell={openCell}
               onQuick={handleQuick}
-              onOpen={openCell}
-              onStepDay={stepDay}
+              onVisibleDateChange={setAnchor}
+              onNeedMore={growRange}
             />
-          </div>
-        ) : isPhoneGrid ? (
-          <PhoneGrid
-            ref={gridApi}
-            habits={data.habits}
-            days={days}
-            entryMap={data.entryMap}
-            subtasksByHabit={data.subtasksByHabit}
-            onOpenCell={openCell}
-            onQuick={handleQuick}
-            onVisibleDateChange={setAnchor}
-            onNeedMore={growRange}
-          />
-        ) : view === "grid" ? (
-          <CalendarGrid
-            ref={gridApi}
-            habits={data.habits}
-            days={days}
-            entryMap={data.entryMap}
-            subtasksByHabit={data.subtasksByHabit}
-            mode={gridMode}
-            onOpenCell={openCell}
-            onQuick={handleQuick}
-            onVisibleDateChange={setAnchor}
-            onNeedMore={growRange}
+          ) : (
+            <div className="h-full overflow-auto quiet-scroll">
+              {view === "journal" ? (
+                <JournalView
+                  habits={data.habits}
+                  entries={data.entryList}
+                  subtasksByHabit={data.subtasksByHabit}
+                  onOpenEntry={openCell}
+                />
+              ) : view === "weekly" ? (
+                <WeeklyView
+                  habits={data.habits}
+                  weekStartISO={weekStartISO}
+                  entryMap={data.entryMap}
+                  subtasksByHabit={data.subtasksByHabit}
+                  onOpenCell={openCell}
+                />
+              ) : view === "lifts" ? (
+                <LiftsView
+                  habits={data.habits}
+                  subtasksByHabit={data.subtasksByHabit}
+                  entries={data.entryList}
+                  exercises={data.exercises}
+                  onRename={data.renameExercise}
+                />
+              ) : (
+                <ConsistencyView
+                  habits={data.habits}
+                  monthDaysISO={monthDaysISO}
+                  entries={data.entryList}
+                  subtasksByHabit={data.subtasksByHabit}
+                  year={anchorYear}
+                  month={anchorMonth}
+                />
+              )}
+            </div>
+          )}
+        </main>
+
+        <RestTimerPill />
+
+        {target && (
+          <EntryDialog
+            key={`${target.habit.id}|${target.date}`}
+            target={target}
+            entry={data.getEntry(target.habit.id, target.date)}
+            subtasks={data.subtasksByHabit[target.habit.id] ?? []}
+            history={data.entryList}
+            exercises={data.exercises}
+            onCreateExercise={data.addExercise}
+            onClose={() => setTarget(null)}
+            onSave={data.saveEntry}
+            onDelete={data.removeEntry}
           />
-        ) : (
-          <div className="h-full overflow-auto quiet-scroll">
-            {view === "journal" ? (
-              <JournalView
-                habits={data.habits}
-                entries={data.entryList}
-                subtasksByHabit={data.subtasksByHabit}
-                onOpenEntry={openCell}
-              />
-            ) : view === "weekly" ? (
-              <WeeklyView
-                habits={data.habits}
-                weekStartISO={weekStartISO}
-                entryMap={data.entryMap}
-                subtasksByHabit={data.subtasksByHabit}
-                onOpenCell={openCell}
-              />
-            ) : view === "lifts" ? (
-              <LiftsView
-                habits={data.habits}
-                subtasksByHabit={data.subtasksByHabit}
-                entries={data.entryList}
-                exercises={data.exercises}
-                onRename={data.renameExercise}
-              />
-            ) : (
-              <ConsistencyView
-                habits={data.habits}
-                monthDaysISO={monthDaysISO}
-                entries={data.entryList}
-                subtasksByHabit={data.subtasksByHabit}
-                year={anchorYear}
-                month={anchorMonth}
-              />
-            )}
-          </div>
         )}
-      </main>
-
-      <RestTimerPill />
-
-      {target && (
-        <EntryDialog
-          key={`${target.habit.id}|${target.date}`}
-          target={target}
-          entry={data.getEntry(target.habit.id, target.date)}
-          subtasks={data.subtasksByHabit[target.habit.id] ?? []}
-          history={data.entryList}
-          exercises={data.exercises}
-          onCreateExercise={data.addExercise}
-          onClose={() => setTarget(null)}
-          onSave={data.saveEntry}
-          onDelete={data.removeEntry}
+
+        <HabitManager
+          open={managerOpen}
+          habits={data.habits}
+          subtasksByHabit={data.subtasksByHabit}
+          onClose={() => setManagerOpen(false)}
+          onAdd={data.addHabit}
+          onRename={data.renameHabit}
+          onRecolor={data.recolorHabit}
+          onUpdateSettings={data.updateHabitSettings}
+          onSetHabitImage={data.setHabitImage}
+          onArchive={(id) => void handleArchive(id)}
+          onRestore={(id) => void restoreHabit(id)}
+          onDelete={data.deleteHabit}
+          onMove={data.moveHabit}
+          onAddSubtask={data.addSubtask}
+          onRenameSubtask={data.renameSubtask}
+          onSetSubtaskImage={data.setSubtaskImage}
+          onDeleteSubtask={data.deleteSubtask}
         />
-      )}
-
-      <HabitManager
-        open={managerOpen}
-        habits={data.habits}
-        subtasksByHabit={data.subtasksByHabit}
-        onClose={() => setManagerOpen(false)}
-        onAdd={data.addHabit}
-        onRename={data.renameHabit}
-        onRecolor={data.recolorHabit}
-        onUpdateSettings={data.updateHabitSettings}
-        onSetHabitImage={data.setHabitImage}
-        onArchive={(id) => void handleArchive(id)}
-        onRestore={(id) => void restoreHabit(id)}
-        onDelete={data.deleteHabit}
-        onMove={data.moveHabit}
-        onAddSubtask={data.addSubtask}
-        onRenameSubtask={data.renameSubtask}
-        onSetSubtaskImage={data.setSubtaskImage}
-        onDeleteSubtask={data.deleteSubtask}
-      />
-
-      <SyncSheet open={syncOpen} onClose={closeSyncSheet} habits={data.habits} onSignIn={onSignedOut} />
-      <SignOutDialog
-        open={signOutAsk}
-        count={unsynced}
-        busy={syncingFirst}
-        // Closing it while "Sync first" runs lets the sync go on, and no sign-out follows.
-        onClose={closeSignOutAsk}
-        onSyncFirst={() => void syncFirst()}
-        onSignOutAnyway={() => {
-          closeSignOutAsk();
-          void signOut();
-        }}
-      />
-
-      {isPhone && (
-        <>
-          <BottomTabBar
-            view={view}
-            hasWorkouts={hasWorkouts}
-            onChange={setView}
-            onMore={() => setMoreOpen(true)}
-          />
-          <MoreSheet
-            open={moreOpen}
-            onClose={closeMore}
-            view={view}
-            onViewChange={setView}
-            hasWorkouts={hasWorkouts}
-            onManageHabits={() => {
-              setMoreOpen(false);
-              setManagerOpen(true);
-            }}
-            email={user.email}
-            onSignOut={() => {
-              // Both sheets sit at the same layer, and the dialog would open under this one.
-              setMoreOpen(false);
-              void handleSignOut();
-            }}
-          />
-        </>
-      )}
-    </div>
+
+        <SyncSheet open={syncOpen} onClose={closeSyncSheet} habits={data.habits} onSignIn={onSignedOut} />
+        <SignOutDialog
+          open={signOutAsk}
+          count={unsynced}
+          busy={syncingFirst}
+          // Closing it while "Sync first" runs lets the sync go on, and no sign-out follows.
+          onClose={closeSignOutAsk}
+          onSyncFirst={() => void syncFirst()}
+          onSignOutAnyway={() => {
+            closeSignOutAsk();
+            void signOut();
+          }}
+        />
+
+        {isPhone && (
+          <>
+            <BottomTabBar
+              view={view}
+              hasWorkouts={hasWorkouts}
+              onChange={setView}
+              onMore={() => setMoreOpen(true)}
+            />
+            <MoreSheet
+              open={moreOpen}
+              onClose={closeMore}
+              view={view}
+              onViewChange={setView}
+              hasWorkouts={hasWorkouts}
+              onManageHabits={() => {
+                setMoreOpen(false);
+                setManagerOpen(true);
+              }}
+              email={user.email}
+              onSignOut={() => {
+                // Both sheets sit at the same layer, and the dialog would open under this one.
+                setMoreOpen(false);
+                void handleSignOut();
+              }}
+            />
+          </>
+        )}
+      </div>
+    </ItemsProvider>
   );
 }
````

`src/components/habits/HabitManager.tsx`

````diff code
diff --git a/src/components/habits/HabitManager.tsx b/src/components/habits/HabitManager.tsx
index b9373b1..6b3c141 100644
--- a/src/components/habits/HabitManager.tsx
+++ b/src/components/habits/HabitManager.tsx
@@ -12,11 +12,13 @@ import {
   PlusIcon,
   TrashIcon,
 } from "@/components/ui/icons";
+import { ItemListEditor } from "@/components/items/ItemListEditor";
 import { DEFAULT_SETTINGS, type Habit, type HabitSettings, type Subtask } from "@/lib/data";
 import { habitColor, nextColorForPosition } from "@/lib/colors";
 import { addDays, formatShortDate, type ISODate } from "@/lib/dates";
 import { useIsPhone } from "@/lib/hooks/useIsPhone";
 import { useOnline } from "@/lib/hooks/useOnline";
+import { usesList } from "@/lib/items";
 import { SHEET_BODY_PAD_BOTTOM } from "@/lib/phoneChrome";
 import { cleanSettings, formatAmount, settingsProblem, weekdaysLabel } from "@/lib/schedule";
 import { ColorPicker } from "./ColorPicker";
@@ -297,6 +299,7 @@ export function HabitManager({
                           onChange={(key) => onRecolor(habit.id, key)}
                           label={`Colour for ${habit.name}`}
                         />
+                        {usesList(habit) && <ItemListEditor habit={habit} />}
                         {/* An amount habit records a number; subtasks would be ignored. */}
                         {habit.tracking !== "amount" && (
                           <SubtaskEditor
@@ -634,7 +637,7 @@ function settingsSummary(habit: Habit, subtaskCount: number): string {
         : habit.tracking === "workout"
           ? "Workout"
           : "Tick";
-  return `${when} · ${what}`;
+  return [when, what, usesList(habit) && "List"].filter(Boolean).join(" · ");
 }
 
 
````

`src/components/habits/ScheduleEditor.tsx`

````diff code
diff --git a/src/components/habits/ScheduleEditor.tsx b/src/components/habits/ScheduleEditor.tsx
index 7ecb103..d954dbc 100644
--- a/src/components/habits/ScheduleEditor.tsx
+++ b/src/components/habits/ScheduleEditor.tsx
@@ -1,5 +1,6 @@
 "use client";
 
+import { SwitchRow } from "@/components/ui/SwitchRow";
 import type { HabitSettings, Schedule, Tracking } from "@/lib/data";
 import { WEEKDAY_LABELS } from "@/lib/dates";
 import { settingsProblem, targetLabel, weekdaysLabel } from "@/lib/schedule";
@@ -167,6 +168,15 @@ export function ScheduleEditor({
         </div>
       )}
 
+      {value.tracking === "amount" && (
+        <SwitchRow
+          label="Pick from a list"
+          hint="Name what you did, e.g. a book or a topic"
+          on={value.has_list}
+          onChange={(has_list) => onChange({ ...value, has_list })}
+        />
+      )}
+
       <p className={`text-[13px] leading-relaxed ${problem ? "text-danger" : "text-muted"}`}>
         {problem ?? scheduleHint(value, hasSubtasks)}
       </p>
````

`src/components/items/ItemListEditor.tsx`

````diff code
diff --git a/src/components/items/ItemListEditor.tsx b/src/components/items/ItemListEditor.tsx
new file mode 100644
index 0000000..4d3ee4d
--- /dev/null
+++ b/src/components/items/ItemListEditor.tsx
@@ -0,0 +1,165 @@
+"use client";
+
+import { useState } from "react";
+import { Button } from "@/components/ui/Button";
+import { TrashIcon } from "@/components/ui/icons";
+import type { Habit, HabitItem } from "@/lib/data";
+import { formatShortDate } from "@/lib/dates";
+import { useIsPhone } from "@/lib/hooks/useIsPhone";
+import { MAX_ITEM_NAME, countText, parseNames, sortItems, type ItemUsage } from "@/lib/items";
+import { useHabitItems, useItems } from "./ItemsContext";
+
+const fieldClass =
+  "w-full rounded-sm border border-line-strong bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent";
+
+/** A habit's books or topics in Manage habits: paste many at once, rename, finish, delete. */
+export function ItemListEditor({ habit }: { habit: Habit }) {
+  const isPhone = useIsPhone();
+  const items = useHabitItems(habit.id);
+  const { usage, addItems } = useItems();
+  const [text, setText] = useState("");
+  const [busy, setBusy] = useState(false);
+  const [message, setMessage] = useState<string | null>(null);
+
+  const submit = async () => {
+    const { names, skipped } = parseNames(text, items);
+    setBusy(true);
+    const added = await addItems(habit.id, names);
+    setBusy(false);
+    // A name that did not save stays in the box, so nothing has to be pasted again.
+    setText(names.slice(added).join("\n"));
+    setMessage([`${added} added`, skipped > 0 && `${skipped} already in the list`].filter(Boolean).join(", ") + ".");
+  };
+
+  const sorted = sortItems(items, usage);
+  const rows = [...sorted.filter((i) => !i.finished_on), ...sorted.filter((i) => i.finished_on)];
+
+  return (
+    <div className="space-y-2">
+      <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">List</p>
+
+      {rows.length > 0 && (
+        <ul className="divide-y divide-line border-y border-line">
+          {rows.map((item) => (
+            <ItemRow key={item.id} item={item} usage={usage.get(item.id)} unit={habit.unit} isPhone={isPhone} />
+          ))}
+        </ul>
+      )}
+
+      <form
+        className="space-y-1.5"
+        onSubmit={(event) => {
+          event.preventDefault();
+          void submit();
+        }}
+      >
+        <textarea
+          className={`${fieldClass} quiet-scroll block resize-y`}
+          rows={3}
+          value={text}
+          placeholder="One name per line"
+          aria-label={`Names to add to ${habit.name}`}
+          onChange={(event) => {
+            setText(event.target.value);
+            setMessage(null);
+          }}
+        />
+        <div className="flex items-center gap-2.5">
+          <Button size={isPhone ? "lg" : "sm"} type="submit" disabled={busy || !text.trim()}>
+            {busy ? "Adding…" : "Add to list"}
+          </Button>
+          <p role="status" className="text-[13px] text-muted">
+            {message}
+          </p>
+        </div>
+      </form>
+    </div>
+  );
+}
+
+function ItemRow({
+  item,
+  usage,
+  unit,
+  isPhone,
+}: {
+  item: HabitItem;
+  usage: ItemUsage | undefined;
+  unit: string | null;
+  isPhone: boolean;
+}) {
+  const { renameItem, finishItem, removeItem } = useItems();
+  const [draft, setDraft] = useState<string | null>(null);
+
+  const commit = () => {
+    const next = draft?.trim();
+    if (next && next !== item.name) renameItem(item.id, next);
+    setDraft(null);
+  };
+
+  const facts = usage
+    ? `${countText(usage.total, unit)} · ${formatShortDate(usage.last)}`
+    : "Not logged yet";
+
+  return (
+    <li className="py-1.5">
+      <div className="flex items-center gap-1.5">
+        {draft !== null ? (
+          <input
+            autoFocus
+            className={fieldClass}
+            value={draft}
+            maxLength={MAX_ITEM_NAME}
+            aria-label={`Rename ${item.name}`}
+            onChange={(event) => setDraft(event.target.value)}
+            onBlur={commit}
+            onKeyDown={(event) => {
+              if (event.key === "Enter") {
+                event.preventDefault();
+                commit();
+              }
+              if (event.key === "Escape") setDraft(null);
+            }}
+          />
+        ) : (
+          <button
+            type="button"
+            onClick={() => setDraft(item.name)}
+            aria-label={`Rename ${item.name}`}
+            className="min-w-0 flex-1 rounded-sm px-1 py-1 text-left transition-colors duration-150 hover:bg-sunken max-md:min-h-11"
+          >
+            <span className={`block truncate text-[14.5px] ${item.finished_on ? "text-muted" : "text-ink"}`}>
+              {item.name}
+            </span>
+            <span className="tabular block truncate text-[12.5px] text-muted">
+              {item.finished_on ? `Finished ${formatShortDate(item.finished_on)} · ${facts}` : facts}
+            </span>
+          </button>
+        )}
+        <Button
+          variant="ghost"
+          size={isPhone ? "lg" : "sm"}
+          aria-label={item.finished_on ? `Reopen ${item.name}` : `Mark ${item.name} finished`}
+          onClick={() => finishItem(item.id, !item.finished_on)}
+        >
+          {item.finished_on ? "Reopen" : "Finished"}
+        </Button>
+        <button
+          type="button"
+          aria-label={`Delete ${item.name}`}
+          disabled={usage !== undefined}
+          onClick={() => removeItem(item.id)}
+          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-[#f7ebe8] hover:text-danger disabled:opacity-30 md:h-8 md:w-8"
+        >
+          <TrashIcon className="h-[15px] w-[15px]" />
+        </button>
+      </div>
+      {usage && (
+        <p className="px-1 text-[12.5px] text-muted">
+          {`Used in ${usage.entries} ${usage.entries === 1 ? "entry" : "entries"}.`}
+          {!item.finished_on && " Mark it finished instead."}
+        </p>
+      )}
+    </li>
+  );
+}
````

`src/components/items/ItemsContext.tsx`

````diff code
diff --git a/src/components/items/ItemsContext.tsx b/src/components/items/ItemsContext.tsx
new file mode 100644
index 0000000..7c02a19
--- /dev/null
+++ b/src/components/items/ItemsContext.tsx
@@ -0,0 +1,42 @@
+"use client";
+
+import { createContext, useContext } from "react";
+import type { Habit, HabitItem } from "@/lib/data";
+import type { ISODate } from "@/lib/dates";
+import type { ItemUsage } from "@/lib/items";
+
+/**
+ * The lists behind amount habits, for whichever part of the app needs them:
+ * the quick controls in three places, the day editor and Manage habits.
+ */
+export type ItemsValue = {
+  itemsByHabit: Record<string, HabitItem[]>;
+  /** By item id. An item nobody logged has no row. */
+  usage: Map<string, ItemUsage>;
+  /** Adds a name while logging; works offline. Null when it failed. */
+  addItem: (habitId: string, name: string) => Promise<HabitItem | null>;
+  /** Adds several names; resolves with how many were saved. */
+  addItems: (habitId: string, names: string[]) => Promise<number>;
+  renameItem: (id: string, name: string) => void;
+  /** Marks a book or topic finished today, or opens it again. */
+  finishItem: (id: string, finished: boolean) => void;
+  removeItem: (id: string) => void;
+  /** Opens the picker for one habit and day. */
+  choose: (habit: Habit, date: ISODate) => void;
+};
+
+const NONE: HabitItem[] = [];
+const ItemsContext = createContext<ItemsValue | null>(null);
+
+export const ItemsProvider = ItemsContext.Provider;
+
+export function useItems(): ItemsValue {
+  const value = useContext(ItemsContext);
+  if (!value) throw new Error("useItems needs an ItemsProvider above it");
+  return value;
+}
+
+/** One habit's list. The same empty array each time, so a memo on it holds. */
+export function useHabitItems(habitId: string): HabitItem[] {
+  return useItems().itemsByHabit[habitId] ?? NONE;
+}
````

`src/lib/hooks/useHabitData.ts`

````diff code
diff --git a/src/lib/hooks/useHabitData.ts b/src/lib/hooks/useHabitData.ts
index 355bf45..be0ee22 100644
--- a/src/lib/hooks/useHabitData.ts
+++ b/src/lib/hooks/useHabitData.ts
@@ -16,6 +16,7 @@ import {
 import { nextColorForPosition } from "@/lib/colors";
 import { today, type ISODate } from "@/lib/dates";
 import { moveHabitInList } from "@/lib/habitOrder";
+import { itemUsage } from "@/lib/items";
 import { createKeyedQueue } from "@/lib/keyedQueue";
 import type { View } from "@/lib/offline/ops";
 import { classifyError } from "@/lib/offline/sync";
@@ -59,6 +60,8 @@ export function useHabitData(userId: string, onError: (message: string) => void)
   // An Undo runs from a toast made renders ago, so it reads the habits here.
   const habitsRef = useRef(habits);
   habitsRef.current = habits;
+  const itemsRef = useRef(items);
+  itemsRef.current = items;
   // Writes to one entry go to the server in the order they were made, and only
   // the newest one may touch the screen when it finishes. Without this, a fast
   // double tap can leave the screen showing a row the database no longer has.
@@ -546,6 +549,82 @@ export function useHabitData(userId: string, onError: (message: string) => void)
     [exercises, onError],
   );
 
+  /** Adds one name to a habit's list. Works offline, like a new exercise. */
+  const addItem = useCallback(
+    async (habitId: string, name: string): Promise<HabitItem | null> => {
+      try {
+        const item = await store.createItem(habitId, name.trim());
+        // A name clash hands back a row the list may already hold.
+        setItems((current) => (current.some((i) => i.id === item.id) ? current : [...current, item]));
+        return item;
+      } catch (error) {
+        onError(errorMessage(error, "Could not add it to the list."));
+        return null;
+      }
+    },
+    [onError],
+  );
+
+  /** One at a time and in order, and it stops at the first failure: one message, not twenty. */
+  const addItems = useCallback(
+    async (habitId: string, names: string[]): Promise<number> => {
+      let added = 0;
+      for (const name of names) {
+        if (!(await addItem(habitId, name))) break;
+        added += 1;
+      }
+      return added;
+    },
+    [addItem],
+  );
+
+  /** Shows the change first, and puts back only this item if the write fails. */
+  const changeListItem = useCallback(
+    async (id: string, change: Partial<HabitItem>, write: () => Promise<void>, fallback: string) => {
+      const before = itemsRef.current.find((i) => i.id === id);
+      if (!before) return;
+      const put = (item: Partial<HabitItem>) =>
+        setItems((current) => current.map((i) => (i.id === id ? { ...i, ...item } : i)));
+      put(change);
+      try {
+        await write();
+      } catch (error) {
+        put({ name: before.name, finished_on: before.finished_on });
+        onError(errorMessage(error, fallback));
+      }
+    },
+    [onError],
+  );
+
+  const renameItem = useCallback(
+    (id: string, name: string) =>
+      void changeListItem(id, { name: name.trim() }, () => store.renameItem(id, name), "Could not rename it."),
+    [changeListItem],
+  );
+
+  const finishItem = useCallback(
+    (id: string, finished: boolean) => {
+      const finished_on = finished ? today() : null;
+      void changeListItem(id, { finished_on }, () => store.setItemFinished(id, finished_on), "Could not update the list.");
+    },
+    [changeListItem],
+  );
+
+  const removeItem = useCallback(
+    async (id: string) => {
+      const before = itemsRef.current.find((i) => i.id === id);
+      if (!before) return;
+      setItems((current) => current.filter((i) => i.id !== id));
+      try {
+        await store.deleteItem(id);
+      } catch (error) {
+        setItems((current) => (current.some((i) => i.id === id) ? current : [...current, before]));
+        onError(errorMessage(error, "Could not delete it from the list."));
+      }
+    },
+    [onError],
+  );
+
   /** itemsByHabit[habitId] — the list of a habit that names what it counts. */
   const itemsByHabit = useMemo(() => {
     const map: Record<string, HabitItem[]> = {};
@@ -554,6 +633,7 @@ export function useHabitData(userId: string, onError: (message: string) => void)
   }, [items]);
 
   const entryList = useMemo(() => Object.values(entries), [entries]);
+  const usage = useMemo(() => itemUsage(entryList), [entryList]);
 
   /** subtasksByHabit[habitId] — ordered, so the grid and dialog agree. */
   const subtasksByHabit = useMemo(() => {
@@ -639,6 +719,12 @@ export function useHabitData(userId: string, onError: (message: string) => void)
     addExercise,
     renameExercise,
     itemsByHabit,
+    itemUsage: usage,
+    addItem,
+    addItems,
+    renameItem,
+    finishItem,
+    removeItem,
     reload,
   };
 }
````

- [ ] **Step 2: Run every check**

Run: `npm test & npx tsc --noEmit & npm run lint & wait`
Expected: 577 tests pass, no type errors, no lint warnings. No new unit tests here: the project has none for components.

- [ ] **Step 3: Look at it in demo mode**

Run: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npx next dev -p 3177`. Create an account and press **Load demo data**. In **Habits**, open the settings line of Read, turn on **Pick from a list** and save.
Expected: a List section. Paste `Dune`, a blank line, `Emma`, `dune`: the message says `2 added, 1 already in the list.` Rename, Finished, Reopen and Delete work. Stop the server.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "Manage a habit's list" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 5: Log from the list with one tap

**Files:**
- Create: `src/components/items/ItemPicker.tsx`, `src/components/items/ItemRows.tsx`, `src/components/items/QuickItems.tsx`
- Modify: `src/components/HabitTracker.tsx`, `src/components/calendar/QuickPopover.tsx`, `src/components/calendar/QuickSheet.tsx`, `src/components/today/TodayView.tsx`

**Interfaces:**
- Consumes: `useItems`, `useHabitItems` (Task 4); `suggestItems`, `searchItems`, `unnamedAmount`, the `item` change (Task 2)
- Produces: `ItemRows({ day, items, compact?, onStep, extra? })`; `QuickItems({ habit, date, entry, onQuick, compact?, onBeforeChoose? })`; `ItemSearch({ habit, onPick })`; `ItemPicker({ habit, date, onPick, onClose })`

- [ ] **Step 1: Write the code**

The popover and the phone sheet close before the picker opens (`onBeforeChoose`), so Escape and taps have one layer to act on. The picker gives the search field the focus on the desktop only: on a phone the keyboard would cover the list. `handleQuick` reads the items through a ref, because the toast can name an item that was added a moment before.

`src/components/HabitTracker.tsx`

````diff code
diff --git a/src/components/HabitTracker.tsx b/src/components/HabitTracker.tsx
index b8265e5..bde6506 100644
--- a/src/components/HabitTracker.tsx
+++ b/src/components/HabitTracker.tsx
@@ -9,6 +9,7 @@ import { EntryDialog, type EntryTarget } from "@/components/entries/EntryDialog"
 import { RestTimerPill } from "@/components/entries/RestTimerPill";
 import { EmptyState } from "@/components/habits/EmptyState";
 import { HabitManager } from "@/components/habits/HabitManager";
+import { ItemPicker } from "@/components/items/ItemPicker";
 import { ItemsProvider, type ItemsValue } from "@/components/items/ItemsContext";
 import { JournalView } from "@/components/journal/JournalView";
 import { LiftsView } from "@/components/lifts/LiftsView";
@@ -22,7 +23,7 @@ import { useToast } from "@/components/ui/Toast";
 import { VIEWS, type ViewKey } from "@/components/ui/ViewSwitcher";
 import { TodayView } from "@/components/today/TodayView";
 import { WeeklyView } from "@/components/weekly/WeeklyView";
-import { isDemoBackend, offlineStore, store, type Habit, type SessionUser } from "@/lib/data";
+import { isDemoBackend, offlineStore, store, type Habit, type HabitItem, type SessionUser } from "@/lib/data";
 import { stepTarget } from "@/lib/dayStrip";
 import {
   addDays,
@@ -192,7 +193,10 @@ export function HabitTracker({ user, onSignedOut }: { user: SessionUser; onSigne
   // Each Undo restores the entry as it was before its own tap, so an older Undo
   // would also wipe later taps on the same day. Keep one Undo toast per day.
   const undoToasts = useRef(new Map<string, number>());
-  const { quickSave, restoreEntry, subtasksByHabit } = data;
+  const { itemsByHabit, quickSave, restoreEntry, subtasksByHabit } = data;
+  // A toast may name an item added a moment ago, after this callback was made.
+  const itemsRef = useRef(itemsByHabit);
+  itemsRef.current = itemsByHabit;
   const handleQuick = useCallback(
     async (habit: Habit, date: ISODate, change: QuickChange) => {
       // A buzz the moment a finger ticks. An amount saves after a typing pause,
@@ -200,7 +204,7 @@ export function HabitTracker({ user, onSignedOut }: { user: SessionUser; onSigne
       if (change.kind !== "amount") haptic("tick");
       const { ok, previous } = await quickSave(habit, date, change);
       if (!ok) return;
-      const message = describeQuick(habit, previous, subtasksByHabit[habit.id] ?? [], change);
+      const message = describeQuick(habit, previous, subtasksByHabit[habit.id] ?? [], change, itemsRef.current[habit.id]);
       const slot = `${habit.id}:${date}`;
       const older = undoToasts.current.get(slot);
       if (older !== undefined) dismiss(older);
@@ -226,7 +230,17 @@ export function HabitTracker({ user, onSignedOut }: { user: SessionUser; onSigne
     [archiveHabit, data.habits, notify, restoreHabit],
   );
 
-  const { itemsByHabit, itemUsage, addItem, addItems, renameItem, finishItem, removeItem } = data;
+  // The picker for a quick log. The day editor shows the same search inline.
+  const [picking, setPicking] = useState<{ habit: Habit; date: ISODate } | null>(null);
+  const closePicker = useCallback(() => setPicking(null), []);
+  const choose = useCallback((habit: Habit, date: ISODate) => setPicking({ habit, date }), []);
+  const pickItem = (item: HabitItem) => {
+    if (!picking) return;
+    setPicking(null);
+    void handleQuick(picking.habit, picking.date, { kind: "item", id: item.id, delta: 1 });
+  };
+
+  const { itemUsage, addItem, addItems, renameItem, finishItem, removeItem } = data;
   const lists = useMemo<ItemsValue>(
     () => ({
       itemsByHabit,
@@ -236,9 +250,9 @@ export function HabitTracker({ user, onSignedOut }: { user: SessionUser; onSigne
       renameItem,
       finishItem,
       removeItem: (id) => void removeItem(id),
-      choose: () => {},
+      choose,
     }),
-    [addItem, addItems, finishItem, itemUsage, itemsByHabit, removeItem, renameItem],
+    [addItem, addItems, choose, finishItem, itemUsage, itemsByHabit, removeItem, renameItem],
   );
 
   const isDayView = view === "today";
@@ -519,6 +533,10 @@ export function HabitTracker({ user, onSignedOut }: { user: SessionUser; onSigne
           />
         )}
 
+        {picking && (
+          <ItemPicker habit={picking.habit} date={picking.date} onPick={pickItem} onClose={closePicker} />
+        )}
+
         <HabitManager
           open={managerOpen}
           habits={data.habits}
````

`src/components/calendar/QuickPopover.tsx`

````diff code
diff --git a/src/components/calendar/QuickPopover.tsx b/src/components/calendar/QuickPopover.tsx
index 2cdc009..7fb943c 100644
--- a/src/components/calendar/QuickPopover.tsx
+++ b/src/components/calendar/QuickPopover.tsx
@@ -2,10 +2,12 @@
 
 import { useEffect, useLayoutEffect, useRef, useState } from "react";
 import { QuickAmount, QuickChip, amountUnit } from "@/components/entries/QuickControls";
+import { QuickItems } from "@/components/items/QuickItems";
 import { ChevronRightIcon } from "@/components/ui/icons";
 import type { Habit, HabitEntry, Subtask } from "@/lib/data";
 import { habitColor } from "@/lib/colors";
 import { formatShortDate, type ISODate } from "@/lib/dates";
+import { usesList } from "@/lib/items";
 import type { QuickChange } from "@/lib/quick";
 
 const GAP = 6;
@@ -99,7 +101,9 @@ export function QuickPopover({
         <p className="shrink-0 text-[12.5px] text-muted">{formatShortDate(date)}</p>
       </div>
 
-      {habit.tracking === "amount" ? (
+      {usesList(habit) ? (
+        <QuickItems habit={habit} date={date} entry={entry} onQuick={onQuick} compact onBeforeChoose={onClose} />
+      ) : habit.tracking === "amount" ? (
         <QuickAmount
           habit={habit}
           date={date}
````

`src/components/calendar/QuickSheet.tsx`

````diff code
diff --git a/src/components/calendar/QuickSheet.tsx b/src/components/calendar/QuickSheet.tsx
index 9ffb36e..b408359 100644
--- a/src/components/calendar/QuickSheet.tsx
+++ b/src/components/calendar/QuickSheet.tsx
@@ -3,11 +3,13 @@
 import { useId, useRef } from "react";
 import { QuickAmount, QuickChip, amountUnit } from "@/components/entries/QuickControls";
 import { HabitBadge } from "@/components/habits/HabitBadge";
+import { QuickItems } from "@/components/items/QuickItems";
 import { ChevronRightIcon, CloseIcon } from "@/components/ui/icons";
 import { Modal } from "@/components/ui/Modal";
 import type { Habit, HabitEntry, Subtask } from "@/lib/data";
 import { habitColor } from "@/lib/colors";
 import { formatLongDate, type ISODate } from "@/lib/dates";
+import { usesList } from "@/lib/items";
 import type { QuickChange } from "@/lib/quick";
 
 /**
@@ -65,7 +67,9 @@ export function QuickSheet({
             </button>
           </div>
 
-          {habit.tracking === "amount" ? (
+          {usesList(habit) ? (
+            <QuickItems habit={habit} date={date} entry={entry} onQuick={onQuick} onBeforeChoose={onClose} />
+          ) : habit.tracking === "amount" ? (
             <QuickAmount
               habit={habit}
               date={date}
````

`src/components/items/ItemPicker.tsx`

````diff code
diff --git a/src/components/items/ItemPicker.tsx b/src/components/items/ItemPicker.tsx
new file mode 100644
index 0000000..f741ea6
--- /dev/null
+++ b/src/components/items/ItemPicker.tsx
@@ -0,0 +1,158 @@
+"use client";
+
+import { useId, useState } from "react";
+import { CheckIcon, ChevronRightIcon, CloseIcon, PlusIcon } from "@/components/ui/icons";
+import { Modal } from "@/components/ui/Modal";
+import type { Habit, HabitItem } from "@/lib/data";
+import { formatLongDate, formatShortDate, type ISODate } from "@/lib/dates";
+import { useIsPhone } from "@/lib/hooks/useIsPhone";
+import { MAX_ITEM_NAME, countText, searchItems } from "@/lib/items";
+import { useHabitItems, useItems } from "./ItemsContext";
+
+const ROW =
+  "flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors duration-150 hover:bg-sunken";
+
+/**
+ * Search a habit's list, pick a name, or add the one typed. The picker sheet
+ * and the day editor both show it.
+ */
+export function ItemSearch({ habit, onPick }: { habit: Habit; onPick: (item: HabitItem) => void }) {
+  const items = useHabitItems(habit.id);
+  const { usage, addItem } = useItems();
+  // On a phone the keyboard would cover the list, so the field waits for a tap there.
+  const isPhone = useIsPhone();
+  const [query, setQuery] = useState("");
+  const [showFinished, setShowFinished] = useState(false);
+  const [busy, setBusy] = useState(false);
+  const { open, finished, add } = searchItems(items, usage, query);
+  // A search opens the fold: a match must not hide in it.
+  const unfolded = showFinished || query.trim() !== "";
+
+  const addTyped = async () => {
+    if (!add || busy) return;
+    setBusy(true);
+    const item = await addItem(habit.id, add);
+    setBusy(false);
+    if (item) onPick(item);
+  };
+
+  const row = (item: HabitItem) => {
+    const used = usage.get(item.id);
+    return (
+      <li key={item.id}>
+        <button type="button" className={ROW} onClick={() => onPick(item)}>
+          <span className="flex min-w-0 items-center gap-1.5 text-[15px] text-ink">
+            {item.finished_on && <CheckIcon className="h-[14px] w-[14px] shrink-0 text-muted" />}
+            <span className="truncate">{item.name}</span>
+          </span>
+          {used && (
+            <span className="tabular shrink-0 text-[13px] text-muted">
+              {countText(used.total, habit.unit)} · {formatShortDate(used.last)}
+            </span>
+          )}
+        </button>
+      </li>
+    );
+  };
+
+  return (
+    <div>
+      <input
+        type="text"
+        data-autofocus={isPhone ? undefined : ""}
+        value={query}
+        maxLength={MAX_ITEM_NAME}
+        placeholder="Search, or type a new name"
+        aria-label={`Search the ${habit.name} list`}
+        onChange={(event) => setQuery(event.target.value)}
+        onKeyDown={(event) => {
+          // Cmd/Ctrl+Enter saves the day editor around this.
+          if (event.key !== "Enter" || event.metaKey || event.ctrlKey || event.nativeEvent.isComposing) return;
+          event.preventDefault();
+          if (add) void addTyped();
+          else if (query.trim()) {
+            const first = open[0] ?? finished[0];
+            if (first) onPick(first);
+          }
+        }}
+        className="h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-[16px] text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent"
+      />
+
+      <ul className="mt-2 divide-y divide-line">
+        {add && (
+          <li>
+            <button type="button" className={ROW} disabled={busy} onClick={() => void addTyped()}>
+              <span className="flex min-w-0 items-center gap-1.5 text-[15px] font-medium text-accent-strong">
+                <PlusIcon className="h-[15px] w-[15px] shrink-0" />
+                <span className="truncate">Add “{add}”</span>
+              </span>
+            </button>
+          </li>
+        )}
+        {open.map(row)}
+      </ul>
+
+      {items.length === 0 && !add && (
+        <p className="px-3 py-4 text-[14.5px] text-muted">Type a name to add your first one.</p>
+      )}
+
+      {finished.length > 0 && (
+        <section className="mt-3">
+          <button
+            type="button"
+            aria-expanded={unfolded}
+            onClick={() => setShowFinished((value) => !value)}
+            className="flex min-h-11 items-center gap-1 px-3 text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted transition-colors duration-150 hover:text-ink"
+          >
+            Finished ({finished.length})
+            <ChevronRightIcon
+              className={`h-[14px] w-[14px] transition-transform duration-150 ${unfolded ? "rotate-90" : ""}`}
+            />
+          </button>
+          {unfolded && <ul className="divide-y divide-line">{finished.map(row)}</ul>}
+        </section>
+      )}
+    </div>
+  );
+}
+
+/** The search in its own sheet, for a quick log. A pick logs one and closes it. Pass a stable `onClose`. */
+export function ItemPicker({
+  habit,
+  date,
+  onPick,
+  onClose,
+}: {
+  habit: Habit;
+  date: ISODate;
+  onPick: (item: HabitItem) => void;
+  onClose: () => void;
+}) {
+  const titleId = useId();
+
+  return (
+    <Modal open onClose={onClose} labelledBy={titleId}>
+      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2">
+        <div className="min-w-0">
+          <h2 id={titleId} className="truncate text-[17px] font-semibold tracking-[-0.015em] text-ink">
+            {habit.name}
+          </h2>
+          <p className="text-[13.5px] text-muted">{formatLongDate(date)}</p>
+        </div>
+        <button
+          type="button"
+          onClick={onClose}
+          aria-label="Close the list"
+          className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
+        >
+          <CloseIcon className="h-[18px] w-[18px]" />
+        </button>
+      </div>
+      <div className="px-4 pb-safe">
+        <div className="py-4">
+          <ItemSearch habit={habit} onPick={onPick} />
+        </div>
+      </div>
+    </Modal>
+  );
+}
````

`src/components/items/ItemRows.tsx`

````diff code
diff --git a/src/components/items/ItemRows.tsx b/src/components/items/ItemRows.tsx
new file mode 100644
index 0000000..dabb2f3
--- /dev/null
+++ b/src/components/items/ItemRows.tsx
@@ -0,0 +1,63 @@
+"use client";
+
+import type { ReactNode } from "react";
+import { MinusIcon, PlusIcon } from "@/components/ui/icons";
+import type { HabitItem } from "@/lib/data";
+import { UNNAMED, itemName, unnamedAmount, type DayItems } from "@/lib/items";
+import { formatAmount } from "@/lib/schedule";
+
+/** What one day logged: a row per book or topic, with − count +, then the part with no name. */
+export function ItemRows({
+  day,
+  items,
+  compact = false,
+  onStep,
+  extra,
+}: {
+  day: DayItems;
+  items: HabitItem[];
+  compact?: boolean;
+  /** `id` is null for the part with no name. */
+  onStep: (id: string | null, delta: 1 | -1) => void;
+  /** More about one item, under its row: the day editor puts Finished here. */
+  extra?: (id: string) => ReactNode;
+}) {
+  const rest = unnamedAmount(day);
+  if (day.items.length === 0 && rest === 0) return null;
+
+  const button = `flex shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink ${
+    compact ? "h-8 w-8" : "h-11 w-11"
+  }`;
+  const icon = compact ? "h-[15px] w-[15px]" : "h-[18px] w-[18px]";
+
+  const row = (id: string | null, name: string, count: number) => (
+    <li key={id ?? "unnamed"}>
+      <div className="flex items-center gap-2">
+        <span className={`min-w-0 flex-1 truncate ${compact ? "text-[13.5px]" : "text-[14.5px]"} ${id ? "text-ink" : "text-muted"}`} title={name}>
+          {name}
+        </span>
+        <button type="button" className={button} aria-label={`One less: ${name}`} onClick={() => onStep(id, -1)}>
+          <MinusIcon className={icon} />
+        </button>
+        <span className="tabular min-w-[24px] text-center text-[14.5px] font-medium text-ink">{formatAmount(count)}</span>
+        {/* The part with no name can only go down: new amounts have a name. */}
+        <button
+          type="button"
+          className={`${button} ${id ? "" : "invisible"}`}
+          aria-label={`One more: ${name}`}
+          onClick={() => onStep(id, 1)}
+        >
+          <PlusIcon className={icon} />
+        </button>
+      </div>
+      {id && extra?.(id)}
+    </li>
+  );
+
+  return (
+    <ul className="w-full space-y-1.5">
+      {day.items.map(({ item_id, count }) => row(item_id, itemName(items, item_id), count))}
+      {rest > 0 && row(null, UNNAMED, rest)}
+    </ul>
+  );
+}
````

`src/components/items/QuickItems.tsx`

````diff code
diff --git a/src/components/items/QuickItems.tsx b/src/components/items/QuickItems.tsx
new file mode 100644
index 0000000..7111b2b
--- /dev/null
+++ b/src/components/items/QuickItems.tsx
@@ -0,0 +1,75 @@
+"use client";
+
+import { PlusIcon } from "@/components/ui/icons";
+import type { Habit, HabitEntry } from "@/lib/data";
+import { habitColor } from "@/lib/colors";
+import type { ISODate } from "@/lib/dates";
+import { suggestItems } from "@/lib/items";
+import type { QuickChange } from "@/lib/quick";
+import { ItemRows } from "./ItemRows";
+import { useHabitItems, useItems } from "./ItemsContext";
+
+const chip =
+  "inline-flex min-h-[36px] max-w-full items-center gap-1 rounded-full border bg-surface px-3 text-[13.5px] font-medium transition-colors duration-150 hover:bg-sunken max-md:min-h-11";
+
+/**
+ * The quick controls of a habit with a list: what the day has so far, one tap
+ * for the likely next book or topic, and the picker for the rest.
+ */
+export function QuickItems({
+  habit,
+  date,
+  entry,
+  onQuick,
+  compact,
+  onBeforeChoose,
+}: {
+  habit: Habit;
+  date: ISODate;
+  entry: HabitEntry | undefined;
+  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
+  compact?: boolean;
+  /** The popover and the phone sheet close here, so the picker is the only layer. */
+  onBeforeChoose?: () => void;
+}) {
+  const items = useHabitItems(habit.id);
+  const { usage, choose } = useItems();
+  const day = { amount: entry?.amount ?? null, items: entry?.items ?? [] };
+  const color = habitColor(habit.color);
+
+  return (
+    <div className="space-y-2">
+      <ItemRows
+        day={day}
+        items={items}
+        compact={compact}
+        onStep={(id, delta) => onQuick(habit, date, { kind: "item", id, delta })}
+      />
+      <div className="flex flex-wrap gap-1.5">
+        {suggestItems(items, day.items, usage).map((item) => (
+          <button
+            key={item.id}
+            type="button"
+            aria-label={`Log ${item.name}`}
+            onClick={() => onQuick(habit, date, { kind: "item", id: item.id, delta: 1 })}
+            className={`${chip} border-line-strong text-ink-soft`}
+          >
+            <PlusIcon className="h-[14px] w-[14px] shrink-0" style={{ color }} />
+            <span className="truncate">{item.name}</span>
+          </button>
+        ))}
+        <button
+          type="button"
+          aria-haspopup="dialog"
+          onClick={() => {
+            onBeforeChoose?.();
+            choose(habit, date);
+          }}
+          className={`${chip} border-transparent text-accent-strong`}
+        >
+          Choose…
+        </button>
+      </div>
+    </div>
+  );
+}
````

`src/components/today/TodayView.tsx`

````diff code
diff --git a/src/components/today/TodayView.tsx b/src/components/today/TodayView.tsx
index b57a685..2a72505 100644
--- a/src/components/today/TodayView.tsx
+++ b/src/components/today/TodayView.tsx
@@ -2,6 +2,7 @@
 
 import { useMemo, useRef, useState } from "react";
 import { QuickAmount, QuickChip, amountUnit } from "@/components/entries/QuickControls";
+import { QuickItems } from "@/components/items/QuickItems";
 import { InstallBanner } from "@/components/pwa/InstallBanner";
 import { CheckIcon, ChevronRightIcon } from "@/components/ui/icons";
 import type { Habit, HabitEntry, Subtask } from "@/lib/data";
@@ -9,6 +10,7 @@ import { habitColor } from "@/lib/colors";
 import { formatWeekRange, today, weekStart, weekdayShort, type ISODate } from "@/lib/dates";
 import { useIsPhone } from "@/lib/hooks/useIsPhone";
 import { useSwipe } from "@/lib/hooks/useSwipe";
+import { usesList } from "@/lib/items";
 import type { QuickChange } from "@/lib/quick";
 import {
   dayProgressFor,
@@ -244,15 +246,19 @@ function DayCard({
 
       {amount && (
         <div className="mt-2.5 pl-14" onClick={keepTap} data-no-swipe>
-          <QuickAmount
-            key={dateISO}
-            habit={habit}
-            date={dateISO}
-            entry={entry}
-            unit={amountUnit(habit)}
-            onQuick={onQuick}
-            flushRef={flushAmount}
-          />
+          {usesList(habit) ? (
+            <QuickItems habit={habit} date={dateISO} entry={entry} onQuick={onQuick} />
+          ) : (
+            <QuickAmount
+              key={dateISO}
+              habit={habit}
+              date={dateISO}
+              entry={entry}
+              unit={amountUnit(habit)}
+              onQuick={onQuick}
+              flushRef={flushAmount}
+            />
+          )}
         </div>
       )}
       {chips && (
@@ -341,7 +347,11 @@ function WeekCard({
       </div>
 
       <div className="mt-3 flex flex-wrap items-center gap-1.5" data-no-swipe>
-        {amount ? (
+        {usesList(habit) ? (
+          <div className="w-full" onClick={keepTap}>
+            <QuickItems habit={habit} date={dateISO} entry={entry} onQuick={onQuick} />
+          </div>
+        ) : amount ? (
           <div onClick={keepTap}>
             <QuickAmount
               key={dateISO}
````

- [ ] **Step 2: Run every check**

Run: `npm test & npx tsc --noEmit & npm run lint & wait`
Expected: 577 tests pass, no type errors, no lint warnings. No new unit tests here: the project has none for components.

- [ ] **Step 3: Look at it in demo mode**

Start the server as in Task 4, with a list on Read.
Expected: the Read card on Today shows up to three `+ name` chips and **Choose…**. A chip logs 1 and shows a toast with Undo. **Choose…** opens the picker, also from the grid popover, and on a 390 px wide screen from the phone sheet. Stop the server.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "Log a book or a topic with one tap" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 6: The day editor

**Files:**
- Modify: `src/components/entries/EntryDialog.tsx`

**Interfaces:**
- Consumes: `ItemRows`, `ItemSearch` (Task 5); `changeItem`, `changeUnnamed` (Task 2); `finishItem` (Task 4)

- [ ] **Step 1: Write the code**

The search opens inside the editor, not in a second sheet: two sheets would both close on one Escape. Counts wait for **Save**. Finished is habit setup, so it saves at once and needs a connection.

`src/components/entries/EntryDialog.tsx`

````diff code
diff --git a/src/components/entries/EntryDialog.tsx b/src/components/entries/EntryDialog.tsx
index 7287ca7..55846fd 100644
--- a/src/components/entries/EntryDialog.tsx
+++ b/src/components/entries/EntryDialog.tsx
@@ -8,18 +8,24 @@ import { useToast } from "@/components/ui/Toast";
 import {
   store,
   type EntryDraft,
+  type EntryItem,
   type Exercise,
   type Habit,
   type HabitEntry,
   type Subtask,
   type SubtaskPhotos,
 } from "@/lib/data";
+import { ItemRows } from "@/components/items/ItemRows";
+import { ItemSearch } from "@/components/items/ItemPicker";
+import { useHabitItems, useItems } from "@/components/items/ItemsContext";
 import { HabitBadge } from "@/components/habits/HabitBadge";
 import { EntryPhoto } from "@/components/entries/EntryPhoto";
 import { Lightbox } from "@/components/ui/Lightbox";
 import { habitColor } from "@/lib/colors";
 import { formatLongDate, type ISODate } from "@/lib/dates";
 import { useIsPhone } from "@/lib/hooks/useIsPhone";
+import { useOnline } from "@/lib/hooks/useOnline";
+import { changeItem, changeUnnamed, usesList, type DayItems } from "@/lib/items";
 import { SHEET_BODY_PAD_BOTTOM } from "@/lib/phoneChrome";
 import { formatAmount, isWeekly, storedCompleted } from "@/lib/schedule";
 import { AmountInput } from "./AmountInput";
@@ -78,6 +84,11 @@ export function EntryDialog({
   });
   const [note, setNote] = useState(entry?.note ?? "");
   const [amount, setAmount] = useState(entry?.amount ?? 0);
+  const [dayItems, setDayItems] = useState<EntryItem[]>(entry?.items ?? []);
+  const [choosing, setChoosing] = useState(false);
+  const listItems = useHabitItems(target.habit.id);
+  const { finishItem } = useItems();
+  const online = useOnline();
   const [photos, setPhotos] = useState<string[]>(entry?.photo_paths ?? []);
   const [subtaskPhotos, setSubtaskPhotos] = useState<SubtaskPhotos>(() => {
     const live = new Set(subtasks.map((s) => s.id));
@@ -149,6 +160,11 @@ export function EntryDialog({
   const color = habitColor(habit.color);
   const hasSubtasks = subtasks.length > 0;
   const isAmount = habit.tracking === "amount";
+  const isList = usesList(habit);
+  const applyDay = (next: DayItems) => {
+    setAmount(next.amount ?? 0);
+    setDayItems(next.items);
+  };
   const goal = [formatAmount(habit.target ?? 1), habit.unit].filter(Boolean).join(" ");
   const doneCount = doneSubtasks.length;
   const allDone = hasSubtasks && doneCount === subtasks.length;
@@ -250,7 +266,8 @@ export function EntryDialog({
       subtask_photos: keptSubtaskPhotos,
       amount: savedAmount,
       workout: savedWorkout,
-      items: entry?.items ?? [],
+      // Nothing logged means nothing to name. Otherwise the names stay, also while the list is off.
+      items: isAmount && savedAmount === null ? [] : dayItems,
     });
     setSaving(false);
     if (!ok) return;
@@ -357,12 +374,59 @@ export function EntryDialog({
                   </p>
                 )}
               </div>
-              <AmountInput
-                value={amount}
-                onChange={setAmount}
-                unit={habit.unit}
-                label={`${habit.name} amount`}
-              />
+              {isList ? (
+                <>
+                  <ItemRows
+                    day={{ amount, items: dayItems }}
+                    items={listItems}
+                    onStep={(id, delta) =>
+                      applyDay(
+                        id === null
+                          ? changeUnnamed({ amount, items: dayItems }, delta)
+                          : changeItem({ amount, items: dayItems }, id, delta),
+                      )
+                    }
+                    extra={(id) => {
+                      const item = listItems.find((i) => i.id === id);
+                      return item ? (
+                        <label className="flex w-fit items-center gap-2 text-[13.5px] text-muted max-md:min-h-11">
+                          <input
+                            type="checkbox"
+                            checked={item.finished_on !== null}
+                            disabled={!online}
+                            onChange={(event) => finishItem(id, event.target.checked)}
+                            className="h-[16px] w-[16px]"
+                            style={{ accentColor: color }}
+                          />
+                          {online ? "Finished" : "Finished (needs a connection)"}
+                        </label>
+                      ) : null;
+                    }}
+                  />
+                  {choosing ? (
+                    <div className="rounded-sm border border-line p-2.5">
+                      <ItemSearch
+                        habit={habit}
+                        onPick={(item) => {
+                          setChoosing(false);
+                          applyDay(changeItem({ amount, items: dayItems }, item.id, 1));
+                        }}
+                      />
+                    </div>
+                  ) : (
+                    <Button size={isPhone ? "lg" : "md"} onClick={() => setChoosing(true)}>
+                      Choose…
+                    </Button>
+                  )}
+                </>
+              ) : (
+                <AmountInput
+                  value={amount}
+                  onChange={setAmount}
+                  unit={habit.unit}
+                  label={`${habit.name} amount`}
+                />
+              )}
               <p className="text-[13.5px] text-muted">
                 {isWeekly(habit)
                   ? "Adds to this week's total."
````

- [ ] **Step 2: Run every check**

Run: `npm test & npx tsc --noEmit & npm run lint & wait`
Expected: 577 tests pass, no type errors, no lint warnings. No new unit tests here: the project has none for components.

- [ ] **Step 3: Look at it in demo mode**

Start the server as in Task 4, with a list on Read. Open a day of Read.
Expected: one row per book, a **Finished** box under each, and a `No name` row on days logged before the list. **Choose…** opens the search in place, and a pick does not close the editor. Nothing changes on Today until **Save**. Stop the server.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "Pick from the list in the day editor" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 7: Names in the Journal and the grid

**Files:**
- Modify: `src/components/calendar/CalendarGrid.tsx`, `src/components/calendar/HabitCell.tsx`, `src/components/calendar/PhoneGrid.tsx`, `src/components/journal/JournalView.tsx`, `src/components/weekly/WeeklyView.tsx`, `src/lib/items.ts`
- Test: `src/lib/items.test.ts`

**Interfaces:**
- Consumes: `itemLines`, `itemName`, `usesList` (Task 2); `useItems` (Task 4)
- Produces: `itemNames(habit, entry, items): string | undefined`; `JournalEntry.itemLines: string[]`

- [ ] **Step 1: Write the failing tests**

`src/lib/items.test.ts`

````diff tests
diff --git a/src/lib/items.test.ts b/src/lib/items.test.ts
index c451925..02017e8 100644
--- a/src/lib/items.test.ts
+++ b/src/lib/items.test.ts
@@ -4,6 +4,7 @@ import {
   changeItem,
   changeUnnamed,
   itemLines,
+  itemNames,
   itemUsage,
   parseNames,
   searchItems,
@@ -123,6 +124,12 @@ describe("itemLines", () => {
     expect(itemLines(reading, entry, list)).toEqual(["Atomic Habits · 2 chapters", "Removed item · 1 chapters", "No name · 1 chapters"]);
   });
 
+  it("joins the names alone for a grid cell", () => {
+    const entry = makeEntry("reading", "2026-12-20", { amount: 3, items: [{ item_id: "a", count: 2 }, { item_id: "b", count: 1 }] });
+    expect(itemNames(reading, entry, list)).toBe("Atomic Habits, Deep Work");
+    expect(itemNames(reading, makeEntry("reading", "2026-12-20", { amount: 2 }), list)).toBeUndefined();
+  });
+
   it("writes nothing for a plain amount, or while the list is off", () => {
     expect(itemLines(reading, makeEntry("reading", "2026-12-20", { amount: 2 }), list)).toEqual([]);
     const entry = makeEntry("reading", "2026-12-20", { amount: 1, items: [{ item_id: "a", count: 1 }] });
````

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/items.test.ts`
Expected: 1 failed: `itemNames is not a function`.

- [ ] **Step 3: Write the code**

The Journal used to leave out a day below its target that had no note. With a list, that day says which book it was, so it gets a card. `HabitCell` gets the names as one string, because an array would be new on each render and break its memo.

`src/components/calendar/CalendarGrid.tsx`

````diff code
diff --git a/src/components/calendar/CalendarGrid.tsx b/src/components/calendar/CalendarGrid.tsx
index 766d073..33792cb 100644
--- a/src/components/calendar/CalendarGrid.tsx
+++ b/src/components/calendar/CalendarGrid.tsx
@@ -2,9 +2,11 @@
 
 import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
 import type { Habit, Subtask } from "@/lib/data";
+import { useItems } from "@/components/items/ItemsContext";
 import { HabitBadge } from "@/components/habits/HabitBadge";
 import { useDayScroller, type GridApi } from "@/lib/hooks/useDayScroller";
 import type { EntryMap } from "@/lib/hooks/useHabitData";
+import { itemNames } from "@/lib/items";
 import type { QuickChange } from "@/lib/quick";
 import { QuickPopover } from "./QuickPopover";
 import {
@@ -71,6 +73,7 @@ export const CalendarGrid = forwardRef<GridApi, Props>(function CalendarGrid(
   apiRef,
 ) {
   const todayISO = today();
+  const { itemsByHabit } = useItems();
   const minDayCol = DAY_COL[mode];
   // A row shows while the leftmost day on screen is active. Activity only ever
   // ends, so if that day is not active, no day to its right is.
@@ -361,6 +364,7 @@ export const CalendarGrid = forwardRef<GridApi, Props>(function CalendarGrid(
                   isFuture={date > todayISO}
                   isWeekend={isWeekend(date)}
                   offDay={isOffDay(habit, date)}
+                  itemNames={itemNames(habit, entryMap[habit.id]?.[date], itemsByHabit[habit.id])}
                   weekResult={weekInfo.pills[habit.id]?.[date] ?? null}
                   onOpen={onOpenCell}
                   onActivate={onActivate}
````

`src/components/calendar/HabitCell.tsx`

````diff code
diff --git a/src/components/calendar/HabitCell.tsx b/src/components/calendar/HabitCell.tsx
index aaee4d1..91739a6 100644
--- a/src/components/calendar/HabitCell.tsx
+++ b/src/components/calendar/HabitCell.tsx
@@ -31,6 +31,8 @@ type Props = {
   isWeekend: boolean;
   /** A weekday habit on a day it isn't scheduled for. */
   offDay: boolean;
+  /** The books or topics of the day in one string, for a screen reader. A string, so the memo on this cell holds. */
+  itemNames?: string;
   /** Set only on the Sunday cell of a weekly habit for a week that has started. */
   weekResult: DayProgress | null;
   onOpen: (habitId: string, date: ISODate) => void;
@@ -41,10 +43,17 @@ type Props = {
 };
 
 /** What a screen reader hears about the day, in the habit's own terms. */
-function describe(habit: Habit, cell: CellState, entry: HabitEntry | undefined, subtasks: Subtask[]): string {
+function describe(
+  habit: Habit,
+  cell: CellState,
+  entry: HabitEntry | undefined,
+  subtasks: Subtask[],
+  itemNames?: string,
+): string {
   const amount = entry?.amount ?? 0;
   if (habit.tracking === "amount" && amount > 0) {
-    const logged = [formatAmount(amount), habit.unit].filter(Boolean).join(" ");
+    const count = [formatAmount(amount), habit.unit].filter(Boolean).join(" ");
+    const logged = itemNames ? `${count} (${itemNames})` : count;
     return cell.complete && !isWeekly(habit) ? `${logged}, completed` : `${logged} logged`;
   }
   if (isWeekly(habit) && subtasks.length > 0 && cell.label) {
@@ -69,6 +78,7 @@ function HabitCellBase({
   isFuture,
   isWeekend,
   offDay,
+  itemNames,
   weekResult,
   onOpen,
   onActivate,
@@ -218,7 +228,7 @@ function HabitCellBase({
         onContextMenu={(event) => {
           if (press.current.touch) event.preventDefault();
         }}
-        aria-label={`${habit.name}, ${formatLongDate(date)}. ${describe(habit, cell, entry, subtasks)}${
+        aria-label={`${habit.name}, ${formatLongDate(date)}. ${describe(habit, cell, entry, subtasks, itemNames)}${
           extras ? `, ${extras}` : ""
         }.`}
         aria-pressed={cell.complete}
````

`src/components/calendar/PhoneGrid.tsx`

````diff code
diff --git a/src/components/calendar/PhoneGrid.tsx b/src/components/calendar/PhoneGrid.tsx
index 87629dd..ea3d336 100644
--- a/src/components/calendar/PhoneGrid.tsx
+++ b/src/components/calendar/PhoneGrid.tsx
@@ -1,12 +1,14 @@
 "use client";
 
 import { forwardRef, useCallback, useMemo, useState } from "react";
+import { useItems } from "@/components/items/ItemsContext";
 import { HabitBadge } from "@/components/habits/HabitBadge";
 import type { Habit, Subtask } from "@/lib/data";
 import { dayOfMonth, isWeekend, today, weekdayShort, weekStart, type ISODate } from "@/lib/dates";
 import { PHONE_DAYS } from "@/lib/dayStrip";
 import { useDayScroller, type GridApi } from "@/lib/hooks/useDayScroller";
 import type { EntryMap } from "@/lib/hooks/useHabitData";
+import { itemNames } from "@/lib/items";
 import type { QuickChange } from "@/lib/quick";
 import {
   dayTotal,
@@ -60,6 +62,7 @@ export const PhoneGrid = forwardRef<GridApi, Props>(function PhoneGrid(
   apiRef,
 ) {
   const todayISO = today();
+  const { itemsByHabit } = useItems();
   // As on the desktop, a row shows while the leftmost day is active. Here rows
   // change only at rest: a change of layout in the middle of a snap could
   // disturb it. The strip opens on this week's Monday.
@@ -210,6 +213,7 @@ export const PhoneGrid = forwardRef<GridApi, Props>(function PhoneGrid(
                     isFuture={date > todayISO}
                     isWeekend={isWeekend(date)}
                     offDay={isOffDay(habit, date)}
+                    itemNames={itemNames(habit, entryMap[habit.id]?.[date], itemsByHabit[habit.id])}
                     weekResult={weekInfo.pills[habit.id]?.[date] ?? null}
                     onOpen={onOpenCell}
                     onActivate={onActivate}
````

`src/components/journal/JournalView.tsx`

````diff code
diff --git a/src/components/journal/JournalView.tsx b/src/components/journal/JournalView.tsx
index 61cca76..50f96f2 100644
--- a/src/components/journal/JournalView.tsx
+++ b/src/components/journal/JournalView.tsx
@@ -3,10 +3,12 @@
 import { useMemo, useState } from "react";
 import { EntryPhoto } from "@/components/entries/EntryPhoto";
 import { NoteMarkdown } from "@/components/entries/NoteMarkdown";
-import { entryPhotoPaths, type Habit, type HabitEntry, type Subtask } from "@/lib/data";
+import { useItems } from "@/components/items/ItemsContext";
+import { entryPhotoPaths, type Habit, type HabitEntry, type HabitItem, type Subtask } from "@/lib/data";
 import { HabitBadge } from "@/components/habits/HabitBadge";
 import { habitColor } from "@/lib/colors";
 import { formatLongDate, type ISODate } from "@/lib/dates";
+import { itemLines, usesList } from "@/lib/items";
 import { workoutSummary } from "@/lib/workout";
 import { formatAmount } from "@/lib/schedule";
 
@@ -18,6 +20,8 @@ export type JournalEntry = HabitEntry & {
   habitUnit: string | null;
   /** One summary line per split of a workout entry; empty until the workout log exists. */
   workoutLines: string[];
+  /** "Atomic Habits · 2 chapters" for each book or topic of the day. */
+  itemLines: string[];
 };
 
 /** An entry worth reading has something to read: a note, a photo or a logged workout. */
@@ -34,12 +38,16 @@ export function hasContent(entry: HabitEntry): boolean {
  */
 export function showsCard(item: JournalEntry): boolean {
   return (
-    Boolean(item.note?.trim()) || entryPhotoPaths(item).length > 0 || item.workoutLines.length > 0
+    Boolean(item.note?.trim()) ||
+    entryPhotoPaths(item).length > 0 ||
+    item.workoutLines.length > 0 ||
+    // A day below its target has no "Completed" line, so its books or topics need the card.
+    (!item.completed && item.itemLines.length > 0)
   );
 }
 
 /** An entry as a card shows it: with its habit's name, colour, picture and unit. */
-export function toJournalEntry(entry: HabitEntry, habit: Habit): JournalEntry {
+export function toJournalEntry(entry: HabitEntry, habit: Habit, items: HabitItem[] = []): JournalEntry {
   return {
     ...entry,
     // A number left from an earlier amount setting stays stored, but unseen.
@@ -49,6 +57,7 @@ export function toJournalEntry(entry: HabitEntry, habit: Habit): JournalEntry {
     habitImage: habit.image_path,
     habitUnit: habit.unit,
     workoutLines: [],
+    itemLines: itemLines(habit, entry, items),
   };
 }
 
@@ -70,11 +79,17 @@ export function JournalView({
   onOpenEntry: (habitId: string, date: ISODate) => void;
 }) {
   const [habitFilter, setHabitFilter] = useState<string>("all");
+  const { itemsByHabit } = useItems();
 
   const grouped = useMemo(() => {
     const byId = new Map(habits.map((h) => [h.id, h]));
     const relevant = entries
-      .filter((entry) => hasContent(entry) || entry.completed)
+      .filter((entry) => {
+        const habit = byId.get(entry.habit_id);
+        // A day below its target still says which book or topic it was.
+        const named = habit !== undefined && usesList(habit) && entry.items.length > 0;
+        return hasContent(entry) || entry.completed || named;
+      })
       .filter((entry) => habitFilter === "all" || entry.habit_id === habitFilter)
       .sort((a, b) => b.date.localeCompare(a.date));
 
@@ -85,7 +100,7 @@ export function JournalView({
       const habit = byId.get(entry.habit_id);
       if (!habit) continue;
       const item = {
-        ...toJournalEntry(entry, habit),
+        ...toJournalEntry(entry, habit, itemsByHabit[habit.id]),
         workoutLines: workoutSummary(entry, subtasksByHabit[entry.habit_id] ?? [], entries),
       };
       // Sets of a deleted split alone make no card and no "Completed" line.
@@ -93,13 +108,13 @@ export function JournalView({
       const day = byDate.get(entry.date) ?? { written: [], alsoDone: [] };
       if (showsCard(item)) day.written.push(item);
       else {
-        const amount = amountText(item);
+        const amount = item.itemLines.join(", ") || amountText(item);
         day.alsoDone.push(amount ? `${item.habitName} (${amount})` : item.habitName);
       }
       byDate.set(entry.date, day);
     }
     return [...byDate.entries()];
-  }, [entries, habitFilter, habits, subtasksByHabit]);
+  }, [entries, habitFilter, habits, itemsByHabit, subtasksByHabit]);
 
   return (
     <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 sm:py-8">
@@ -201,6 +216,14 @@ export function JournalCard({
         </p>
       )}
 
+      {entry.itemLines.length > 0 && (
+        <ul className="tabular mt-1 space-y-0.5 text-[14px] text-ink-soft">
+          {entry.itemLines.map((line) => (
+            <li key={line}>{line}</li>
+          ))}
+        </ul>
+      )}
+
       {entry.workoutLines.length > 0 && (
         <ul className="tabular mt-2 space-y-0.5 text-[14px] text-ink-soft">
           {entry.workoutLines.map((line, index) => (
````

`src/components/weekly/WeeklyView.tsx`

````diff code
diff --git a/src/components/weekly/WeeklyView.tsx b/src/components/weekly/WeeklyView.tsx
index 073ea70..3ced038 100644
--- a/src/components/weekly/WeeklyView.tsx
+++ b/src/components/weekly/WeeklyView.tsx
@@ -1,6 +1,7 @@
 "use client";
 
 import { useMemo } from "react";
+import { useItems } from "@/components/items/ItemsContext";
 import {
   JournalCard,
   hasContent,
@@ -41,6 +42,7 @@ export function WeeklyView({
 }) {
   const days = useMemo(() => weekDays(weekStartISO), [weekStartISO]);
   const todayISO = today();
+  const { itemsByHabit } = useItems();
   const isPhone = useIsPhone();
   // Activity only ever ends, so a habit gone by Monday has no day in this week.
   const rows = habits.filter((habit) => isActiveOn(habit, weekStartISO));
@@ -56,7 +58,7 @@ export function WeeklyView({
         const entry = entryMap[habit.id]?.[date];
         if (entry && hasContent(entry)) {
           const item = {
-            ...toJournalEntry(entry, habit),
+            ...toJournalEntry(entry, habit, itemsByHabit[habit.id]),
             workoutLines: workoutSummary(entry, subtasksByHabit[habit.id] ?? [], allEntries),
           };
           if (showsCard(item)) dayEntries.push(item);
@@ -65,7 +67,7 @@ export function WeeklyView({
       if (dayEntries.length > 0) rows.push({ date, entries: dayEntries });
     }
     return rows;
-  }, [days, entryMap, habits, subtasksByHabit]);
+  }, [days, entryMap, habits, itemsByHabit, subtasksByHabit]);
 
   return (
     <div className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6 sm:py-8">
````

`src/lib/items.ts`

````diff code
diff --git a/src/lib/items.ts b/src/lib/items.ts
index a252020..90952bd 100644
--- a/src/lib/items.ts
+++ b/src/lib/items.ts
@@ -148,3 +148,9 @@ export function itemLines(habit: Habit, entry: HabitEntry | undefined, items: Ha
   const rest = unnamedAmount(entry);
   return rest > 0 ? [...lines, `${UNNAMED} · ${countText(rest, habit.unit)}`] : lines;
 }
+
+/** "Atomic Habits, Deep Work" for a day, or undefined when it names nothing. */
+export function itemNames(habit: Habit, entry: HabitEntry | undefined, items: HabitItem[] = []): string | undefined {
+  if (!entry || !usesList(habit) || entry.items.length === 0) return undefined;
+  return entry.items.map(({ item_id }) => itemName(items, item_id)).join(", ");
+}
````

- [ ] **Step 4: Run every check**

Run: `npm test & npx tsc --noEmit & npm run lint & wait`
Expected: 578 tests pass, no type errors, no lint warnings.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "Show book and topic names on past days" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 8: Demo list, README and the browser checks

**Files:**
- Modify: `README.md`, `src/lib/seed.ts`

**Interfaces:**
- Consumes: everything above

- [ ] **Step 1: Write the code**

The demo gets a weekly System design habit with six topics, so the feature shows without setup.

`README.md`

````diff code
diff --git a/README.md b/README.md
index a78f347..a97823d 100644
--- a/README.md
+++ b/README.md
@@ -154,6 +154,25 @@ ticked splits. Its label shows this week's progress (`2/4 this week`,
 
 Changing a habit's settings re-scores its history. No stored data changes.
 
+## Lists: books and topics
+
+Turn on **Pick from a list** for an amount habit to name what it counts. Reading
+counts chapters and names the book. System design counts topics and names each
+one. The amount stays the score, so streaks, the chart and weekly totals work as
+for any amount.
+
+- **Quick log.** The Today tab, the grid popover and the phone sheet show what
+  the day has, with − and +, and up to three suggestions: the last logged first,
+  then names never logged. One tap logs one. **Choose…** opens the whole list.
+- **New names.** Type one in the picker and it joins the list and is logged. This
+  works offline. To add many at once, paste them under **Manage habits**, one per
+  line.
+- **Finished.** A finished book leaves the suggestions and keeps its past days. An
+  item that an entry uses can be finished, not deleted.
+- **No name.** An amount logged before the list was on has no name. It still
+  counts, and you can lower it.
+- Turning the list off keeps the names. Turning it on again shows them.
+
 ## Archive
 
 Manage habits → the box icon archives a habit. `habits.archived_on` holds its
@@ -388,12 +407,12 @@ NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npx next start -p 3100
 
 ### Offline logging
 
-Logging works with no network: ticks, amounts, notes, workouts (with new exercises) and entry photos save on the phone at once and sync when the network comes back. The phone keeps a copy of your journal in IndexedDB, so the app also opens offline.
+Logging works with no network: ticks, amounts, notes, workouts (with new exercises), new names in a list and entry photos save on the phone at once and sync when the network comes back. The phone keeps a copy of your journal in IndexedDB, so the app also opens offline.
 
 - **Offline banner.** While the network is gone, a banner says *Offline — changes save on this phone and sync when you're back online.*
 - **Sync badge.** ☁ N in the header counts the changes waiting to sync; a spinner shows while they send; "!" means one could not sync or the session ended. Tap it for the list, Retry/Discard, and Sync now.
 - **Conflicts.** The newest edit wins per habit and day. Before it writes, the phone reads the server's row; if another device wrote it after your edit, the phone keeps that row and says so.
-- **Setup needs a connection.** Adding, renaming, recolouring, reordering, archiving or deleting habits and subtasks, changing their icons, and renaming exercises are greyed out with *Needs a connection* until the network comes back.
+- **Setup needs a connection.** Adding, renaming, recolouring, reordering, archiving or deleting habits and subtasks, renaming, finishing or deleting a name in a list, changing their icons, and renaming exercises are greyed out with *Needs a connection* until the network comes back.
 - **Signing out** with changes waiting asks first. "Sign out anyway" keeps them on this phone for your next sign-in here; the journal copy is deleted. Online, a sign-out ends your session on every device. Offline, or when the server cannot be reached, it ends the session on this phone only: the server never hears it, so this session's refresh token stays valid there, and your other devices stay signed in.
 
 Known limits:
@@ -447,10 +466,11 @@ production build (see *Phone app (PWA)*).
    `profiles`, `habits`, and `habit_entries` with indexes, the
    `(user_id, habit_id, date)` unique constraint, row-level security on every
    table, and a private `habit-photos` storage bucket scoped to `auth.uid()`.
-3. Run `0002` to `0007` in order. Each one is safe to re-run. `0006` adds the
+3. Run `0002` to `0008` in order. Each one is safe to re-run. `0006` adds the
    schedule and tracking columns on `habits`, `amount` and `workout` on
    `habit_entries`, and the `exercises` table with its RLS policies. `0007` adds
-   `archived_on` on `habits`.
+   `archived_on` on `habits`. `0008` adds the `habit_items` table with its RLS
+   policies, `has_list` on `habits` and `items` on `habit_entries`.
 4. Add to `.env.local`:
 
    ```
@@ -467,9 +487,10 @@ No secrets are committed; the anon key is public by design and every table is
 protected by RLS.
 
 Run each new migration in the SQL editor **before** you deploy the code that
-needs it. For this version that is `0007_archive_habits.sql`. Old code works
-on the new schema and ignores the new column. New code without the column still
-loads and saves, but Archive fails.
+needs it. For this version that is `0008_habit_items.sql`. Old code works
+on the new schema and ignores what it adds. New code without it cannot load the
+journal from the server, and no entry syncs. Without `0007_archive_habits.sql`,
+Archive fails.
 
 `0006_schedules_amounts_workouts.sql` must be there too. Without it, entries
 fail to save and the app fails to load.
@@ -487,6 +508,7 @@ src/
                            PhotoUploader, NotesEditor, EntryPhoto, RestTimerPill
     habits/                HabitManager, ScheduleEditor, EmptyState
     today/                 TodayView
+    items/                 QuickItems, ItemPicker, ItemRows, ItemListEditor, ItemsContext
     lifts/                 LiftsView, LiftChart, ExercisePicker
     journal/  weekly/  consistency/
     ui/                    Button, Modal, Toast, Skeleton, ViewSwitcher, icons,
@@ -500,6 +522,7 @@ src/
     progress.ts            one day's fraction for a habit and its subtasks
     schedule.ts            due days, week progress, schedule-aware % and streaks
     quick.ts               one-tap merge and the untick rule
+    items.ts               a list's amounts, suggestions, search and names
     keyedQueue.ts          runs writes for one habit and day in order
     debounce.ts            the 600 ms save delay of quick amounts, with a flush
     workout.ts             last session, PRs, volume, lift points
@@ -537,13 +560,13 @@ leap years need no special casing.
 
 ## Data loading
 
-One query each for habits, subtasks, exercises and entries, then an in-memory
+One query each for habits, subtasks, exercises, lists and entries, then an in-memory
 `entryMap[habitId][date]` the grid renders from — no request per cell. Setup
 writes are optimistic and revert with a toast if the backend rejects them.
 Logging writes go through the phone's outbox (see *Offline logging*).
 
-A day's amount and workout live in the entry row (`amount`, and `workout` as
-JSON), so one upsert saves the whole day or nothing. The Today view, the grid
+A day's amount and workout live in the entry row (`amount`, and `workout` and
+`items` as JSON), so one upsert saves the whole day or nothing. The Today view, the grid
 popover and the entry drawer all write through the same optimistic
 `saveEntry`. Writes to one entry go through a queue keyed by habit and day, so
 two quick taps on the same cell are sent in the order they were made.
````

`src/lib/seed.ts`

````diff code
diff --git a/src/lib/seed.ts b/src/lib/seed.ts
index a59190a..f216a0f 100644
--- a/src/lib/seed.ts
+++ b/src/lib/seed.ts
@@ -3,13 +3,13 @@
  * views can be looked at with realistic content. Never exposed in production
  * builds — the entry point is guarded by NODE_ENV in the UI.
  */
-import { remoteStore as store, type HabitSettings, type Subtask, type WorkoutBlock, type WorkoutSet } from "@/lib/data";
+import { remoteStore as store, type EntryItem, type HabitSettings, type Subtask, type WorkoutBlock, type WorkoutSet } from "@/lib/data";
 import { COLOR_PRESETS } from "@/lib/colors";
 import { addDays, today } from "@/lib/dates";
 import { draftFromEntry } from "@/lib/quick";
 import { storedCompleted, weekdayIndex } from "@/lib/schedule";
 
-const HABITS = ["Gym", "Read", "DSA", "Swim", "Drink water", "Meditation", "Sleep before 11 PM"];
+const HABITS = ["Gym", "Read", "DSA", "Swim", "Drink water", "Meditation", "Sleep before 11 PM", "System design"];
 
 // One habit per schedule and tracking type. Anything not listed is a daily tick.
 const SETTINGS: Record<string, HabitSettings> = {
@@ -18,6 +18,8 @@ const SETTINGS: Record<string, HabitSettings> = {
   Read: { schedule: "daily", weekdays: [], tracking: "amount", target: 20, unit: "pages", has_list: false },
   // A weekly total, done on whichever days suit.
   DSA: { schedule: "weekly", weekdays: [], tracking: "amount", target: 15, unit: "questions", has_list: false },
+  // Three topics a week, each with a name from the list below.
+  "System design": { schedule: "weekly", weekdays: [], tracking: "amount", target: 3, unit: "topics", has_list: true },
   Swim: { schedule: "weekdays", weekdays: [0, 2, 4], tracking: "check", target: null, unit: null, has_list: false },
 };
 
@@ -27,6 +29,9 @@ const SUBTASKS: Record<string, string[]> = {
   "Drink water": ["Morning bottle", "Afternoon bottle", "Evening bottle"],
 };
 
+// The demo logs these in order, one a day.
+const TOPICS = ["Caching", "Load balancing", "Sharding", "Message queues", "Consistent hashing", "Rate limiting"];
+
 // Rough weekly rhythms — how likely each habit is to get done, by weekday.
 const CADENCE: Record<string, number[]> = {
   Gym: [0.85, 0.75, 0.3, 0.75, 0.55, 0.65, 0.2],
@@ -37,6 +42,7 @@ const CADENCE: Record<string, number[]> = {
   "Drink water": [0.95, 0.9, 0.95, 0.9, 0.85, 0.7, 0.75],
   Meditation: [0.6, 0.55, 0.6, 0.5, 0.45, 0.7, 0.8],
   "Sleep before 11 PM": [0.7, 0.65, 0.6, 0.55, 0.2, 0.25, 0.7],
+  "System design": [0.6, 0.2, 0.6, 0.2, 0.5, 0.4, 0.1],
 };
 
 const NOTES: Record<string, string[]> = {
@@ -155,6 +161,11 @@ export async function seedDemoData(days = 38) {
     for (const name of SUBTASKS[habit.name] ?? []) created.push(await store.createSubtask(habit.id, name));
     subtasksByHabit[habit.id] = created;
   }
+  const topicIds: string[] = [];
+  const design = habits.find((h) => h.has_list);
+  if (design) for (const topic of TOPICS) topicIds.push((await store.createItem(design.id, topic)).id);
+  let topicsDone = 0;
+
   const start = addDays(today(), -(days - 1));
   let photoBudget = 6;
   let seed = 1;
@@ -174,6 +185,7 @@ export async function seedDemoData(days = 38) {
       const subtasks = subtasksByHabit[habit.id] ?? [];
       let doneSubtasks = subtasks.map((s) => s.id);
       let amount: number | null = null;
+      let items: EntryItem[] = [];
 
       if (habit.schedule === "weekly" && subtasks.length > 0) {
         // One split per gym day, in order, until the week has all four.
@@ -181,6 +193,10 @@ export async function seedDemoData(days = 38) {
         if (!next) continue;
         splitsDone.add(next.id);
         doneSubtasks = [next.id];
+      } else if (habit.has_list) {
+        doneSubtasks = [];
+        amount = 1;
+        items = [{ item_id: topicIds[topicsDone++ % topicIds.length], count: 1 }];
       } else if (habit.tracking === "amount") {
         doneSubtasks = [];
         amount =
@@ -220,7 +236,7 @@ export async function seedDemoData(days = 38) {
         subtask_photos: {},
         amount,
         workout: [],
-        items: [],
+        items,
       });
     }
   }
````

- [ ] **Step 2: Run every check**

Run: `npm test & npx tsc --noEmit & npm run lint & wait`
Expected: 578 tests pass, no type errors, no lint warnings.

- [ ] **Step 3: Walk the seven checks from the spec, at 1280×800 and at 390×844**

Start the server as in Task 4, with fresh demo data. Drive it with system Chrome through `playwright-core`, installed outside the repository. Run the two sizes at the same time.

| # | Do | Expect |
|---|---|---|
| 1 | Turn the list on for Read. Paste 5 books with one duplicate. Tap a chip on Today | `5 added, 1 already in the list.` The entry has amount 1 and one item |
| 2 | On System design press **Choose…**, type `CAP theorem`, press `Add “CAP theorem”` | The week count goes up by 1. The toast names the topic |
| 3 | Tap + three times fast, tap −, Undo, tap −, Undo | 4, 3, 4, 3, 4 |
| 4 | In the day editor add a second book and a photo, then Save. Open the Journal | One line per book, for example `Dune · 1 pages`, and the photo |
| 5 | Mark a book finished | It is not suggested. Past days keep its name |
| 6 | Open the picker from the desktop popover and from the phone sheet | One dialog at a time. A pick logs 1 |
| 7 | Turn the list off and on again | The plain amount field with the same total, then the names again. Delete of a used book is disabled, with its reason |

Also expect no console errors. Then stop the server and check the demo build:

Run: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run build`
Expected: exit code 0.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "Add a demo list and document lists" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

---

### Task 9: Release — each step needs the user's yes

- [ ] **Step 1: Push and open the PR**

```bash
git push -u origin feature/item-lists
gh pr create --title "Pick from a list: books and topics" --body-file <file>
```

The body says what changed, that migration `0008` must run first, and ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

- [ ] **Step 2: Run migration 0008 on production, before the merge**

The merge deploys. Without `0008` the new code cannot load the journal from the server, and no entry syncs. Give the user `supabase/migrations/0008_habit_items.sql` to paste in the Supabase SQL editor. Then check with this read-only query:

```sql
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and (table_name, column_name) in
      (('habits', 'has_list'), ('habit_entries', 'items'))) as columns,
  (select count(*) from pg_policies
    where schemaname = 'public' and tablename = 'habit_items') as policies;
```

Expected: `columns` 2, `policies` 4. The live app runs the old code, which ignores the additions, so it keeps working.

- [ ] **Step 3: Merge**

First remove the untracked copies of this spec and plan from the main checkout, because the merge brings the committed ones. Then merge the PR and wait for the Vercel deploy.

- [ ] **Step 4: Check the live app with the user**

On the user's phone: an old day still shows its amount, one tap on a list habit syncs, and a name typed in airplane mode syncs after the connection returns. No unit test runs against a real database, so this is the first real use of `0008`.

## Known limits

- If another device already added a name that this phone types offline, an open day editor can show `Removed item` until it is opened again. The saved entry is correct.
- If a new name fails to sync and the user discards it, the entry keeps its count and shows `Removed item`.
