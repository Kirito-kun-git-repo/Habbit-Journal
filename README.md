# Habit Journal

A habit tracker that remembers what actually happened. Rows are habits, columns
are days, and any completion can carry a photo and a note. A habit can be daily,
due on fixed weekdays, or a weekly target. A day can record a tick, a typed
amount, or a gym session with every set.

## The grid is one continuous stream

Days run unbroken across month boundaries — scroll (two-finger swipe, trackpad,
or drag anywhere on the grid) and the calendar keeps going in both directions.
Month bands sit above the day numbers so you always know where you are, and the
header names whichever month is at the left edge.

The window starts at ~100 days around today and grows by 60 at whichever edge
you approach, capped at 900 days so a long pan can't grow the DOM forever.
On the desktop, prepending offsets `scrollLeft` by exactly what was added, so the
day under your cursor doesn't jump (the phone puts the day back by date instead,
see *Phone*). **"This month"** snaps back to the 1st of the current month
whenever you drift. A phone gets the same stream, seven days to a screen (see
*Phone*).

## Day total

A chart sits under the habits, one bar per day. Each bar is **stacked out of
the habits that earned it**: every habit **due that day** owns an equal slice of
the day, scaled by how much of it got done, in that habit's own colour. So the
stack height is the day's completion and each band shows who contributed.

Daily habits are always due. A weekday habit is due on its listed days only.
Weekly habits never appear in the chart, because they score a week, not a day.
A day with no due habits draws no bar.

A line **rides along the tops of the bars**, lifted a few pixels clear so it
reads as sitting on them rather than cutting through, with a dot at each day.
An arrow at the top of the label column gives the direction — the last 7 days with something due
against the 7 before. Direction only: the bars already say how much by.

**Drag the chart's top edge** to resize it, 96px to 460px; the height is
persisted with the other appearance settings.

The chart always sits on the bottom edge of the screen. An explicit `1fr`
spacer row takes up whatever height the habits leave, so with three habits the
chart is still at the bottom rather than floating under the last row; once the
habits overflow, the spacer collapses and `sticky bottom-0` keeps the chart
in place while the rows scroll under it. Days
with nothing logged draw no bar at all — a minimum-height stub reads as noise
and leaks out from under the sticky label column.

## Today's column

Today's column is the one you're meant to fill, so it gets the strongest
treatment on the page: a solid accent header reading **TODAY** in white, a tint
behind the whole column, and accent rails down its left and right edges that
run unbroken from the header through the habit rows and into the chart. Rails
rather than a ring per cell — a ring on every cell stacks into a ladder of
boxes and reads as noise instead of one focal column.

## Appearance

Theme and typeface live in a Zustand store (`src/lib/store/settings.ts`),
persisted to localStorage and mirrored onto `<html data-theme data-font>`. An
inline script in the layout applies them before first paint, so there's no flash
of the wrong theme.

- **Themes** — Warm paper, Light, Dark, Midnight.
- **Typefaces** — Inter, Montserrat, Poppins, Lexend, Courier Prime.

Habit colours are a single hex each. The lighter tones a cell needs are mixed in
CSS with `color-mix()` against the current surface, so one habit colour reads
correctly in every theme without being recomputed.

## Pictures

Three different kinds, deliberately:

- **Identity pictures** — one per habit and one per subtask, set in the Habits
  panel (you can attach one to a new habit *before* it exists; the upload
  returns a path and the create call carries it). Without one, the habit's
  colour dot stands in — same footprint, so rows stay aligned.

  Sizes are chosen so a picture reads as a picture: 40px in the compact grid
  (56px rows) and 64px in the detailed grid, 44px on the drawer header. Subtask
  pictures fill the drawer at their **own aspect ratio** — no fixed 4:3 box, so
  a 9:16 portrait isn't letterboxed — capped at 360px tall. Tapping any of them
  opens a full-screen `contain` view.
- **Covers** — one per book or topic in a list, optional, on
  `habit_items.image_path`. Pick one beside a new name in the picker, or tap the
  picture box in the day editor or in Manage habits. It shows beside the name,
  and in the Detailed grid and the phone grid on a day with no photo of its own.
  A completed day whose book has a cover gets its own card in the Journal.
  Covers need a connection.
