# Mobile website — design

Date: 2026-12-17
Branch: `feature/mobile-website`
Piece 1 of 5 of the phone-app roadmap (see "Roadmap" at the end).

## Problem

The site works on a phone, but it was built for a wide screen:

- The header stacks a title row, a period row, a month/year picker and a
  sideways-scrolling tab strip — about a third of a phone screen before any
  habit shows.
- The Grid is a continuous month you drag sideways; on a phone you see six or
  seven narrow columns and a wide habit column.
- The entry dialog is a bottom sheet capped at 92% height; at the gym, with
  many sets, Save scrolls away.
- The Lifts exercise list is a fixed 256 px box above the chart.
- iPhones zoom into inputs under 16 px; nothing reserves space for the notch or
  the gesture bar; the status bar does not match the theme.

The user uses the phone for all four jobs: quick ticks, logging sets at the
gym, checking progress, and managing habits.

## Decisions (from the brainstorm)

| Question | Decision |
|---|---|
| App approach (whole roadmap) | Installable web app (PWA), later wrapped for Google Play as a Trusted Web Activity |
| Order | 1 mobile website → 2 PWA → 3 offline + sync → 4 reminders → 5 Play Store |
| Phone navigation | Bottom tab bar: Today · Grid · Lifts · Journal · More |
| Phone Grid | A day strip: 7 columns fill the screen, scroll with momentum, snap to a whole day |
| Extras in this piece | Swipe between days, haptic ticks, rest timer (auto-start) |
| Rest timer | Starts when ✓ logs a set; default 90 s; chips 60/90/120/180 s, remembered |
| Detailed grid on phones | Not offered |
| Grid quick controls on phones | A small bottom sheet instead of a popover |

## 1. When the phone layout applies

- **Phone layout:** viewport width below **768 px** (`(max-width: 767px)`).
  Desktop and tablets at 768 px and wider keep today's layout unchanged.
- One hook decides it: `useIsPhone(): boolean` in `src/lib/hooks/useIsPhone.ts`,
  built on `matchMedia("(max-width: 767px)")` with a change listener. It returns
  `false` during the first render (server render and hydration) and settles on
  the first effect, so there is no hydration mismatch.
- CSS-only differences use Tailwind's `md:` breakpoint (768 px) so the two
  agree.

## 2. Phone shell

### Bottom tab bar — `src/components/ui/BottomTabBar.tsx`

- Fixed to the bottom, full width, 56 px tall plus `env(safe-area-inset-bottom)`.
- Five slots, each an icon over a label, each slot ≥ 44 × 44 px, `role="tablist"`:
  **Today · Grid · Lifts · Journal · More**.
- When no habit tracks workouts (Lifts hidden today), the Lifts slot shows
  **Weekly** instead.
- The active tab uses the accent colour; the others use `text-muted`.
- Views that are not in the bar (Weekly, Consistency, and Lifts when replaced)
  are reached from More; when one of them is active, **More** shows as active.
- Main content gets bottom padding equal to the bar height so nothing hides
  under it.

### More sheet — `src/components/ui/MoreSheet.tsx`

A bottom sheet (the existing `Modal`) with, in order:

1. **Views:** Weekly, Consistency (and Lifts when it is not in the bar).
2. **Manage habits** (opens the existing `HabitManager`).
3. **Look:** theme and font (the existing `SettingsMenu` content, reused).
4. **Phone:** Vibration on/off, Rest timer on/off.
5. **Account:** the signed-in email and **Sign out**.

### Compact header

On phones `CalendarHeader` renders one row:

- Left: ‹ period › where the period is the selected day on Today
  ("Thu, Dec 17"), the 7 days on screen on Grid ("Dec 16 – 22"), the week on Weekly,
  the month on Consistency, and a plain title on Journal and Lifts.
- Right: **Today**.
- Gone on phones: the "Habit Journal" title row, the month and year selects,
  the Compact/Detailed switch, the view tabs and the Habits button (all moved to
  the bar or More).
- The demo-mode banner shrinks to one line: "Demo mode — data stays in this
  browser."

### Phone basics (global)

- Safe areas: `viewport-fit=cover` in the viewport metadata; padding from
  `env(safe-area-inset-*)` on the header (top), the bar (bottom) and full-height
  sheets (top and bottom).
- Inputs, selects and textareas are at least **16 px** on phones, so iOS does
  not zoom on focus.
- Keypads: `inputMode="decimal"` for weights and amounts, `inputMode="numeric"`
  for reps.
- `touch-action: manipulation` on `body`, so double-tap does not zoom and taps
  are not delayed.
