"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CalendarGrid } from "@/components/calendar/CalendarGrid";
import { CalendarHeader } from "@/components/calendar/CalendarHeader";
import { PhoneGrid } from "@/components/calendar/PhoneGrid";
import { ConsistencyView } from "@/components/consistency/ConsistencyView";
import { EntryDialog, type EntryTarget } from "@/components/entries/EntryDialog";
import { FutureEntryDialog } from "@/components/entries/FutureEntryDialog";
import { RestTimerPill } from "@/components/entries/RestTimerPill";
import { EmptyState } from "@/components/habits/EmptyState";
import { HabitManager } from "@/components/habits/HabitManager";
import { ItemPicker } from "@/components/items/ItemPicker";
import { ItemsProvider, type ItemsValue } from "@/components/items/ItemsContext";
import { JournalView } from "@/components/journal/JournalView";
import { LiftsView } from "@/components/lifts/LiftsView";
import { SignOutDialog } from "@/components/sync/SignOutDialog";
import { SyncBadge } from "@/components/sync/SyncBadge";
import { SyncSheet } from "@/components/sync/SyncSheet";
import { BottomTabBar } from "@/components/ui/BottomTabBar";
import { MoreSheet } from "@/components/ui/MoreSheet";
import { GridSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { VIEWS, type ViewKey } from "@/components/ui/ViewSwitcher";
import { TodayView } from "@/components/today/TodayView";
import { WeeklyView } from "@/components/weekly/WeeklyView";
import { isDemoBackend, offlineStore, store, type Habit, type HabitItem, type SessionUser } from "@/lib/data";
import { journalStats } from "@/lib/dayLog";
import { useProfile } from "@/lib/hooks/useProfile";
import { ProfileDialog } from "@/components/profile/ProfileDialog";
import { phoneStart, stepTarget } from "@/lib/dayStrip";
import {
  addDays,
  addMonths,
  dateRange,
  daysBetween,
  formatDayShort,
  formatLongDate,
  formatMonth,
  formatShortDate,
  formatWeekRange,
  formatWeekShort,
  monthDays,
  monthStart,
  shiftWeek,
  startOfMonth,
  today,
  weekStart,
  type ISODate,
} from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { forgetThumbs } from "@/lib/photoCache";
import { type GridApi } from "@/lib/hooks/useDayScroller";
import { useHabitData } from "@/lib/hooks/useHabitData";
import { useBackClose } from "@/lib/hooks/useBackClose";
import { PHONE_QUERY, useIsPhone } from "@/lib/hooks/useIsPhone";
import { useOnline } from "@/lib/hooks/useOnline";
import { useSync } from "@/lib/hooks/useSync";
import { useToday } from "@/lib/hooks/useToday";
import { canLogOn } from "@/lib/moves";
import { MAIN_PAD_BOTTOM } from "@/lib/phoneChrome";
import { useSyncStatus } from "@/lib/offline/syncStatus";
import { describeQuick, type QuickChange } from "@/lib/quick";
import { useSettings } from "@/lib/store/settings";

// The grid is one continuous stream of days, on the desktop and on phones. It
// opens on a window around today and grows at whichever edge you scroll toward,
// capped so a long session of panning can't grow the DOM without bound.
const INITIAL_BACK = 60;
const INITIAL_FORWARD = 40;
const CHUNK = 60;
const MAX_DAYS = 900;

// Lifts is on offer only while some habit tracks workouts. A saved tab that is
// hidden, or no longer exists, falls back to the first tab that is on offer.
const LIFTS_HIDDEN: readonly ViewKey[] = ["lifts"];
const NONE_HIDDEN: readonly ViewKey[] = [];
const NOT_YET = "That day hasn't come yet.";

function visibleView(saved: ViewKey, hidden: readonly ViewKey[]): ViewKey {
  if (VIEWS.includes(saved) && !hidden.includes(saved)) return saved;
  return VIEWS.find((view) => !hidden.includes(view)) ?? "grid";
}

export function HabitTracker({ user, onSignedOut }: { user: SessionUser; onSignedOut: () => void }) {
  const { notify, dismiss } = useToast();
  const onError = useCallback((message: string) => notify(message, "error"), [notify]);
  // From the Install row, the Today banner or the browser's own menu.
  useEffect(() => {
    const onInstalled = () => notify("Habit Journal is installed", "success");
    window.addEventListener("appinstalled", onInstalled);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, [notify]);
  const data = useHabitData(user.id, onError);
  const { profile, change: changeProfile, flush: flushProfile, state: profileState } = useProfile(user.id, onError);
  const [profileOpen, setProfileOpen] = useState(false);
  useSync(user.id, data.habits);
  const [syncOpen, setSyncOpen] = useState(false);
  // Stable closers: Modal moves focus each time its onClose changes, and sync events re-render this often.
  const closeSyncSheet = useCallback(() => setSyncOpen(false), []);
  const [signOutAsk, setSignOutAsk] = useState(false);
  const [syncingFirst, setSyncingFirst] = useState(false);
  // True while a "Sync first" waits to sign out. Closing the dialog or "Sign out anyway" clears it.
  const signOutAfterSync = useRef(false);
  const unsynced = useSyncStatus((s) => s.ops.length);
  const { gridMode, setGridMode, view: savedView, setView } = useSettings();
  // A saved "lifts" shows Today while no habit tracks workouts. The saved value
  // stays, so the tab returns with the first workout habit.
  const hasWorkouts = data.habits.some((h) => h.tracking === "workout");
  const hiddenViews = hasWorkouts ? NONE_HIDDEN : LIFTS_HIDDEN;
  const isPhone = useIsPhone();
  const phoneDays = Number(useSettings((s) => s.phoneDays));
  // A phone opens on the Grid, whatever view it was left on: the Grid is its
  // home. Until the saved view is set to it, show it anyway, so no other view flashes.
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (window.matchMedia(PHONE_QUERY).matches) setView("grid");
    setOpened(true);
  }, [setView]);
  const view = isPhone && !opened ? "grid" : visibleView(savedView, hiddenViews);
  // On a phone, back from any other view shows the Grid. Back on the Grid leaves the app.
  useBackClose(() => setView("grid"), isPhone && view !== "grid");

  const [target, setTarget] = useState<EntryTarget | null>(null);
  // Stable: a name added or finished in the editor re-renders this, and focus must not move.
  const closeEntry = useCallback(() => setTarget(null), []);
  const [managerOpen, setManagerOpen] = useState(false);
  const closeManager = useCallback(() => setManagerOpen(false), []);
  const [moreOpen, setMoreOpen] = useState(false);
  const closeMore = useCallback(() => setMoreOpen(false), []);
  // Phones get the tab bar, the one-row header and a Grid seven days wide.
  // Logging saves on this phone offline; say so while the network is gone.
  const online = useOnline();

  // Continuous range for the grid.
  const [range, setRange] = useState(() => ({
    from: addDays(today(), -INITIAL_BACK),
    to: addDays(today(), INITIAL_FORWARD),
  }));
  // Whichever day sits at the grid's left edge — names the month in the header,
  // or on a phone the seven days on screen.
  const [anchor, setAnchor] = useState<ISODate>(() => startOfMonth(today()));
  const gridApi = useRef<GridApi>(null);

  const [weekStartISO, setWeekStartISO] = useState(() => weekStart(today()));
  // The day the Today view shows; its header arrows step one day.
  const [dayISO, setDayISO] = useState<ISODate>(() => today());
  // An app left open overnight still shows yesterday. When the user comes back,
  // Today and Weekly go to the new day, unless they were on some other one.
  const todayISO = useToday((now, before) => {
    setDayISO((current) => (current === before ? now : current));
    setWeekStartISO((current) => (current === weekStart(before) ? weekStart(now) : current));
  });
  const moreStats = useMemo(
    () => journalStats(data.habits, data.entryList, data.subtasksByHabit, todayISO),
    [data.habits, data.entryList, data.subtasksByHabit, todayISO],
  );
  // One day back or forward: the header arrows, and a swipe on the Today list.
  // It stops at today: nothing can be logged on a later day.
  const stepDay = useCallback(
    (delta: -1 | 1) =>
      setDayISO((current) => {
        const next = addDays(current, delta);
        return canLogOn(next, today()) ? next : current;
      }),
    [],
  );
  // One week back or forward: Weekly's arrows.
  const stepWeek = useCallback(
    (delta: -1 | 1) => setWeekStartISO((current) => shiftWeek(current, delta)),
    [],
  );

  const days = useMemo(() => dateRange(range.from, range.to), [range]);

  const anchorYear = Number(anchor.slice(0, 4));
  const anchorMonth = Number(anchor.slice(5, 7)) - 1;
  const monthDaysISO = useMemo(
    () => monthDays(anchorYear, anchorMonth),
    [anchorYear, anchorMonth],
  );

  const { loadRange } = data;
  useEffect(() => {
    void loadRange(range.from, range.to);
  }, [loadRange, range]);

  const growRange = useCallback((edge: "start" | "end") => {
    setRange((current) => {
      const span = daysBetween(current.from, current.to);
      if (span >= MAX_DAYS) return current;
      return edge === "start"
        ? { ...current, from: addDays(current.from, -CHUNK) }
        : { ...current, to: addDays(current.to, CHUNK) };
    });
  }, []);

  /**
   * Scroll to `date`, widening the window first if it falls outside it. The
   * desktop header names the target month at once. On a phone the strip's own
   * scroll reports name the days on screen, so the header never names the
   * target week before the strip gets there.
   */
  const goToDate = useCallback(
    (date: ISODate, align: "start" | "center" = "start") => {
      setRange((current) => {
        const from = date < current.from ? addDays(date, -CHUNK) : current.from;
        const to = date > current.to ? addDays(date, CHUNK) : current.to;
        return from === current.from && to === current.to ? current : { from, to };
      });
      if (!isPhone) setAnchor(date);
      // Wait for the widened range to render before scrolling to it.
      requestAnimationFrame(() => gridApi.current?.scrollToDate(date, "smooth", align));
    },
    [isPhone],
  );

  const { getEntry } = data;
  const openCell = useCallback(
    (habitId: string, date: ISODate, focus?: string) => {
      const habit = data.habits.find((h) => h.id === habitId);
      if (!habit) {
        notify("That habit no longer exists.", "error");
        return;
      }
      if (!canLogOn(date, today()) && !getEntry(habitId, date)) {
        notify(NOT_YET, "info");
        return;
      }
      setTarget({ habit, date, focus });
    },
    [data.habits, getEntry, notify],
  );

  // Today-view and one-tap changes save at once and offer Undo for a few
  // seconds. Undo puts back the entry exactly as it was before the tap.
  // Each Undo restores the entry as it was before its own tap, so an older Undo
  // would also wipe later taps on the same day. Keep one Undo toast per day.
  const undoToasts = useRef(new Map<string, number>());
  const { itemsByHabit, quickSave, restoreEntry, subtasksByHabit } = data;
  // A toast may name an item added a moment ago, after this callback was made.
  const itemsRef = useRef(itemsByHabit);
  itemsRef.current = itemsByHabit;
  const handleQuick = useCallback(
    async (habit: Habit, date: ISODate, change: QuickChange) => {
      if (!canLogOn(date, today())) {
        notify(NOT_YET, "info");
        return;
      }
      // A buzz the moment a finger ticks. An amount saves after a typing pause,
      // when a buzz would feel random, so it stays quiet.
      if (change.kind !== "amount") haptic("tick");
      const { ok, previous } = await quickSave(habit, date, change);
      if (!ok) return;
      const message = describeQuick(habit, previous, subtasksByHabit[habit.id] ?? [], change, itemsRef.current[habit.id]);
      const slot = `${habit.id}:${date}`;
      const older = undoToasts.current.get(slot);
      if (older !== undefined) dismiss(older);
      const id = notify(date === today() ? message : `${message} · ${formatShortDate(date)}`, "info", {
        label: "Undo",
        onClick: () => {
          if (undoToasts.current.get(slot) === id) undoToasts.current.delete(slot);
          void restoreEntry(habit.id, date, previous);
        },
      });
      undoToasts.current.set(slot, id);
    },
    [dismiss, notify, quickSave, restoreEntry, subtasksByHabit],
  );

  const { moveEntry } = data;
  const handleMoveEntry = useCallback(
    async (habitId: string, from: ISODate, to: ISODate) => {
      const name = data.habits.find((h) => h.id === habitId)?.name;
      if (!name || !(await moveEntry(habitId, from, to))) return;
      haptic("tick");
      // An older Undo would put an entry back on one of the two days.
      const slots = [`${habitId}:${from}`, `${habitId}:${to}`];
      for (const slot of slots) {
        const older = undoToasts.current.get(slot);
        if (older !== undefined) dismiss(older);
      }
      const id = notify(`Moved ${name} to ${formatShortDate(to)}`, "info", {
        label: "Undo",
        onClick: () => {
          for (const slot of slots) if (undoToasts.current.get(slot) === id) undoToasts.current.delete(slot);
          void moveEntry(habitId, to, from);
        },
      });
      for (const slot of slots) undoToasts.current.set(slot, id);
    },
    [data.habits, dismiss, moveEntry, notify],
  );

  const { archiveHabit, restoreHabit } = data;
  const handleArchive = useCallback(
    async (id: string) => {
      const name = data.habits.find((h) => h.id === id)?.name;
      if (!name || !(await archiveHabit(id))) return;
      notify(`Archived ${name}`, "info", { label: "Undo", onClick: () => void restoreHabit(id) });
    },
    [archiveHabit, data.habits, notify, restoreHabit],
  );

  // The picker for a quick log. The day editor shows the same search inline.
  const [picking, setPicking] = useState<{ habit: Habit; date: ISODate } | null>(null);
  const closePicker = useCallback(() => setPicking(null), []);
  const choose = useCallback((habit: Habit, date: ISODate) => setPicking({ habit, date }), []);
  const pickItem = (item: HabitItem) => {
    if (!picking) return;
    setPicking(null);
    void handleQuick(picking.habit, picking.date, { kind: "item", id: item.id, delta: 1 });
  };

  const { itemUsage, addItem, addItems, renameItem, finishItem, setItemCover, removeItem } = data;
  const lists = useMemo<ItemsValue>(
    () => ({
      itemsByHabit,
      usage: itemUsage,
      addItem,
      addItems,
      renameItem,
      finishItem,
      setItemCover,
      removeItem: (id) => void removeItem(id),
      choose,
    }),
    [addItem, addItems, choose, finishItem, itemUsage, itemsByHabit, removeItem, renameItem, setItemCover],
  );

  const isDayView = view === "today";
  const isWeekly = view === "weekly";
  // The phone's Grid names the seven days on screen, and its arrows move seven days.
  const isPhoneGrid = isPhone && view === "grid";
  const isGridLike = view === "grid" || view === "consistency";
  const periodLabel =
    view === "journal" || view === "lifts"
      ? null
      : isDayView
        ? (isPhone ? formatDayShort : formatLongDate)(dayISO)
        : isWeekly
          ? (isPhone ? formatWeekShort : formatWeekRange)(weekStartISO)
          : isPhoneGrid
            ? formatWeekShort(anchor, phoneDays)
            : formatMonth(anchorYear, anchorMonth);
  // How far the header arrows move, for their labels.
  const stepUnit = isDayView ? "day" : isWeekly ? "week" : isPhoneGrid ? `${phoneDays} days` : "month";

  const step = (delta: -1 | 1) => {
    if (isDayView) {
      stepDay(delta);
      return;
    }
    if (isWeekly) {
      stepWeek(delta);
      return;
    }
    if (isPhoneGrid) {
      goToDate(stepTarget(anchor, delta, phoneDays));
      return;
    }
    const next = addMonths(anchorYear, anchorMonth, delta);
    const first = monthStart(next.year, next.month);
    if (view === "grid") goToDate(first);
    else setAnchor(first);
  };

  /**
   * The "drifted while sliding" escape hatch: lands today mid-screen, or on a
   * phone puts this week's Monday at the left edge.
   */
  const goToToday = () => {
    const now = today();
    setDayISO(now);
    setWeekStartISO(weekStart(now));
    if (isPhoneGrid) goToDate(phoneStart(now, weekStart(now), phoneDays));
    else if (view === "grid") goToDate(now, "center");
    else setAnchor(startOfMonth(now));
  };

  const jumpToMonth = (year: number, month: number) => {
    const first = monthStart(year, month);
    if (view === "grid") goToDate(first);
    else setAnchor(first);
  };

  const signOut = async () => {
    try {
      await store.signOut();
      void forgetThumbs();
      onSignedOut();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not sign out.", "error");
    }
  };

  // Changes that never reached the server: ask before a sign-out leaves them behind.
  const handleSignOut = async () => {
    if (useSyncStatus.getState().ops.length > 0) {
      setSignOutAsk(true);
      return;
    }
    await signOut();
  };

  const closeSignOutAsk = useCallback(() => {
    signOutAfterSync.current = false;
    setSignOutAsk(false);
  }, []);

  const syncFirst = async () => {
    signOutAfterSync.current = true;
    setSyncingFirst(true);
    try {
      await offlineStore.syncNow();
    } finally {
      setSyncingFirst(false);
    }
    if (!signOutAfterSync.current) return;
    signOutAfterSync.current = false;
    if (useSyncStatus.getState().ops.length === 0) {
      setSignOutAsk(false);
      await signOut();
    } else {
      notify("Some changes could not sync yet. They stay on this phone.", "error");
    }
  };

  // Land on today each time the grid opens with something to show: mid-screen
  // on the desktop, this week's Monday at the left edge on a phone. The grid
  // remounts at scrollLeft 0 whenever you come back to it from another tab, or
  // when the window crosses the phone width. A layout effect, so neither the
  // first days of the strip nor a stale header label is painted first.
  const openedGrid = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (view !== "grid") {
      openedGrid.current = null;
      return;
    }
    const layout = isPhone ? `phone-${phoneDays}` : "desktop";
    if (openedGrid.current === layout) return;
    // The phone's first day: this week's Monday, or the days that end on today.
    const monday = phoneStart(today(), weekStart(today()), phoneDays);
    // The phone header names this week from the start, skeleton included.
    if (isPhone) setAnchor(monday);
    if (data.loading || data.habits.length === 0) return;
    openedGrid.current = layout;
    requestAnimationFrame(() => {
      if (isPhone) gridApi.current?.scrollToDate(monday, "auto");
      else gridApi.current?.scrollToDate(today(), "auto", "center");
    });
  }, [view, isPhone, phoneDays, data.loading, data.habits.length]);

  const noHabits = !data.loading && data.habits.length === 0;

  // The tab bar is fixed over the bottom edge, and the rest pill floats above it;
  // every view stops above both.
  const clearOfTabBar = isPhone ? { paddingBottom: MAIN_PAD_BOTTOM } : undefined;

  return (
    <ItemsProvider value={lists}>
      <div className="flex h-dvh flex-col">
        <CalendarHeader
          phone={isPhone}
          view={view}
          onViewChange={setView}
          hiddenViews={hiddenViews}
          periodLabel={periodLabel}
          showMonthSelector={isGridLike}
          year={anchorYear}
          month={anchorMonth}
          onMonthChange={jumpToMonth}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          onToday={goToToday}
          todayLabel="Today"
          prevLabel={`Previous ${stepUnit}`}
          nextLabel={`Next ${stepUnit}`}
          nextDisabled={isDayView && dayISO >= todayISO}
          gridMode={view === "grid" ? gridMode : null}
          onGridModeChange={setGridMode}
          onManageHabits={() => setManagerOpen(true)}
          email={user.email}
          profile={profile}
          onEditProfile={() => setProfileOpen(true)}
          onSignOut={() => void handleSignOut()}
          syncBadge={<SyncBadge phone={isPhone} onOpen={() => setSyncOpen(true)} />}
        />

        {isDemoBackend && (
          <p
            className={`shrink-0 border-b border-line bg-accent-tint px-4 py-1.5 text-center text-[13px] text-accent-strong sm:px-6 ${
              isPhone ? "truncate" : ""
            }`}
          >
            {isPhone
              ? "Demo mode — data stays in this browser."
              : "Demo mode — data is stored in this browser. Set Supabase env vars to persist to a real account."}
          </p>
        )}

        {!online && (
          <p
            role="status"
            className="shrink-0 border-b border-line bg-sunken px-4 py-1.5 text-center text-[13px] text-ink-soft sm:px-6"
          >
            {"Offline — changes save on this phone and sync when you're back online."}
          </p>
        )}

        <main className="flex-1 overflow-hidden" style={clearOfTabBar}>
          {data.loading ? (
            <GridSkeleton />
          ) : noHabits ? (
            <div className="h-full overflow-auto quiet-scroll">
              <EmptyState
                onAddHabit={() => setManagerOpen(true)}
                onSeeded={() => void data.reload()}
              />
            </div>
          ) : view === "today" ? (
            <div className="h-full overflow-auto quiet-scroll">
              <TodayView
                habits={data.habits}
                dateISO={dayISO}
                entryMap={data.entryMap}
                subtasksByHabit={data.subtasksByHabit}
                onQuick={handleQuick}
                onOpen={openCell}
                onStepDay={stepDay}
                name={profile.name}
              />
            </div>
          ) : isPhoneGrid ? (
            <PhoneGrid
              ref={gridApi}
              habits={data.habits}
              days={days}
              entryMap={data.entryMap}
              subtasksByHabit={data.subtasksByHabit}
              exercises={data.exercises}
              onOpenCell={openCell}
              onQuick={handleQuick}
              onMoveEntry={handleMoveEntry}
              onVisibleDateChange={setAnchor}
              onNeedMore={growRange}
              onDescribe={data.describeHabit}
              onManage={() => setManagerOpen(true)}
            />
          ) : view === "grid" ? (
            <CalendarGrid
              ref={gridApi}
              habits={data.habits}
              days={days}
              entryMap={data.entryMap}
              subtasksByHabit={data.subtasksByHabit}
              exercises={data.exercises}
              mode={gridMode}
              onOpenCell={openCell}
              onQuick={handleQuick}
              onMoveEntry={handleMoveEntry}
              onVisibleDateChange={setAnchor}
              onNeedMore={growRange}
              onDescribe={data.describeHabit}
              onManage={() => setManagerOpen(true)}
            />
          ) : (
            <div className="h-full overflow-auto quiet-scroll">
              {view === "journal" ? (
                <JournalView
                  habits={data.habits}
                  entries={data.entryList}
                  subtasksByHabit={data.subtasksByHabit}
                  exercises={data.exercises}
                  onQuick={handleQuick}
                  onOpenEntry={openCell}
                />
              ) : view === "weekly" ? (
                <WeeklyView
                  habits={data.habits}
                  weekStartISO={weekStartISO}
                  entryMap={data.entryMap}
                  subtasksByHabit={data.subtasksByHabit}
                  onOpenCell={openCell}
                />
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
                  habits={data.habits}
                  monthDaysISO={monthDaysISO}
                  entries={data.entryList}
                  subtasksByHabit={data.subtasksByHabit}
                  year={anchorYear}
                  month={anchorMonth}
                />
              )}
            </div>
          )}
        </main>

        <RestTimerPill />

        {target && !canLogOn(target.date, todayISO) && (
          <FutureEntryDialog
            habit={target.habit}
            date={target.date}
            onClose={closeEntry}
            onDelete={data.removeEntry}
          />
        )}

        {target && canLogOn(target.date, todayISO) && (
          <EntryDialog
            key={`${target.habit.id}|${target.date}`}
            target={target}
            entry={data.getEntry(target.habit.id, target.date)}
            subtasks={data.subtasksByHabit[target.habit.id] ?? []}
            history={data.entryList}
            exercises={data.exercises}
            onCreateExercise={data.addExercise}
            onClose={closeEntry}
            onSave={data.saveEntry}
            onDelete={data.removeEntry}
          />
        )}

        {picking && (
          <ItemPicker habit={picking.habit} date={picking.date} onPick={pickItem} onClose={closePicker} />
        )}

        <HabitManager
          open={managerOpen}
          habits={data.habits}
          subtasksByHabit={data.subtasksByHabit}
          onClose={closeManager}
          onAdd={data.addHabit}
          onRename={data.renameHabit}
          onRecolor={data.recolorHabit}
          onUpdateSettings={data.updateHabitSettings}
          onSetHabitImage={data.setHabitImage}
          onArchive={(id) => void handleArchive(id)}
          onRestore={(id) => void restoreHabit(id)}
          onDelete={data.deleteHabit}
          onMove={data.moveHabit}
          onAddSubtask={data.addSubtask}
          onRenameSubtask={data.renameSubtask}
          onSetSubtaskImage={data.setSubtaskImage}
          onDeleteSubtask={data.deleteSubtask}
          exercises={data.exercises}
          entries={data.entryList}
          onRenameExercise={data.renameExercise}
          onDeleteExercise={(id) => void data.deleteExercise(id)}
        />

        <SyncSheet open={syncOpen} onClose={closeSyncSheet} habits={data.habits} onSignIn={onSignedOut} />
        <SignOutDialog
          open={signOutAsk}
          count={unsynced}
          busy={syncingFirst}
          // Closing it while "Sync first" runs lets the sync go on, and no sign-out follows.
          onClose={closeSignOutAsk}
          onSyncFirst={() => void syncFirst()}
          onSignOutAnyway={() => {
            closeSignOutAsk();
            void signOut();
          }}
        />

        {isPhone && (
          <>
            <BottomTabBar
              view={view}
              hasWorkouts={hasWorkouts}
              onChange={setView}
              onMore={() => setMoreOpen(true)}
            />
            <MoreSheet
              open={moreOpen}
              onClose={closeMore}
              view={view}
              onViewChange={setView}
              hasWorkouts={hasWorkouts}
              onManageHabits={() => {
                setMoreOpen(false);
                setManagerOpen(true);
              }}
              stats={moreStats}
              email={user.email}
              profile={profile}
              onEditProfile={() => setProfileOpen(true)}
              onSignOut={() => {
                // Both sheets sit at the same layer, and the dialog would open under this one.
                setMoreOpen(false);
                void handleSignOut();
              }}
            />
          </>
        )}
        {/* Last in the page, so it opens on top of the More page it is reached from. */}
        {profileOpen && (
          <ProfileDialog
            profile={profile}
            email={user.email}
            state={profileState}
            onChange={changeProfile}
            onClose={() => {
              void flushProfile();
              setProfileOpen(false);
            }}
          />
        )}
      </div>
    </ItemsProvider>
  );
}