- **Day photos** — the existing one-per-entry photo on `habit_entries`,
  attached in the drawer as evidence of a particular day.

All of them live in the same private `habit-photos` bucket, keyed by user id in
the first path segment, so the storage policies already cover them. Replacing or
deleting an identity picture removes the old object; deleting a habit clears its
own picture, its subtasks' and its covers too, since a DB cascade doesn't reach storage.

## Habits, subtasks, and colour

A habit can hold **subtasks**. Each one is worth an equal share of that day, so
a Workout with `Warm up / Main lift / Stretch` sits at 67% once two are ticked.
A habit with no subtasks stays a single tick.

- The grid shows a part-finished day as `2/3` over a bar that fills from the
  bottom by the same fraction.
- The Consistency percentage gives **fractional credit** — half-done all month
  reads as 50%.
- **Streaks stay binary**: a day counts only when every subtask is done.
- Adding a subtask re-scores history against the habit as it exists now, so a
  previously complete day becomes partial. Deleting one does the reverse; ids
  left behind by a deleted subtask are ignored rather than stored forever.

Each habit picks a **colour**: twelve vibrant presets for speed, plus a
hue/saturation/lightness picker for anything else, so twelve habits isn't a
ceiling. Saturation and lightness are clamped to the band where a colour still
works as a habit colour — bright enough to carry, dark enough for a white check
mark to survive on it. The colour carries through the grid, weekly view, journal
cards, consistency bars, and the entry drawer.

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

The amount field keeps exactly what you type, including leading zeros and
decimals. The app stores the value rounded to 2 decimals. Weekly amount totals
round to 2 decimals before they are compared to the target, so 0.1 + 0.2 counts
as 0.3.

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

## Lists: books and topics

Turn on **Pick from a list** for an amount habit to name what it counts. Reading
counts chapters and names the book. System design counts topics and names each
one. The amount stays the score, so streaks, the chart and weekly totals work as
for any amount.

- **Quick log.** The Today tab, the grid popover and the phone sheet show what
  the day has, with − and +, and up to three suggestions: the last logged first,
  then names never logged. One tap logs one. **Choose…** opens the whole list.
- **New names.** Type one in the picker and it joins the list and is logged. This
  works offline. To add many at once, paste them under **Manage habits**, one per
  line. Pasting needs a connection.
- **A name that fails.** If a new name cannot sync, the day that uses it waits.
  Tap the sync badge: **Retry** sends both, and **Discard** keeps the amount
  without the name.
- **Finished.** A finished book leaves the suggestions and keeps its past days. An
  item that an entry uses can be finished, not deleted.
- **No name.** An amount logged before the list was on has no name. It still
  counts, and you can lower it.
- Turning the list off keeps the names. Turning it on again shows them.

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

## Quick ticks

- **Today** is the first tab. It lists the habits due on the selected day, then
  this week's weekly habits, then the weekday habits that are off that day
  (folded). Tap the round button to tick, a chip to tick a subtask, or − / + to
  change an amount. In this tab, ‹ › step one day.
- In the **grid**, a tap on a past or today cell ticks a plain habit straight
  away. A habit with subtasks, an amount or a workout opens a small popover at
  the cell.
- A day that hasn't come yet can't be ticked or opened, in any view, and the
  Today tab stops at today. An entry already on a future day opens only to be
  deleted.
- The day changes at midnight. When you come back to an app left open
  overnight, Today and Weekly go to the new day.
- The ⤢ corner button opens the full entry. It shows on hover in Compact mode
  and always in Detailed mode. On touch, a 500 ms long-press does the same.
- In the **grid**, drag a filled cell along its row to move the entry, photos
  included, to an empty day up to today. On touch, hold the cell for 500 ms,
  then drag. The toast has **Undo**. If another device filled that day first,
  the entry goes back to the day it came from.
- Every quick change raises a toast with **Undo** for 5 seconds. A habit has one
  live Undo toast per habit and day. It restores the entry as it was before the
  latest quick change.
- Writes to one entry are queued per habit and day, so fast double taps settle
  in order.
- An amount saves 600 ms after the last tap, so tapping + five times sends one
  write.