- No horizontal page overflow on any view (checked in the walkthrough).
- **Theme colour:** a `<meta name="theme-color">` that follows the theme's page
  colour — warm `#faf8f4`, light `#f7f8fa`, dark `#17181c`, midnight `#0d1117`.
  `SettingsSync` updates it when the theme changes; the no-flash script sets it
  before first paint.

## 3. Views on the phone

### Today

- **Swipe between days:** a horizontal swipe on the list moves one day (left →
  next day, right → previous day). The rule lives in a pure function
  `classifySwipe({ dx, dy, dt }): "left" | "right" | null` in
  `src/lib/gestures.ts`:
  - `|dx| ≥ 60 px`, and
  - `|dx| ≥ 1.5 × |dy|` (mostly horizontal), and
  - `dt ≤ 600 ms`.
  Anything else is `null`, so vertical scrolling is untouched.
  A swipe that starts on an input, a button row or a chip row is ignored.
- The ‹ › buttons and **Today** keep working.
- Ticks call `haptic("tick")` (section 4).

### Grid → day strip — `src/components/calendar/PhoneGrid.tsx`

- **One long strip of days** with native momentum scrolling, the same range the
  desktop Grid uses (`range`, `growRange`, `goToDate` in `HabitTracker`). Seven
  day columns share the width left of a fixed ~100 px habit column: each is
  `calc((100cqw - 100px) / 7)`, and the scroller is a size container, so 390 px
  and 412 px phones both show 7 whole days. The day row stays fixed on top
  while the strip scrolls vertically.
- **Snap:** `scroll-snap-type: x mandatory` on the scroller and
  `scroll-padding-left: 100px`, so when a scroll ends the left edge of the day
  area is a whole day. The snap targets are invisible full-height marks, one
  per day, not the sticky day row: in Chrome the sticky row stopped snapping
  once the rows scrolled up past its unstuck place (about 50 px), so Chrome
  seems to skip a target that is off screen on the other axis.
- **Header:** the 7 days on screen, `formatWeekShort(leftmost visible day)`
  ("Dec 16 – 22"), updating as the strip scrolls; the leftmost day is the
  `anchor` the desktop Grid already reports. ‹ › scroll 7 days (smooth) from the
  leftmost day (`stepTarget` in `src/lib/dayStrip.ts`). **Today** scrolls this
  week's Monday to the left edge; the Grid opens there too, first time and on
  every return to the tab. On a phone, ‹ › and Today do not set the label
  first: the strip's scroll reports drive it, so it never names the target week
  before the strip gets there. (The desktop names the target month at once.)
- **Consistency follows the Grid:** the Grid's leftmost day is `anchor`, and
  Consistency shows `anchor`'s month, so after the Grid it shows the month of
  the Grid's leftmost day. That is how the desktop already works; we keep it.
- **Loading more days:** near the right end, as on the desktop. Near the left
  end, only once the strip is at rest (`scrollend`, or, where `scrollend` is
  missing, 150 ms without a scroll event and with no finger on the strip, since
  a finger that holds the strip still sends no scroll events either), within a
  wider margin (`REST_EDGE_PX`,
  1800 px, about 43 days at 390 px). After the prepend the hook scrolls the
  remembered leftmost day back to the left edge. Both rules exist because the
  browser animates the strip to its snap point after every drag, toward a fixed
  `scrollLeft`: a correction made during that animation was undone (the strip
  leapt 60 days), and when the strip was at rest Chrome sometimes re-snapped to
  the same day by itself, so a relative `+= added × width` counted twice. The
  scroll listener reads the days from a ref that changes in the same commit as
  the restore, so the restore's scroll event never indexes the old days.

  The cost of loading only at rest: two quick flings toward the past can reach
  the first loaded day before the strip stops, and the strip stops there; the
  next 60 days load at once and the place is kept, with no jump. We accept this
  hard stop, about once per 60 days of fast scrolling back, because a load made
  while the snap animation runs gets undone, which is a 60-day jump.
- **Shared scroll hook:** `src/lib/hooks/useDayScroller.ts` holds what both
  grids do: keep the place on a prepend, report the leftmost visible day, ask
  for more days near either end, and `scrollToDate`. Its maths is pure and
  tested in `src/lib/dayStrip.ts`. The desktop's mouse drag-to-pan stays in
  `CalendarGrid`, and the desktop path is unchanged.
- Habit column: picture (28 px) or colour dot, a truncated name, and a second
  line with **this week's** result for weekly habits ("2/4", "9/15") or the
  existing subtitle for others. Each Sunday cell of a weekly habit shows that
  week's result pill, as on the desktop (`gridWeeks` in `src/lib/schedule.ts`).
