# A list for a habit (books, topics) — design

Date: 2026-12-22
Branch: `feature/item-lists` (not created yet). It starts from `main` after
`feature/archive-habits` is merged, because both change the same files.

## Problem

Two habits need a name for what was done, not only a tick or a number:

- **Book reading.** The user adds their books once. On any day they pick a book,
  log one chapter of it, and maybe add a photo.
- **System design.** At least 3 topics a week. The topics are not known in advance,
  so the user types a name when they study it.

Today a habit has subtasks, but they do not fit. Each subtask is an equal share of
the day, so 10 books would mean that one chapter completes 10% of the day. An
amount habit counts correctly ("1 chapter"), but it cannot say which book.

## Decisions

| Question | Decision |
|---|---|
| What it is | An option on **Amount** habits: "Pick from a list" |
| How a day scores | By the amount, exactly as today. The amount is the sum of the picked items |
| Same topic on two days | Counts each time. The app does not check for different topics |
| New names while logging | Yes, also offline. Type a name, and it joins the list and is logged |
| Done with a book | Mark it **Finished**. It leaves the suggestions and keeps its history |
| Delete an item | Only if no entry uses it. Otherwise, mark it Finished |
| Photos | The day's existing photos. A photo is not tied to one book |

### Approaches compared

| Approach | Result |
|---|---|
| Books as subtasks | No. The day score is wrong, and a long list fills the Today card |
| A fourth tracking type, `items` | Works, but every score and view that reads amounts needs a new branch |
| **A list on top of Amount** | Chosen. Scores, streaks, month %, chart and weekly totals need no change |

### How the user's habits map to it

| Habit | Schedule | Amount | List |
|---|---|---|---|
| Book reading | Daily | 1 chapters | Books |
| System design | Weekly | 3 topics | Topics |

The request says "one chapter" and does not say how often. This table assumes daily.
The schedule is a setting, so it can change at any time.

## 1. Data

Migration `0008_habit_items.sql`, safe to run again:

```sql
alter table public.habits
  add column if not exists has_list boolean not null default false;

create table if not exists public.habit_items (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  finished_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists habit_items_name_idx
  on public.habit_items (user_id, habit_id, lower(trim(name)));

alter table public.habit_entries
  add column if not exists items jsonb not null default '[]'::jsonb;
```

The migration also adds the `updated_at` trigger, row level security with the same
four "own rows" policies as `habit_subtasks`, and a check that `items` is an array.

An entry stores what was picked that day:

```json
"amount": 3,
"items": [{ "item_id": "a1…", "count": 2 }, { "item_id": "b2…", "count": 1 }]
```

The list applies only while `tracking = 'amount'` and `has_list` is true.
`usesList(habit)` holds that rule in one place.

**Release order: apply 0008 before the deploy.** This order matters more than it did
for 0007. The new code sends `items` with every entry and reads `habit_items` at
start. Without the migration, no entry can sync and the journal cannot load from
the server. The old code ignores the new table and columns, so running 0008 early is
safe.

## 2. The rule for amount and items

`amount` is the score. `items` says what it was made of.

```
unnamed = max(0, amount − sum of counts)
```

`unnamed` is normally 0. It is above 0 on days logged before the list was turned on,
or edited from a tab that still runs the old code. The day editor shows it as a
`No name` row, which the user can lower. No logged amount is lost.

After each change to an item: `amount = unnamed + sum of counts`, rounded to 2
decimals. An item at 0 leaves the array. Setting the amount to 0 clears `items`.

**Dry run — Book reading, daily, target 1 chapter, Tue 22 Dec**

| Step | `items` | `amount` | Day |
|---|---|---|---|
| Tap `+ Atomic Habits` | Atomic Habits 1 | 1 | Complete |
| Tap + on that row | Atomic Habits 2 | 2 | Complete |
| Pick Deep Work | Atomic Habits 2, Deep Work 1 | 3 | Complete |
| Lower both to 0 | none | none | Empty. The row is deleted, as today |

**Dry run — System design, weekly, target 3 topics**

| Day | Logged | Week |
|---|---|---|
| Mon | Caching | 1/3 |
| Wed | Sharding, Queues | 3/3, complete |
| Sat | Caching again | 4/3, still complete |

## 3. Logging

### Quick log: Today, the desktop popover, the phone sheet

A list habit shows this in place of the − / + amount field:

1. One row per item logged that day: name, −, count, +.
2. Up to 3 suggestion chips, for example `+ Atomic Habits`. One tap logs 1.
3. A **Choose…** button that opens the picker.

Suggestions leave out finished items and items already logged that day. The order is
the last logged first, then never-logged items, oldest first. So on most days, the
current book is one tap away.

Each tap saves at once, with the same Undo toast as other quick changes:
`Book reading · Atomic Habits · 1 chapters`. A tap sends a change of +1 or −1, not a
total, so fast taps add up correctly.

### The picker

A sheet on the phone, a dialog on the desktop. The popover or phone sheet closes
before the picker opens, so two layers never compete for a tap.

- A search field at the top filters the list.
- If no name matches exactly, the first row is `Add "Consistent hashing"`. It creates
  the item and logs 1. Capital letters and outer spaces do not make a new name.
- Each row shows the name, the total and the last date: `5 chapters · Dec 20`.
- **Finished (n)** is folded at the end. A finished item can still be picked, and it
  stays finished.
- An empty list says: `Type a name to add your first one.`

### The day editor

The Amount section shows the same rows, the `No name` row if there is one, and
**Choose…**. Changes to counts wait for **Save**, like the rest of the editor. A new
name joins the list at once, like a new exercise does today.