- Unticking keeps photos, the note and the amount. Unticking a split of a
  workout habit (or a workout habit with no splits) also removes that split's
  logged sets, and Undo brings them back. A habit that is no longer tracked as
  Workout keeps its sets. If the entry then holds nothing at all, the app
  deletes it, so no grey "logged" dot is left behind.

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
  A set with typed numbers is always logged, and ✓ never turns one off. ✕ leaves
  a set out.
- **No sets.** An exercise you save with no sets stays in the entry and copies to
  the next session. It reads "No sets logged" and never counts in Lifts, PRs or
  volume. Remove its last row to take it out.
- **Incomplete sets.** A weight with no reps can't be saved. The first Save warns
  and keeps the entry open, and **Save anyway** drops that set.
- **PRs.** A set is a PR when its weight beats every earlier date and every
  earlier set of the same session. A tie is not a PR. Bodyweight sets compare
  reps. The first session of an exercise shows no PRs.
- **Volume** is Σ weight × reps: 60×10 + 65×8 + 70×6 = 1,540 kg.
- Exercises live in their own table, so one name is shared across splits and
  days. Sets live as JSON in the entry row, so one upsert saves the whole day or
  nothing. Deleting a split in the Habits panel hides its blocks in the entry
  but keeps them in storage, so lift history survives. Unticking a split — in
  the entry or with a quick tick — drops that day's sets for it; a quick untick
  can be undone from its toast.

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
- Lifts lists only logged exercises. In **Manage habits**, open a workout habit
  and tap **Exercises** to see every one, and tap a name to rename it. All
  workout habits share the list. An exercise that an entry uses can't be
  deleted, because the entry would lose its name.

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

## Phone

Below 768 px the app switches to a phone layout. One hook, `useIsPhone()`,
decides it in JS, and CSS uses Tailwind's `md:` breakpoint at the same width,
so the two agree. At 768 px and wider nothing changes.

- **Bottom tabs** — Today · Grid · Lifts · Journal · More. While no habit
  tracks workouts, the Lifts slot shows Weekly. More holds Weekly,
  Consistency, Manage habits, the Look settings, the phone switches, Install
  app (see *Phone app (PWA)*) and Sign out. The header is one row: ‹ period ›
  and Today.
- **Day strip** — the Grid is one long strip of days, seven to a screen beside
  a fixed habit column. It scrolls sideways with momentum, and when it stops it
  snaps so a whole day sits against the habit column. The header names the
  seven days on screen. ‹ › move seven days; Today, and every return to the
  tab, put this week's Monday at the left edge. More days load near either end
  without a jump: earlier days load once the strip is at rest (no finger on it,
  no snap running), because a snap in progress would undo the correction. Weekly habits show this week's tally
  and a result pill on each Sunday. One tap ticks a plain habit; a habit with
  splits or an amount opens a small sheet; a 500 ms long-press opens the entry;
  a drag only scrolls. A day with photos shows the first one in its cell, with
  the mark on top and "+1" for one more. The Detailed grid is desktop only.
- **Swipe** — on Today a sideways swipe moves one day: left is the next day,
  right the previous one. A swipe counts when the finger moves at least 60 px,
  at least 1.5 times as far sideways as up or down, within 600 ms. Anything
  else is a scroll. A swipe that starts in a text field, or on a row of chips
  or an amount control, is ignored; one that starts on a card counts, and never
  presses it.
- **Entry sheet** — the entry opens full height. The header and the Save row
  stay put while the body scrolls. Set rows have 44 px − / + and ✓ buttons,
  and the weight and reps fields open number keypads.
- **Haptics** — a short buzz on a quick tick, a split chip and a logged set,
  and a long one when a rest ends. The Vibration switch in More turns them
  off. iPhone browsers have no vibration API, so they stay silent.
- **Rest timer** — ✓ on a set starts a 90 s rest. A pill above the tab bar
  shows the count, +30 s and Stop. Tap the time to pick 1:00, 1:30, 2:00 or
  3:00; the pick restarts the rest and is kept for the next set. The store
  keeps the end time, not a counter, so a reload or a phone that slept shows
  the right time. At 0 it buzzes and reads "Rest done" for 5 seconds. The Rest
  timer switch is in More, and on a desktop in the Look menu, where the pill
  sits bottom-left. On a phone the views and sheets leave room for the pill:
  under a bottom or side sheet it drops to the screen edge, and the sheet's
  bottom padding keeps every control clear of it.
