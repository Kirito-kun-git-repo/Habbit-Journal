# Archive a habit — design

Date: 2026-12-22
Branch: `feature/archive-habits` (not created yet)

## Problem

The only way to stop a habit is to delete it. A delete also removes its
entries, notes and photos. The user wants to stop a habit and keep its past: days
before the archive show the habit, and later days do not.

`habits.is_active` exists, but no control sets it, and `listHabits()` drops
inactive habits completely. That would hide the past too. We need a date.

## Decisions

| Question | Decision |
|---|---|
| What we store | One nullable date, `habits.archived_on` |
| The archive day itself | Hidden at once, unless that day already has an entry. Then it stays until the next day |
| Weekly habits | A week cut short by the archive never counts as a miss |
| Restore | Clears the date. Daily and weekday habits count the gap as missed days, weekly habits as missed weeks |
| Delete | Moves to the Archived section, so an active habit is archived first |
| Offline | Archive and Restore need a connection, like all habit setup |

## 1. Data

Migration `0007_archive_habits.sql`, safe to run again:

```sql
alter table public.habits add column if not exists archived_on date;
```

`archived_on` is the **first day the habit is not active**. `null` means that it
is not archived. The current row policies already cover the column.

`is_active` stays as it is. This feature does not use it.

**Release order:** apply 0007 first, then deploy. The old code ignores the new
column. The new code without the column can read habits, but Archive fails.

### Which date Archive writes

The date is the phone's local `today()`, as everywhere else in the app.

```
archived_on = today has an entry for the habit ? tomorrow : today
```

"Has an entry" includes an entry that waits to sync. The app already deletes
an entry that holds nothing, so any entry is something the user logged.

**Dry run — archive on Tue 22 Dec 2026**

| Logged on 22 Dec? | `archived_on` | Last active day | Today tab, 22 Dec | Today tab, 23 Dec |
|---|---|---|---|---|
| No | 2026-12-22 | 21 Dec | hidden | hidden |
| Yes | 2026-12-23 | 22 Dec | shown | hidden |

## 2. The shared rule

`src/lib/schedule.ts` gets the only copy of the rule:

```ts
export function isActiveOn(habit: Habit, date: ISODate): boolean {
  return !habit.archived_on || date < habit.archived_on;
}
```

ISO dates compare correctly as strings. `!habit.archived_on` also covers
`undefined`, which an offline copy saved before this release contains.

- `isScheduled(habit, date)` is new. It is the present body of `isDue`: the
  schedule only.
- `isDue` becomes `isScheduled && isActiveOn`. `dayTotal` and `monthPercent`
  then exclude archived days with no other change.
- `isOffDay` is false on a day the habit is not active.
- `stepScheduled` must use `isScheduled`. It loops until it finds a due day. With
  the new `isDue`, a step past the archive date would never end.

## 3. Scores

**Daily and weekday habits.** The chart, the month % and the best streak use
active days only.

**Weekly habits.** A week is whole when its Sunday is active. A whole week scores
as now. A week cut short counts only if it is complete. This is the rule the
app already uses for the current week.

Dry run — Gym, archived with `archived_on` = Wed 23 Dec, week of Mon 21 Dec:

| Splits done by Tuesday | Month % and best streak |
|---|---|
| 1/4 | The week is left out |
| 4/4 | The week counts as complete |

**Entries on or after `archived_on`** can exist, for example from a phone that
was offline. They stay in storage and score nothing. In a week cut short,
`weekProgress` leaves them out of the sum.

**Streaks.** An archived habit shows its best streak only. A current streak has no
meaning once the habit ends.

**No scored period.** If an archived habit has nothing to score in a month, for
example one unfinished short week, the % reads `–`, not `0%`.

## 4. Where it shows

### Today

The view lists only habits with `isActiveOn(habit, dateISO)`, weekly habits
included. A step back to a day before the archive shows the habit, and the user
can still tick it there.

### Grid (desktop and phone)

- A row shows when the **leftmost day on screen** is active. Later days cannot be
  active if that day is not, so one comparison is enough.
- Cells from `archived_on` onward are blank. They take no tap, no long-press and
  no focus, and they show no week pill.
- The line under the name reads `Archived`.
- The desktop grid opens with today in the center. A habit archived today therefore
  keeps its row, with blank cells, while earlier days are on screen.
- On the desktop, rows update as the leftmost day changes. On the phone they
  update only when the strip is at rest. A row change during the snap could
  disturb it, as a prepend does today. `useDayScroller` gets an `onRest(date)`
  callback for this.
- An open popover closes if its row goes.

### Weekly

