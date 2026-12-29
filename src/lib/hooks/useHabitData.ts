"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cleanDescription,
  entryPhotoPaths,
  offlineStore,
  store,
  type EntryDraft,
  type Exercise,
  type Habit,
  type HabitEntry,
  type HabitItem,
  type HabitSettings,
  type Subtask,
} from "@/lib/data";
import { nextColorForPosition } from "@/lib/colors";
import { today, type ISODate } from "@/lib/dates";
import { moveHabitInList } from "@/lib/habitOrder";
import { itemUsage } from "@/lib/items";
import { createKeyedQueue } from "@/lib/keyedQueue";
import type { View } from "@/lib/offline/ops";
import { classifyError } from "@/lib/offline/sync";
import { applyQuick, draftFromEntry, emptyDraft, type QuickChange } from "@/lib/quick";
import { archiveDate } from "@/lib/schedule";
import { prepareUpload } from "@/lib/imageResize";

export type EntryMap = Record<string, Record<ISODate, HabitEntry>>;

const key = (habitId: string, date: ISODate) => `${habitId}|${date}`;

function toEntryMap(entries: Iterable<HabitEntry>): EntryMap {
  const map: EntryMap = {};
  for (const entry of entries) {
    (map[entry.habit_id] ??= {})[entry.date] = entry;
  }
  return map;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Owns habits and entries for the signed-in user. Entries are held in one flat
 * record and merged as ranges are fetched, so a month change costs one query
 * and the grid renders from an in-memory lookup rather than per-cell requests.
 */
export function useHabitData(userId: string, onError: (message: string) => void) {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [items, setItems] = useState<HabitItem[]>([]);
  const [entries, setEntries] = useState<Record<string, HabitEntry>>({});
  const [loading, setLoading] = useState(true);
  const loadedAll = useRef(false);
  const loadedRanges = useRef(new Set<string>());
  // Writes read the latest entries through this, so a callback made one render
  // ago still builds on what is on screen, and the callbacks stay stable.
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  // An Undo runs from a toast made renders ago, so it reads the habits here.
  const habitsRef = useRef(habits);
  habitsRef.current = habits;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const exercisesRef = useRef(exercises);
  exercisesRef.current = exercises;
  // Writes to one entry go to the server in the order they were made, and only
  // the newest one may touch the screen when it finishes. Without this, a fast
  // double tap can leave the screen showing a row the database no longer has.
  const writes = useRef(createKeyedQueue());
  // Counts archive and restore calls per habit, so only the newest one touches the screen afterwards.
  const archiveCalls = useRef(new Map<string, number>());
  // The same for the changes to a list item, per item and field: "id|name", "id|finished_on".
  const itemCalls = useRef(new Map<string, number>());
  // And for exercise renames, per exercise.
  const exerciseCalls = useRef(new Map<string, number>());
  // Keys with a write still on its way through the store. A view of the
  // phone's copy read at that moment may not hold the write yet, and must not
  // undo it on screen.
  const pendingWrites = useRef(new Map<string, number>());
  const markPending = (k: string, delta: 1 | -1) => {
    const next = (pendingWrites.current.get(k) ?? 0) + delta;
    if (next > 0) pendingWrites.current.set(k, next);
    else pendingWrites.current.delete(k);
  };

  /** Shows a view of the journal, except for keys a write is still changing. */
  const applyView = useCallback((view: View) => {
    // Read the keys now, not in the updater: React runs it at render, and a
    // delete that ends before then drops its key and lets the view's stale row back.
    const pending = [...pendingWrites.current.keys()];
    setHabits(view.habits);
    setSubtasks(view.subtasks);
    setExercises(view.exercises);
    setItems(view.items);
    setEntries((current) => {
      const next: Record<string, HabitEntry> = Object.fromEntries(
        view.entries.map((e) => [key(e.habit_id, e.date), e]),
      );
      for (const k of pending) {
        if (current[k]) next[k] = current[k];
        else delete next[k];
      }
      return next;
    });
  }, []);

  const mergeEntries = useCallback((incoming: HabitEntry[], replaceRange?: [ISODate, ISODate]) => {
    setEntries((current) => {
      const next = { ...current };
      if (replaceRange) {
        const [from, to] = replaceRange;
        for (const k of Object.keys(next)) {
          const entry = next[k];
          if (entry.date >= from && entry.date <= to) delete next[k];
        }
      }
      for (const entry of incoming) next[key(entry.habit_id, entry.date)] = entry;
      return next;
    });
  }, []);

  const reload = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const [nextHabits, nextSubtasks, allEntries, nextExercises, nextItems] = await Promise.all([
          store.listHabits(),
          store.listSubtasks(),
          store.listAllEntries(),
          store.listExercises(),
          store.listItems(),
        ]);
        loadedAll.current = true;
        // Each list read the outbox when it answered, so a tap queued after the
        // entries answered and finished before the slowest list would drop off
        // the screen. The copy now holds the server's rows with every waiting
        // change over them; a sign-out during the reload leaves only the lists.
        const view = await offlineStore.readSnapshotView(userId).catch(() => null);
        applyView(
          view ?? {
            habits: nextHabits,
            subtasks: nextSubtasks,
            exercises: nextExercises,
            items: nextItems,
            entries: allEntries,
          },
        );
      } catch (error) {
        // Behind the phone's copy, a lost network or an ended session changes
        // nothing on screen: SessionGate and the sync badge ask for a sign-in.
        const kind = classifyError(error);
        if (quiet && (kind === "network" || kind === "auth")) return;
        if (quiet) console.error(error);
        onError(errorMessage(error, "Could not load your journal."));
      } finally {
        setLoading(false);
      }
    },
    [applyView, onError, userId],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // The phone's copy first, so a weak signal never holds the journal back; then the server.
      const view = await offlineStore.readSnapshotView(userId).catch(() => null);
      if (cancelled) return;
      if (view) {
        applyView(view);
        loadedAll.current = true;
        setLoading(false);
      }
      await reload(view !== null);
    })();
    return () => {
      cancelled = true;
    };
  }, [applyView, reload, userId]);

  // The sync engine changed the phone's copy: a write landed, a conflict kept
  // another device's row, an exercise got the server's id. Show it.
  useEffect(() => {
    let reading = false;
    let again = false;
    const refresh = async () => {
      if (reading) {
        again = true;
        return;
      }
      reading = true;
      try {
        do {
          again = false;
          const view = await offlineStore.readSnapshotView(userId);
          if (view) applyView(view);
        } while (again);
      } catch {
        // The next change reads again.
      } finally {
        reading = false;
      }
    };
    return offlineStore.subscribe((event) => {
      if (event.type === "changed") void refresh();
    });
  }, [applyView, userId]);

  /** Refresh one date range — used when navigating to a month. */
  const loadRange = useCallback(
    async (from: ISODate, to: ISODate) => {
      const rangeKey = `${from}..${to}`;
      if (loadedRanges.current.has(rangeKey) || !loadedAll.current) return;
      loadedRanges.current.add(rangeKey);
      try {
        mergeEntries(await store.listEntries(from, to), [from, to]);
      } catch {
        loadedRanges.current.delete(rangeKey);
        // A stale range is not worth interrupting the user for; data already in
        // memory stays on screen.
      }
    },
    [mergeEntries],
  );

  const entryMap = useMemo(() => toEntryMap(Object.values(entries)), [entries]);

  const getEntry = useCallback(
    (habitId: string, date: ISODate): HabitEntry | undefined => entryMap[habitId]?.[date],
    [entryMap],
  );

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
      markPending(k, 1);
      const { seq, done } = writes.current.run(k, () => store.upsertEntry(draft));
      try {
        const saved = await done;
        if (writes.current.isLatest(k, seq)) setEntries((current) => ({ ...current, [k]: saved }));
        return true;
      } catch (error) {
        if (writes.current.isLatest(k, seq)) {
          setEntries((current) => {
            const next = { ...current };
            if (previous) next[k] = previous;
            else delete next[k];
            return next;
          });
        }
        onError(errorMessage(error, "Could not save the entry."));
        return false;
      } finally {
        markPending(k, -1);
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
      markPending(k, 1);
      const { seq, done } = writes.current.run(k, async () => {
        // Queue the delete first: the engine sends a photo removal only after
        // the entry op of its day, so a removal queued earlier could be skipped
        // while the row still names the photo, and the file would stay.
        await store.deleteEntry(habitId, date);
        if (previous) {
          await Promise.all(
            entryPhotoPaths(previous).map((path) => store.removePhoto(path).catch(() => {})),
          );
        }
      });
      try {
        await done;
        return true;
      } catch (error) {
        if (previous && writes.current.isLatest(k, seq)) {
          setEntries((current) => ({ ...current, [k]: previous }));
        }
        onError(errorMessage(error, "Could not delete the entry."));
        return false;
      } finally {
        markPending(k, -1);
      }
    },
    [onError],
  );

  /** Moves an entry to an empty day of its habit. Its photos go with it. */
  const moveEntry = useCallback(
    async (habitId: string, from: ISODate, to: ISODate): Promise<boolean> => {
      const kFrom = key(habitId, from);
      const kTo = key(habitId, to);
      const entry = entriesRef.current[kFrom];
      if (!entry || entriesRef.current[kTo]) {
        onError(entry ? "That day already has an entry." : "That entry is no longer there.");
        return false;
      }
      setEntries((current) => {
        const next = { ...current, [kTo]: { ...entry, id: `pending-${kTo}`, date: to } };
        delete next[kFrom];
        return next;
      });
      markPending(kFrom, 1);
      markPending(kTo, 1);
      // The move waits for the earlier writes of both days, and the later ones wait for it.
      const clear = writes.current.run(kTo, async () => {});
      const left = writes.current.run(kFrom, async () => {
        await clear.done;
        return offlineStore.moveEntry(habitId, from, to);
      });
      const arrived = writes.current.run(kTo, () => left.done);
      try {
        const saved = await arrived.done;
        if (writes.current.isLatest(kTo, arrived.seq)) setEntries((current) => ({ ...current, [kTo]: saved }));
        return true;
      } catch (error) {
        setEntries((current) => {
          const next = { ...current };
          if (writes.current.isLatest(kTo, arrived.seq)) delete next[kTo];
          if (writes.current.isLatest(kFrom, left.seq)) next[kFrom] = entry;
          return next;
        });
        onError(errorMessage(error, "Could not move the entry."));
        return false;
      } finally {
        markPending(kFrom, -1);
        markPending(kTo, -1);
      }
    },
    [onError],
  );

  const addHabit = useCallback(
    async (
      name: string,
      color?: string,
      imagePath?: string | null,
      settings?: HabitSettings,
      description?: string | null,
    ) => {
      try {
        let habit = await store.createHabit(
          name.trim(),
          color ?? nextColorForPosition(habits.length),
          imagePath ?? null,
          settings,
        );
        const about = cleanDescription(description);
        if (about) {
          // The habit is made either way: a description that does not save is not worth losing it for.
          try {
            await store.describeHabit(habit.id, about);
            habit = { ...habit, description: about };
          } catch (error) {
            onError(errorMessage(error, "The habit is added, but its description did not save."));
          }
        }
        setHabits((current) => [...current, habit]);
        return habit;
      } catch (error) {
        onError(errorMessage(error, "Could not add the habit."));
        return null;
      }
    },
    [habits.length, onError],
  );

  const recolorHabit = useCallback(
    async (id: string, color: string) => {
      const previous = habits;
      setHabits((current) => current.map((h) => (h.id === id ? { ...h, color } : h)));
      try {
        await store.recolorHabit(id, color);
      } catch (error) {
        setHabits(previous);
        onError(errorMessage(error, "Could not change the colour."));
      }
    },
    [habits, onError],
  );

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

  const setHabitImage = useCallback(
    async (id: string, path: string | null) => {
      const previous = habits;
      setHabits((current) => current.map((h) => (h.id === id ? { ...h, image_path: path } : h)));
      try {
        await store.setHabitImage(id, path);
      } catch (error) {
        setHabits(previous);
        onError(errorMessage(error, "Could not update the habit image."));
      }
    },
    [habits, onError],
  );

  const setSubtaskImage = useCallback(
    async (id: string, path: string | null) => {
      const previous = subtasks;
      setSubtasks((current) => current.map((s) => (s.id === id ? { ...s, image_path: path } : s)));
      try {
        await store.setSubtaskImage(id, path);
      } catch (error) {
        setSubtasks(previous);
        onError(errorMessage(error, "Could not update the subtask image."));
      }
    },
    [onError, subtasks],
  );

  const addSubtask = useCallback(
    async (habitId: string, name: string, imagePath?: string | null) => {
      try {
        const subtask = await store.createSubtask(habitId, name.trim(), imagePath ?? null);
        setSubtasks((current) => [...current, subtask]);
      } catch (error) {
        onError(errorMessage(error, "Could not add the subtask."));
      }
    },
    [onError],
  );

  const renameSubtask = useCallback(
    async (id: string, name: string) => {
      const previous = subtasks;
      setSubtasks((current) => current.map((s) => (s.id === id ? { ...s, name } : s)));
      try {
        await store.renameSubtask(id, name.trim());
      } catch (error) {
        setSubtasks(previous);
        onError(errorMessage(error, "Could not rename the subtask."));
      }
    },
    [onError, subtasks],
  );

  const deleteSubtask = useCallback(
    async (id: string) => {
      const previous = subtasks;
      setSubtasks((current) => current.filter((s) => s.id !== id));
      try {
        const image = previous.find((s) => s.id === id)?.image_path;
        if (image) await store.removePhoto(image).catch(() => {});
        await store.deleteSubtask(id);
      } catch (error) {
        setSubtasks(previous);
        onError(errorMessage(error, "Could not delete the subtask."));
      }
    },
    [onError, subtasks],
  );

  const describeHabit = useCallback(
    async (id: string, description: string | null) => {
      const about = cleanDescription(description);
      const previous = habitsRef.current;
      if ((previous.find((h) => h.id === id)?.description ?? null) === about) return;
      setHabits((current) => current.map((h) => (h.id === id ? { ...h, description: about } : h)));
      try {
        await store.describeHabit(id, about);
      } catch (error) {
        setHabits(previous);
        onError(errorMessage(error, "Could not save the description."));
      }
    },
    [onError],
  );

  const renameHabit = useCallback(
    async (id: string, name: string) => {
      const previous = habits;
      setHabits((current) => current.map((h) => (h.id === id ? { ...h, name } : h)));
      try {
        await store.renameHabit(id, name.trim());
      } catch (error) {
        setHabits(previous);
        onError(errorMessage(error, "Could not rename the habit."));
      }
    },
    [habits, onError],
  );

  const setArchived = useCallback(
    async (id: string, archivedOn: ISODate | null, fallback: string): Promise<boolean> => {
      const before = habitsRef.current.find((h) => h.id === id);
      if (!before) return false;
      const put = (value: ISODate | null) =>
        setHabits((current) => current.map((h) => (h.id === id ? { ...h, archived_on: value } : h)));
      const call = (archiveCalls.current.get(id) ?? 0) + 1;
      archiveCalls.current.set(id, call);
      const isLatest = () => archiveCalls.current.get(id) === call;
      put(archivedOn);
      try {
        await store.setHabitArchived(id, archivedOn);
        // A sync refresh during the request shows the phone's copy, which still had the old value.
        if (isLatest()) put(archivedOn);
        return true;
      } catch (error) {
        // Only this field goes back: an older copy of the list could undo a later change.
        if (isLatest()) put(before.archived_on ?? null);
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

  const deleteHabit = useCallback(
    async (id: string) => {
      const previousHabits = habits;
      const previousEntries = entries;
      const previousSubtasks = subtasks;
      setHabits((current) => current.filter((h) => h.id !== id));
      setSubtasks((current) => current.filter((s) => s.habit_id !== id));
      setEntries((current) =>
        Object.fromEntries(Object.entries(current).filter(([, e]) => e.habit_id !== id)),
      );
      try {
        // Drop the pictures first; the DB cascade won't touch storage.
        const orphans = [
          previousHabits.find((h) => h.id === id)?.image_path,
          ...previousSubtasks.filter((s) => s.habit_id === id).map((s) => s.image_path),
          ...itemsRef.current.filter((i) => i.habit_id === id).map((i) => i.image_path),
        ].filter((p): p is string => Boolean(p));
        await Promise.all(orphans.map((p) => store.removePhoto(p).catch(() => {})));
        await store.deleteHabit(id);
      } catch (error) {
        setHabits(previousHabits);
        setSubtasks(previousSubtasks);
        setEntries(previousEntries);
        onError(errorMessage(error, "Could not delete the habit."));
      }
    },
    [entries, habits, onError, subtasks],
  );

  const moveHabit = useCallback(
    async (id: string, direction: -1 | 1) => {
      const reordered = moveHabitInList(habits, id, direction);
      if (!reordered) return;
      const previous = habits;
      setHabits(reordered.map((h, i) => ({ ...h, position: i })));
      try {
        await store.reorderHabits(reordered.map((h) => h.id));
      } catch (error) {
        setHabits(previous);
        onError(errorMessage(error, "Could not save the new order."));
      }
    },
    [habits, onError],
  );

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
      const before = exercisesRef.current.find((e) => e.id === id);
      if (!before) return false;
      const put = (next: string) =>
        setExercises((current) => current.map((e) => (e.id === id ? { ...e, name: next } : e)));
      const call = (exerciseCalls.current.get(id) ?? 0) + 1;
      exerciseCalls.current.set(id, call);
      const isLatest = () => exerciseCalls.current.get(id) === call;
      put(name.trim());
      try {
        await store.renameExercise(id, name.trim());
        // A sync refresh during the request shows the phone's copy, which still had the old name.
        if (isLatest()) put(name.trim());
        return true;
      } catch (error) {
        // Only this name goes back: other renames may have landed meanwhile.
        if (isLatest()) put(before.name);
        onError(errorMessage(error, "Could not rename the exercise."));
        return false;
      }
    },
    [onError],
  );

  const deleteExercise = useCallback(
    async (id: string) => {
      const before = exercisesRef.current.find((e) => e.id === id);
      if (!before) return;
      const drop = () => setExercises((current) => current.filter((e) => e.id !== id));
      drop();
      try {
        await store.deleteExercise(id);
        // A sync refresh during the request can bring it back from the phone's copy.
        drop();
      } catch (error) {
        setExercises((current) => (current.some((e) => e.id === id) ? current : [...current, before]));
        onError(errorMessage(error, "Could not delete the exercise."));
      }
    },
    [onError],
  );

  /** Adds one name to a habit's list. Works offline, like a new exercise. */
  const addItem = useCallback(
    async (habitId: string, name: string): Promise<HabitItem | null> => {
      try {
        const item = await store.createItem(habitId, name.trim());
        // A name clash hands back a row the list may already hold.
        setItems((current) => (current.some((i) => i.id === item.id) ? current : [...current, item]));
        return item;
      } catch (error) {
        onError(errorMessage(error, "Could not add it to the list."));
        return null;
      }
    },
    [onError],
  );

  /** One at a time and in order, and it stops at the first failure: one message, not twenty. */
  const addItems = useCallback(
    async (habitId: string, names: string[]): Promise<number> => {
      let added = 0;
      for (const name of names) {
        if (!(await addItem(habitId, name))) break;
        added += 1;
      }
      return added;
    },
    [addItem],
  );

  /** Shows the change first; a failed write puts back only this field, on this item. */
  const changeListItem = useCallback(
    async <F extends "name" | "finished_on" | "image_path">(
      id: string,
      field: F,
      value: HabitItem[F],
      write: () => Promise<void>,
      fallback: string,
    ): Promise<boolean> => {
      const before = itemsRef.current.find((i) => i.id === id);
      if (!before) return false;
      const put = (next: HabitItem[F]) =>
        setItems((current) => current.map((i) => (i.id === id ? { ...i, [field]: next } : i)));
      const k = `${id}|${field}`;
      const call = (itemCalls.current.get(k) ?? 0) + 1;
      itemCalls.current.set(k, call);
      const isLatest = () => itemCalls.current.get(k) === call;
      put(value);
      try {
        await write();
        // A sync refresh during the request shows the phone's copy, which still had the old value.
        if (isLatest()) put(value);
        return true;
      } catch (error) {
        if (isLatest()) put(before[field]);
        onError(errorMessage(error, fallback));
        return false;
      }
    },
    [onError],
  );

  const renameItem = useCallback(
    (id: string, name: string) =>
      void changeListItem(id, "name", name.trim(), () => store.renameItem(id, name), "Could not rename it."),
    [changeListItem],
  );

  const finishItem = useCallback(
    (id: string, finished: boolean) => {
      const finished_on = finished ? today() : null;
      void changeListItem(id, "finished_on", finished_on, () => store.setItemFinished(id, finished_on), "Could not update the list.");
    },
    [changeListItem],
  );

  /** Uploads a cover and puts it on a book or topic; null takes the cover off. */
  const setItemCover = useCallback(
    async (id: string, file: File | null): Promise<void> => {
      let path: string | null = null;
      if (file) {
        try {
          path = await store.uploadIcon(await prepareUpload(file), "items");
        } catch (error) {
          onError(errorMessage(error, "Could not upload the cover."));
          return;
        }
      }
      const item = itemsRef.current.find((i) => i.id === id);
      if (!item) {
        onError("Could not save the cover. Add it again from the list.");
        if (path) await store.removePhoto(path).catch(() => {});
        return;
      }
      const saved = await changeListItem(id, "image_path", path, () => store.setItemImage(id, path), "Could not save the cover.");
      // Only after the save, so a failed one keeps the old cover. A new file whose save
      // failed stays: the server may hold its path, when only the answer was lost.
      if (saved && item.image_path) await store.removePhoto(item.image_path).catch(() => {});
    },
    [changeListItem, onError],
  );

  const removeItem = useCallback(
    async (id: string) => {
      const before = itemsRef.current.find((i) => i.id === id);
      if (!before) return;
      const drop = () => setItems((current) => current.filter((i) => i.id !== id));
      drop();
      try {
        await store.deleteItem(id);
        // A sync refresh during the request can bring the item back from the phone's copy.
        drop();
        if (before.image_path) await store.removePhoto(before.image_path).catch(() => {});
      } catch (error) {
        setItems((current) => (current.some((i) => i.id === id) ? current : [...current, before]));
        onError(errorMessage(error, "Could not delete it from the list."));
      }
    },
    [onError],
  );

  /** itemsByHabit[habitId] — the list of a habit that names what it counts. */
  const itemsByHabit = useMemo(() => {
    const map: Record<string, HabitItem[]> = {};
    for (const item of items) (map[item.habit_id] ??= []).push(item);
    return map;
  }, [items]);

  const entryList = useMemo(() => Object.values(entries), [entries]);
  const usage = useMemo(() => itemUsage(entryList), [entryList]);

  /** subtasksByHabit[habitId] — ordered, so the grid and dialog agree. */
  const subtasksByHabit = useMemo(() => {
    const map: Record<string, Subtask[]> = {};
    for (const subtask of [...subtasks].sort((a, b) => a.position - b.position)) {
      (map[subtask.habit_id] ??= []).push(subtask);
    }
    return map;
  }, [subtasks]);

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

  return {
    habits,
    subtasks,
    subtasksByHabit,
    entryMap,
    entryList,
    loading,
    getEntry,
    loadRange,
    saveEntry,
    removeEntry,
    quickSave,
    restoreEntry,
    moveEntry,
    addHabit,
    renameHabit,
    describeHabit,
    recolorHabit,
    updateHabitSettings,
    setHabitImage,
    archiveHabit,
    restoreHabit,
    deleteHabit,
    moveHabit,
    addSubtask,
    renameSubtask,
    setSubtaskImage,
    deleteSubtask,
    exercises,
    addExercise,
    renameExercise,
    deleteExercise,
    itemsByHabit,
    itemUsage: usage,
    addItem,
    addItems,
    renameItem,
    finishItem,
    setItemCover,
    removeItem,
    reload,
  };
}