- **Toasts** — they sit just above the tab bar, and above the rest-timer pill
  while it shows. While a sheet or the keyboard is up they move to the top, so
  they never cover a sheet's controls.
- **Known limit** — while the screen is locked or the browser is in the
  background, the page cannot buzz at 0. It shows the right time when you come
  back. A locked-screen alert needs notifications, which come in a later piece.

Inputs are 16 px on phones, so iOS does not zoom in on focus. The layout keeps
clear of the notch and the gesture bar (`viewport-fit=cover` and
`env(safe-area-inset-*)`), and the browser bar takes the theme's page colour
through `<meta name="theme-color">`.

## Phone app (PWA)

Habit Journal installs as an app: its own icon on the home screen, full
screen, no browser bar. It is the same website. A manifest and a service
worker make it installable.

- **Android (Chrome)** — More → **Install app** (Look → **Install app** at
  tablet width). From the third day you open the site, Today also shows a
  banner at its end with **Install**. Chrome's own menu → *Install app* works
  too.
- **iPhone and iPad (Safari)** — Safari has no install prompt. More →
  **Install app** (Look → **Install app** at tablet width) shows the three
  taps: Share → *Add to Home Screen* → *Add*. On an iPhone, the same banner
  shows from the third day, with **How** in place of **Install**.
- **Desktop (Chrome, Edge)** — Look → **Install app**, or the install icon in
  the address bar.

The row and the banner show only while this browser can install the app,
and never in the installed app. The banner shows once: ✕, or using it, puts
it away for good. A visit counts once per day, so three reloads in a minute
are one visit.

**Offline.** The app opens with no network, because the service worker keeps
the last page and its scripts, and the phone keeps a copy of your journal
(see *Offline logging* below). If you are signed in on this device, this phone
has no copy of your journal yet, and the session cannot be checked, it shows
"You're offline" with **Retry** instead of the sign-in page, and it retries by
itself when the network returns.

**Updates.** Every deploy serves a new `sw.js`, stamped with its version:
`VERCEL_DEPLOYMENT_ID` on Vercel, else `VERCEL_GIT_COMMIT_SHA`, else the
`BUILD_ID` environment variable (for hosts other than Vercel), else the build
time. Each Vercel deployment has its own id, so a redeploy of the same commit
also shows the toast.
The browser downloads the new worker in the background, and the app shows
**New version ready** with **Reload**. That toast stays until you press
Reload or ✕. Ignore it, and the new version starts the next time the app
opens fresh. Nothing reloads by itself.

The worker handles same-origin GET requests only:

| Request | Strategy |
|---|---|
| `/_next/static/**` | cache first |
| icons, the manifest | stale-while-revalidate |
| page loads | network first with a 3 s timeout, then the cached page |
| anything else, and Supabase | not handled |

The worker registers only in production builds, so `npm run dev` never
starts one. A worker from a production run stays in that browser for that
origin. The dev build unregisters it on its first load. Reload once. If
chunks still look stale, unregister it in DevTools → Application → Service
workers.

**Icons.** `src/app/icon.svg` and `scripts/icons/maskable.svg` are the
sources. `npm run icons` renders `public/icons/*.png` and
`src/app/apple-icon.png` with `sharp`, which Next.js already installs. The
PNGs are committed, so a build does not need the script.

**Trying it on this machine.** Service workers need a secure origin, and
`http://localhost` counts. Build and start in demo mode, then open
http://localhost:3100:

```bash
NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run build
NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npx next start -p 3100
```

### Offline logging

Logging works with no network: ticks, amounts, notes, workouts (with new exercises), new names in a list and entry photos save on the phone at once and sync when the network comes back. The phone keeps a copy of your journal in IndexedDB, so the app also opens offline.