- Cells reuse `HabitCell` in compact mode (marks, fills, off-day hatching).
  - One tap: plain check habit → toggle (with Undo, as now).
  - Habits with splits or an amount → **QuickSheet**: the same chips /
    `AmountInput` / "Open entry" as `QuickPopover`, in a small bottom sheet,
    outside the scroller.
  - Long-press (500 ms) → full entry. The ⤢ corner button is not rendered on
    phones.
  - A drag never ticks a cell or opens an entry: the browser sends no click
    once a finger pans, and the long-press timer stops on `pointercancel` or a
    move over 8 px.
  - Future days open the entry, as now.
- `touch-action: pan-x pan-y pinch-zoom` on the scroller and
  `overscroll-behavior-x: contain`; the document never scrolls sideways.
- The day-total chart sits below, spans every day and scrolls with the
  columns, at a fixed 120 px height; its "Day total" label stays fixed on the
  left. The resize handle is not rendered on phones.

### Entry dialog

- On phones it opens as a **full-height sheet** (`100dvh`), with:
  - a fixed header (habit picture, name, date, Close) under the top safe area;
  - a fixed footer (Save, Close, Delete) above the bottom safe area;
  - the body scrolling between them.
- Workout set rows: − / + and ✓ at 44 px; weight `inputMode="decimal"`, reps
  `inputMode="numeric"`; fields at 16 px.
- Desktop keeps the current side drawer.

### Lifts — phone layout

- The exercise list becomes an **"Exercise: <name> ▾"** button that opens a
  bottom sheet listing exercises grouped by split, each with its best and last
  date (the same `liftGroups` data).
- The chart takes the full width; the range buttons sit under it.
- History rows stack: date and split on the first line, sets (and ★ PR) on the
  second. Personal bests stack the same way. No horizontal scroll.

### Journal, Weekly, Consistency, Manage habits

- Journal: the habit filter is full width.
- Weekly: the table fits 390 px — habit column ~100 px with picture + truncated
  name, 7 day columns, the Week column narrowed.
- Consistency: tighter horizontal padding only.
- Manage habits: full-height sheet; schedule and tracking segmented controls
  wrap onto their own rows; day toggles ≥ 44 px.

## 4. Gym extras

### Haptics — `src/lib/haptics.ts`

```ts
type HapticKind = "tick" | "set" | "timer";
export function haptic(kind: HapticKind): void;
// tick → 12 ms, set → 18 ms, timer → [200, 100, 200, 100, 400]
```

- Does nothing when the Vibration setting is off or `navigator.vibrate` is
  missing (iPhone browsers, most desktops). Never throws.
- Called on: a quick tick or untick (Today, Grid, QuickSheet), a split chip, a
  set confirmed with ✓, and the rest timer reaching 0.

### Rest timer

- **State:** a persisted zustand store `src/lib/store/restTimer.ts`:
  `{ endsAt: number | null; seconds: 60 | 90 | 120 | 180; start(): void;
  addThirty(): void; stop(): void; setSeconds(s): void }`. Default 90.
  It stores the end time (epoch ms), never a running counter.
- **Pure maths** in `src/lib/restTimer.ts`: `remaining(endsAt, now)` (whole
  seconds, ≥ 0), `isDone(endsAt, now)`, `format(seconds)` ("1:12").
- **Auto-start:** tapping ✓ on a set (unconfirmed → confirmed) calls `start()`
  when the Rest timer setting is on. Typing does not start it. Unconfirming a set
  does not stop it.