Each row also has a **Finished** switch. It is setup, so it saves at once and needs a
connection. Photos and notes stay as they are.

## 4. Managing the list

In **Manage habits**, the Amount settings get a switch: **Pick from a list**, with the
hint `Name what you did, e.g. a book or a topic`. It saves with the other settings.

When the switch is on, the habit gets a **List** section:

- A text box that takes one name per line, so the user can paste all their books at
  once. Names already in the list are skipped, and a message says how many.
- Rename, **Finished** or **Reopen**, and Delete.
- Delete is disabled on an item that an entry uses, with the reason beside it:
  `Used in 5 entries. Mark it finished instead.`

Turning the switch off hides the list and brings back the plain amount field. The
items and the names on past days stay stored. Turning it on again shows them.

## 5. Where names show

| Place | Change |
|---|---|
| Grid cell | The number, as today. A screen reader also hears the names |
| Weekly, Consistency, chart | None |
| Journal card | One line per item: `Atomic Habits · 2 chapters` |
| Journal, one-line days | `Book reading (Atomic Habits · 1 chapters)` |
| Sync sheet | `New list item · Caching` |

The unit prints as the user typed it, as today. The app does not change "chapters"
to "chapter".

An entry can name an item that no longer exists, for example if another phone logged
it offline while this one deleted it. The row then reads `Removed item`, and its count
still scores.

## 6. Store and offline

| Action | Offline |
|---|---|
| Log an item, change a count | Yes, part of the entry |
| Add a new name | Yes, a new outbox operation `item.create` |
| Rename, Finished, Reopen, Delete | Needs a connection, like other habit setup |

`item.create` follows `exercise.create`:

- The phone chooses the ID, so a retry finds its own row.
- The operation is queued before the entry that uses it, and is sent first.
- If two phones add "Caching" offline, the second one gets the first one's row. The
  phone keeps an alias from its own ID to the server's ID, and corrects the entries
  that still wait. If one entry then names the same item twice, the counts are added.
- If the habit was deleted on another device, the operation is dropped, together with
  its entries. If it fails for another reason, the sync sheet offers Retry and Discard.

The phone's copy gets `items` and `itemAliases`. Copies saved by an older build read
as empty until the next load. `sameContent` in `ops.ts` must also compare `items`, or a
changed book with the same count would look already synced.

**Conflict.** The newest edit wins per habit and day, as today. If two devices log
different books on the same day while offline, the older edit is dropped with the
existing message.

New store methods: `listItems`, `createItem(habitId, name, id?)`, `renameItem`,
`setItemFinished(id, date | null)`, `deleteItem`. A rename to a name already in the
list fails with `That name is already in the list.`

## 7. Tests

Unit tests come first (Vitest):

- The amount rule: add, change, remove, `unnamed`, decimals, and an amount below the
  sum of the counts.
- Quick changes, including fast taps and a delete when nothing is left.
- Suggestions: order, finished items, items already logged, the limit of 3.
- Names: exact match without case, pasted lines with blanks and duplicates.
- `normalizeEntry` and `normalizeHabit` with missing or malformed fields.
- Both stores and `offlineStore`: create offline, retry, the twin name with an alias
  and merged counts, a deleted habit, `sameContent`.
- A daily and a weekly list habit score the same as a plain amount habit.

Browser checks in demo mode, desktop and phone width:

1. Turn the list on, paste 5 books, and log a chapter from Today with one tap.
2. Type a new topic in the picker. The week goes from 0/3 to 1/3.
3. Undo, −, +, and Undo again.
4. Log two books and a photo in the day editor, then read them in the Journal.
5. Finish a book. It leaves the suggestions, and past days keep its name.
6. Open the picker from the desktop popover and from the phone sheet.
7. Turn the list off and on again. Past names are still there.

Demo mode has no server, so the unit tests cover the sync rules.

## 8. Files

| File | Change |
|---|---|
| `supabase/migrations/0008_habit_items.sql` | New |
| `src/lib/items.ts` | New: the amount rule, suggestions, totals, name matching |
| `src/lib/data/types.ts`, `normalize.ts` | `HabitItem`, `has_list`, `items` |
| `src/lib/data/supabaseStore.ts`, `localStore.ts` | The new methods |
| `src/lib/offline/ops.ts`, `sync.ts`, `offlineStore.ts`, `idb.ts`, `describe.ts`, `fakeRemote.ts` | `item.create`, aliases, the phone's copy |
| `src/lib/quick.ts`, `schedule.ts` | The item change, `has_list` in the settings |
| `src/lib/hooks/useHabitData.ts` | Items state and actions |
| `src/components/items/QuickItems.tsx`, `ItemPicker.tsx`, `ItemListEditor.tsx` | New |
| `TodayView.tsx`, `QuickPopover.tsx`, `QuickSheet.tsx`, `EntryDialog.tsx` | Use them |
| `ScheduleEditor.tsx`, `HabitManager.tsx`, `HabitTracker.tsx` | The switch, the List section, the picker |
| `HabitCell.tsx`, `JournalView.tsx` | Names |
| `src/lib/seed.ts`, `README.md` | A demo list, the documentation |

## Out of scope

- Total chapters per book, and progress such as 5/12.
- A photo or a note tied to one item.
- Covers, authors and links.
- A list for Tick or Workout habits.
- One list shared by two habits.
- A warning when the same topic is logged twice in a week.
- Changes to the user's own habits. The current System Design habit is a tick habit,
  and a switch to Amount would score its past ticks as 0. After the release, archive
  it and create a new one.