A row shows when the week's Monday is active. Days from `archived_on` onward are
blank and cannot be opened, and their entries are left out of the highlights. The last column shows the tally of a whole week, or
of a short week that is complete. Otherwise it shows `–`.

### Consistency

A row shows when the first day of the month is active. In the strip, days and
weeks after the archive draw as empty space, not as missed. So does an unfinished
week cut short.

### Journal, Lifts and sync

- **Journal** keeps every entry. The filter lists archived habits last, as
  `Gym (archived)`.
- **Lifts** keeps the history. The tab stays while any habit, archived or not,
  tracks workouts.
- **The sync sheet** still finds the habit's name, because `listHabits()` returns
  archived habits.

### Manage habits

- On an active habit, an **Archive** icon replaces the trash icon. One tap archives.
  A toast says `Archived Gym` with **Undo** for 5 seconds. Undo restores the
  previous `archived_on`. No confirmation is needed, because nothing is lost.
- An **Archived (n)** section, folded, sits below the list. It is absent when
  empty. Each row has the picture, the name, `Last day Dec 21, 2026`, **Restore**
  and **Delete**.
- Delete keeps its present confirmation and its present effect.
- An archived habit has no rename, color, settings or subtask controls. Restore it
  first.
- Move up and Move down swap with the nearest **active** habit, and skip archived
  ones in between. A restored habit returns to its old position.

If every habit is archived, the app does not show the first-run screen. Today says
that nothing is due.

## 5. Store and offline

- `HabitStore` gets `setHabitArchived(id: string, archivedOn: ISODate | null)`.
  `supabaseStore`, `localStore` and `fakeRemote` implement it.
- `offlineStore` wraps it in `setup()`: the server first, then the phone's copy.
  Offline it fails with "Needs a connection", and the controls are greyed out.
- `useHabitData` gets `archiveHabit(id)` and `restoreHabit(id)`. Both change the
  screen first and put it back if the write fails, like `renameHabit`.
- `normalizeHabit` turns a missing or malformed `archived_on` into `null`.

**Failure and retry.** The write sets one column to a fixed value, so a retry gives
the same result. If two devices archive the same habit, the last write wins.

**A log from another phone.** If an offline phone logged the archive day, that
entry syncs later and is kept. It stays hidden in the Grid and Today, and the
Journal shows it. Restore brings it back everywhere.

**An open old tab** shows the habit as active until it reloads. A log made there
follows the same rule.

## 6. Tests

Unit tests come first (Vitest):

- `isActiveOn`: the day before, the day itself, `null` and `undefined`.
- The archive date with and without an entry today, and with an unsynced entry.
- `dayTotal`: two daily habits, one archived on 22 Dec. The denominator is 2 on
  21 Dec and 1 on 22 Dec.
- `monthPercent` and `streaks` for daily, weekday and weekly habits, with a short
  week at 1/4 and at 4/4, and with entries after the archive.
- `streaks` for an archived weekday habit ends (the `stepScheduled` loop).
- Move up and down across an archived neighbor.
- Both stores and `offlineStore`: set, clear, offline refusal, and an old offline
  copy without the field.

Browser checks in demo mode, desktop and phone width:

1. Archive a habit with no log today, then one with a log.
2. Step Today back and forward across the date.
3. Scroll the Grid across the date in both directions. The row comes and goes, and
   the strip does not jump.
4. Undo, Restore and Delete.

## 7. Files

| File | Change |
|---|---|
| `supabase/migrations/0007_archive_habits.sql` | New |
| `src/lib/data/types.ts`, `normalize.ts` | `archived_on`, `setHabitArchived` |
| `src/lib/data/supabaseStore.ts`, `localStore.ts` | `setHabitArchived` |
| `src/lib/offline/offlineStore.ts`, `fakeRemote.ts` | `setHabitArchived` |
| `src/lib/schedule.ts` | The rule and the scores |
| `src/lib/hooks/useHabitData.ts` | Archive, restore, and moves that skip archived habits |
| `src/lib/hooks/useDayScroller.ts` | `onRest` |
| `CalendarGrid.tsx`, `PhoneGrid.tsx`, `HabitCell.tsx` | Rows and blank cells |
| `TodayView.tsx`, `WeeklyView.tsx`, `ConsistencyView.tsx`, `JournalView.tsx` | Section 4 |
| `HabitManager.tsx`, `HabitTracker.tsx`, `icons.tsx` | Archive, the Archived section, the toast |
| `README.md` | Archive, and the new order for Delete |

## Out of scope

- Pause periods, so that a restored habit skips its gap.
- Archive while offline.
- Archive with a past or future date.
- The book list and the system design topics. They get their own design.
- Changes to the user's own habits. Those happen after this ships.