- **Pill** `src/components/entries/RestTimerPill.tsx`, mounted once in
  `HabitTracker`:
  - phones: fixed above the bottom bar (and above an open sheet's footer);
    desktop: bottom-left, clear of toasts;
  - shows "Rest 1:12", **+30 s**, **Stop**, and a row of the four duration chips
    when tapped;
  - updates every 250 ms while visible; on `visibilitychange` it recomputes
    from `endsAt`;
  - at 0: `haptic("timer")`, shows "Rest done" for 5 s, then clears `endsAt`.
- Known limit: while the screen is locked or the browser is in the background,
  the page cannot vibrate at 0. It shows the right time on return. A locked-screen
  alert arrives with piece 4 (notifications).

### Settings additions

`useSettings` gains `vibration: boolean` (default `true`) and
`restTimer: boolean` (default `true`) with setters, persisted with the rest.
On phones both switches live in the More sheet; on desktop the existing Look
menu (`SettingsMenu`) gains the Rest timer switch (Vibration is hidden there,
because desktops cannot vibrate).

## 5. Testing

- **Vitest (pure logic):**
  - `classifySwipe`: thresholds, diagonal drags, slow drags, both directions.
  - `weekStart` / `weekDays` / `shiftWeek`: Monday start, a week across
    31 Dec → 1 Jan 2027, a week across a month end.
  - The day strip (`dayStrip.ts`): leftmost visible day, scroll targets, edge
    margins, the ‹ › step; `gridWeeks` for the weekly pills.
  - `remaining` / `isDone` / `format`, `addThirty` maths.
  - `haptic`: calls `navigator.vibrate` with the right pattern when on; no call
    when off; no throw when `vibrate` is missing (stubbed `navigator`).
- **Browser walkthrough (demo mode only),** Playwright with mobile emulation —
  Pixel 7 (412 × 915) and iPhone 14 (390 × 844), `hasTouch`, `isMobile`:
  - bottom bar tabs and More sheet; Lifts/Weekly slot swap;
  - Today swipe (CDP touch events) changes the day; vertical scroll does not;
  - Grid day strip: a slow drag and a fling settle on a whole day, the header
    names the 7 days, ‹ › move 7 days, Today and a return to the tab land on
    Monday, more days load at both ends without a jump, a drag from a cell
    neither ticks nor opens it, vertical scroll keeps the day row on top; tap
    tick + Undo, QuickSheet for Gym and DSA, long-press opens the entry;
  - entry sheet: header and footer stay fixed while the body scrolls; log a set
    → the rest timer pill appears and counts; +30 s; Stop;
  - Lifts exercise sheet and stacked history;
  - every view: `scrollWidth ≤ innerWidth`; every input's computed font-size
    ≥ 16 px;
  - theme-color meta changes with the theme.
- **Desktop regression at 1280 px:** the existing desktop walkthrough items still
  pass (header, tabs, month grid, popover, side drawer).
- Checks on every task: `npm test`, `npx tsc --noEmit`, `npm run lint`; plus
  `npm run build` at the end.

## 6. Files

New: `src/lib/hooks/useIsPhone.ts`, `src/lib/gestures.ts`,
`src/lib/haptics.ts`, `src/lib/restTimer.ts`, `src/lib/store/restTimer.ts`,
`src/components/ui/BottomTabBar.tsx`, `src/components/ui/MoreSheet.tsx`,
`src/components/calendar/PhoneGrid.tsx` (first `WeekGrid.tsx`), `src/lib/dayStrip.ts`,
`src/lib/hooks/useDayScroller.ts`, `src/components/calendar/QuickSheet.tsx`,
`src/components/entries/RestTimerPill.tsx`, `src/components/lifts/ExercisePicker.tsx`,
with tests next to the pure modules.

Changed: `layout.tsx` (viewport-fit, theme-color), `globals.css` (safe areas,
16 px inputs, touch-action), `SettingsSync.tsx`, `store/settings.ts`,
`HabitTracker.tsx`, `CalendarHeader.tsx`, `TodayView.tsx`, `HabitCell.tsx`,
`CalendarGrid.tsx` (desktop only path kept), `Modal.tsx` (full-height variant),
`EntryDialog.tsx`, `WorkoutLog.tsx`, `LiftsView.tsx`, `WeeklyView.tsx`,
`JournalView.tsx`, `ConsistencyView.tsx`, `HabitManager.tsx`, `dates.ts`,
`README.md`.

No database change; shipping is a merge.

## 7. Build order

1. `useIsPhone`, safe areas, base phone CSS, theme-color.
2. Bottom tab bar, More sheet, compact header.
3. Today swipe, haptics, Vibration setting.
4. Grid week pages and QuickSheet (the week pages later became the day strip).
5. Full-height entry sheet, keypads, bigger set controls.
6. Rest timer.
7. Lifts phone layout.
8. Weekly, Journal, Consistency and Manage-habits tweaks; full phone + desktop
   walkthrough; README.

## Out of scope (later pieces)

- **2 — Installable app:** manifest, PNG icons (192, 512, maskable), service
  worker app shell, install prompt, splash.
- **3 — Offline logging + sync:** local cache, outbox for writes and photos,
  sync badge, conflict rule (last write wins per habit/day).
- **4 — Daily reminders:** Web Push (VAPID), push subscriptions table, a
  Supabase scheduled function; also a locked-screen alert for the rest timer.
- **5 — Google Play:** Trusted Web Activity built with Bubblewrap, Digital Asset
  Links (`/.well-known/assetlinks.json`), store listing; needs the user's Play
  developer account.