- **Offline banner.** While the network is gone, a banner says *Offline — changes save on this phone and sync when you're back online.*
- **Sync badge.** ☁ N in the header counts the changes waiting to sync; a spinner shows while they send; "!" means one could not sync or the session ended. Tap it for the list, Retry/Discard, and Sync now.
- **Conflicts.** The newest edit wins per habit and day. Before it writes, the phone reads the server's row; if another device wrote it after your edit, the phone keeps that row and says so.
- **Setup needs a connection.** Adding, renaming, recolouring, reordering, archiving or deleting habits and subtasks, pasting names into a list, renaming, finishing or deleting a name in a list, changing their icons, and renaming or deleting exercises are greyed out with *Needs a connection* until the network comes back.
- **Signing out** with changes waiting asks first. "Sign out anyway" keeps them on this phone for your next sign-in here; the journal copy is deleted. Online, a sign-out ends your session on every device. Offline, or when the server cannot be reached, it ends the session on this phone only: the server never hears it, so this session's refresh token stays valid there, and your other devices stay signed in.

Known limits:

- **Two tabs** share one outbox, but each tab knows only the change its own tab is sending. A tap in one tab can merge into a change the other tab is sending. A delete can then be lost with no toast (the server keeps the row you deleted, and it comes back on the next reload), and a newer tap can get a false conflict toast.
- **A slow first load.** Each request has one deadline for the whole answer (10 s). Right after a sign-in the phone has no copy yet, so on a very slow link a large journal may not load until the signal improves.
- **A photo upload that fails with an error the app cannot sort** (not the network, not an ended session, not a deleted habit; for example a 403 from a proxy) drops the photo: it leaves the phone and its entry, and the toast says *Photo could not upload*.

Code: `src/lib/offline/` (`ops.ts` the outbox rules, `idb.ts` the storage, `sync.ts` the engine, `offlineStore.ts` the store the app uses). Design: `docs/superpowers/specs/2026-12-18-offline-sync-design.md`.

## Running it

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
last session, PRs, volume and lift points, the normalizers that read old rows,
the swipe rule, the day strip's scroll maths, the Grid's weekly pills, the
rest-timer maths and store, haptics, the
service worker's version line, the manifest (`manifest.test.ts`), the
saved-session read (`storedUser.test.ts`), the offline gate, the install rules and the update watch,
the worker's request rules (`swBehaviour.test.ts`), and the offline layer: the
outbox rules, the sync engine against a fake backend, and the phone's storage
on `fake-indexeddb`. The suite needs Node ^20.19 or >=22.12, because Vite 7, which
Vitest runs on, needs it. The UI has no automated tests. Check it in demo mode
in a browser, at desktop and phone width. Check the service worker on a
production build (see *Phone app (PWA)*).

## Connecting Supabase

1. Create a project at supabase.com.
2. Run `supabase/migrations/0001_init.sql` in the SQL editor. It creates
   `profiles`, `habits`, and `habit_entries` with indexes, the
   `(user_id, habit_id, date)` unique constraint, row-level security on every
   table, and a private `habit-photos` storage bucket scoped to `auth.uid()`.
3. Run `0002` to `0009` in order. Each one is safe to re-run. `0006` adds the
   schedule and tracking columns on `habits`, `amount` and `workout` on
   `habit_entries`, and the `exercises` table with its RLS policies. `0007` adds
   `archived_on` on `habits`. `0008` adds the `habit_items` table with its RLS
   policies, `has_list` on `habits` and `items` on `habit_entries`. `0009` adds the
   cover, `image_path`, on `habit_items`.
4. Add to `.env.local`:

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
   ```

The app picks the backend at import time from those variables — no code change.

## Deploying

Push to GitHub, import into Vercel, add the two environment variables, deploy.
No secrets are committed; the anon key is public by design and every table is
protected by RLS.

Run each new migration in the SQL editor **before** you deploy the code that
needs it. For this version that is `0009_item_covers.sql`: without it no cover
saves. The rest of this section is about `0008_habit_items.sql`. Old code works
on the new schema and ignores what it adds. New code without it cannot load the
journal from the server, and no entry syncs. Without `0007_archive_habits.sql`,
Archive fails.

`0006_schedules_amounts_workouts.sql` must be there too. Without it, entries
fail to save and the app fails to load.

## Layout

```
src/
  app/                     layout, globals, single entry point, icons,
                           manifest.ts, sw.js/route.ts (serves the worker)
  components/
    calendar/              CalendarGrid, CalendarHeader, HabitCell, DayTotalChart,
                           QuickPopover, MonthSelector, PhoneGrid, QuickSheet
    entries/               EntryDialog, AmountInput, QuickControls, WorkoutLog,
                           PhotoUploader, NotesEditor, EntryPhoto, RestTimerPill
    habits/                HabitManager, ScheduleEditor, EmptyState
    today/                 TodayView
    items/                 QuickItems, ItemPicker, ItemRows, ItemListEditor, ItemsContext
    lifts/                 LiftsView, LiftChart, ExercisePicker
    journal/  weekly/  consistency/
    ui/                    Button, Modal, Toast, Skeleton, ViewSwitcher, icons,
                           BottomTabBar, MoreSheet, RestTimerSetting, SwitchRow
    pwa/                   ServiceWorkerSetup, UpdatePrompt, OfflineScreen,
                           InstallRow, InstallBanner, IosInstallSheet
    sync/                  SyncBadge, SyncSheet, SignOutDialog
  lib/
    dates.ts               calendar-day helpers (ISO strings, never timestamps)
    dayStrip.ts            the Grid's strip: leftmost day, scroll targets, edge margins, ‹ › steps
    progress.ts            one day's fraction for a habit and its subtasks
    schedule.ts            due days, week progress, schedule-aware % and streaks
    quick.ts               one-tap merge and the untick rule
    items.ts               a list's amounts, suggestions, search and names
    keyedQueue.ts          runs writes for one habit and day in order
    debounce.ts            the 600 ms save delay of quick amounts, with a flush
    workout.ts             last session, PRs, volume, lift points
    stats.ts               completion percentage, current streak, best streak
    gestures.ts            the swipe rule: 60 px, mostly sideways, within 600 ms
    haptics.ts             vibration patterns; silent when the setting is off
    restTimer.ts           rest-timer maths: time left, done, clock text, +30 s
    phoneChrome.ts         the phone's bottom and top offsets for toasts and the rest pill
    themeColors.ts         each theme's page colour, for the browser's theme-color bar
    *.test.ts              Vitest unit tests, next to the code they cover
    data/                  HabitStore interface + Supabase and browser-local impls
    hooks/useHabitData.ts  habits, entries, exercises; optimistic writes, in-memory lookup
    hooks/useIsPhone.ts    true below 768 px, false on the first render
    hooks/useDayScroller.ts  both Grids' scrolling: keeps the place, names the day, loads more
    hooks/useSwipe.ts      touch handlers that feed the swipe rule
    hooks/useOnline.ts     online or offline, for the offline banner
    hooks/useInstall.ts    the install prompt, iPhone steps, banner visit days
    hooks/useSync.ts       runs the sync engine while the journal is open; its toasts
    offline/               the journal copy, the outbox and the sync engine
    pwa/                   worker source, install rules, offline gate, update watch
    store/                 persisted zustand stores: settings, rest timer
    supabase/client.ts
supabase/migrations/       schema, indexes, RLS, storage policies
public/icons/              app icons, 192 and 512 px, plain and maskable
scripts/                   make-icons.mjs (npm run icons), icons/maskable.svg
```

## Notes on dates

Entries are calendar days, not timestamps. Dates travel as `YYYY-MM-DD` strings
and `Date` objects are only ever built with the local `(y, m, d)` constructor —
`new Date("2026-08-23")` parses as UTC midnight and shifts a day in negative
offsets. Month lengths come from `new Date(year, month + 1, 0)`, so February and
leap years need no special casing.

## Data loading

One query each for habits, subtasks, exercises, lists and entries, then an in-memory
`entryMap[habitId][date]` the grid renders from — no request per cell. Setup
writes are optimistic and revert with a toast if the backend rejects them.
Logging writes go through the phone's outbox (see *Offline logging*).

A day's amount and workout live in the entry row (`amount`, and `workout` and
`items` as JSON), so one upsert saves the whole day or nothing. The Today view, the grid
popover and the entry drawer all write through the same optimistic
`saveEntry`. Writes to one entry go through a queue keyed by habit and day, so
two quick taps on the same cell are sent in the order they were made.
