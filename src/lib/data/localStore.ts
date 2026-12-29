/**
 * Browser-local implementation of HabitStore, used when Supabase env vars are
 * absent so the app is fully usable (and reviewable) before a project exists.
 * Records live in localStorage; photos live in IndexedDB as data URLs, which
 * keeps them out of the 5MB localStorage quota.
 *
 * This is a development/demo backend. Configure Supabase for anything real.
 */
import { normalizeProfile, type Profile } from "@/lib/profile";
import type { ISODate } from "@/lib/dates";
import { exerciseKey, normalizeEntry, normalizeHabit } from "./normalize";
import { photoPath } from "./photoPath";
import {
  DEFAULT_SETTINGS,
  EXERCISE_IN_USE,
  StoreError,
  type EntryDraft,
  type Exercise,
  type Habit,
  type HabitEntry,
  type HabitItem,
  type RemoteStore,
  type Subtask,
} from "./types";

const KEY = "habit-journal/v1";
const SESSION_KEY = "habit-journal/session";
const DB_NAME = "habit-journal-photos";
const DB_STORE = "photos";

type Account = { id: string; email: string; password: string; profile?: Profile };
type Db = {
  accounts: Account[];
  habits: Habit[];
  entries: HabitEntry[];
  subtasks: Subtask[];
  exercises: Exercise[];
  items: HabitItem[];
};

// A new object per read. One shared constant would let a push into a list the
// saved data lacks (say `exercises`, in data saved before it existed) leak into
// every later read.
const empty = (): Db => ({ accounts: [], habits: [], entries: [], subtasks: [], exercises: [], items: [] });

function read(): Db {
  if (typeof window === "undefined") return empty();
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? { ...empty(), ...(JSON.parse(raw) as Db) } : empty();
  } catch {
    return empty();
  }
}

function write(db: Db) {
  window.localStorage.setItem(KEY, JSON.stringify(db));
}

function now() {
  return new Date().toISOString();
}

/** The signed-in user. With `asUser`, another user signed in here counts as signed out, as in supabaseStore. */
function currentUserId(asUser?: string): string {
  const id = typeof window === "undefined" ? null : window.localStorage.getItem(SESSION_KEY);
  if (!id || (asUser !== undefined && id !== asUser)) {
    throw new StoreError("You are signed out. Sign in again to continue.", { status: 401 });
  }
  return id;
}

// --- photo blob storage -----------------------------------------------------

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new StoreError("Local photo storage is unavailable."));
  });
}

function photoTx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const request = run(db.transaction(DB_STORE, mode).objectStore(DB_STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new StoreError("Local photo storage failed."));
      }),
  );
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new StoreError("Could not read that image file."));
    reader.readAsDataURL(file);
  });
}

// --- store ------------------------------------------------------------------

export const localStore: RemoteStore = {
  kind: "local",

  async getUser() {
    const id = typeof window === "undefined" ? null : window.localStorage.getItem(SESSION_KEY);
    if (!id) return null;
    const account = read().accounts.find((a) => a.id === id);
    return account ? { id: account.id, email: account.email } : null;
  },

  async getCachedUser() {
    // Everything here lives in this browser already.
    return localStore.getUser();
  },

  async signIn(email, password) {
    const db = read();
    const account = db.accounts.find((a) => a.email === email.toLowerCase());
    if (!account || account.password !== password) {
      throw new StoreError("That email and password don't match an account.");
    }
    window.localStorage.setItem(SESSION_KEY, account.id);
    return { id: account.id, email: account.email };
  },

  async signUp(email, password) {
    const db = read();
    const normalized = email.toLowerCase();
    if (db.accounts.some((a) => a.email === normalized)) {
      throw new StoreError("An account with that email already exists.");
    }
    const account: Account = { id: crypto.randomUUID(), email: normalized, password };
    db.accounts.push(account);
    write(db);
    window.localStorage.setItem(SESSION_KEY, account.id);
    return { id: account.id, email: account.email };
  },

  async signOut() {
    window.localStorage.removeItem(SESSION_KEY);
  },

  async getProfile() {
    const id = typeof window === "undefined" ? null : window.localStorage.getItem(SESSION_KEY);
    return normalizeProfile(read().accounts.find((a) => a.id === id)?.profile);
  },

  async updateProfile(profile) {
    const userId = currentUserId();
    const db = read();
    const account = db.accounts.find((a) => a.id === userId);
    if (!account) throw new StoreError("You are signed out. Sign in again to continue.");
    account.profile = normalizeProfile(profile);
    write(db);
    return account.profile;
  },

  async listHabits() {
    const userId = currentUserId();
    return read()
      .habits.filter((h) => h.user_id === userId && h.is_active)
      .sort((a, b) => a.position - b.position)
      .map(normalizeHabit);
  },

  async createHabit(name, color: string, imagePath: string | null = null, settings = DEFAULT_SETTINGS) {
    const userId = currentUserId();
    const db = read();
    const mine = db.habits.filter((h) => h.user_id === userId);
    const habit: Habit = {
      id: crypto.randomUUID(),
      user_id: userId,
      name,
      color,
      image_path: imagePath,
      description: null,
      position: mine.reduce((max, h) => Math.max(max, h.position), -1) + 1,
      is_active: true,
      archived_on: null,
      ...settings,
      created_at: now(),
      updated_at: now(),
    };
    db.habits.push(habit);
    write(db);
    return normalizeHabit(habit);
  },

  async renameHabit(id, name) {
    const userId = currentUserId();
    const db = read();
    const habit = db.habits.find((h) => h.id === id && h.user_id === userId);
    if (!habit) throw new StoreError("That habit no longer exists.");
    habit.name = name;
    habit.updated_at = now();
    write(db);
  },

  async recolorHabit(id, color: string) {
    const userId = currentUserId();
    const db = read();
    const habit = db.habits.find((h) => h.id === id && h.user_id === userId);
    if (!habit) throw new StoreError("That habit no longer exists.");
    habit.color = color;
    habit.updated_at = now();
    write(db);
  },

  async describeHabit(id, description) {
    const userId = currentUserId();
    const db = read();
    const habit = db.habits.find((h) => h.id === id && h.user_id === userId);
    if (!habit) throw new StoreError("That habit no longer exists.");
    habit.description = description;
    habit.updated_at = now();
    write(db);
  },

  async setHabitImage(id, path) {
    const userId = currentUserId();
    const db = read();
    const habit = db.habits.find((h) => h.id === id && h.user_id === userId);
    if (!habit) throw new StoreError("That habit no longer exists.");
    habit.image_path = path;
    habit.updated_at = now();
    write(db);
  },

  async updateHabitSettings(id, settings) {
    const userId = currentUserId();
    const db = read();
    const habit = db.habits.find((h) => h.id === id && h.user_id === userId);
    if (!habit) throw new StoreError("That habit no longer exists.");
    const { schedule, weekdays, tracking, target, unit, has_list, has_parts } = settings;
    Object.assign(habit, { schedule, weekdays, tracking, target, unit, has_list, has_parts, updated_at: now() });
    write(db);
  },

  async setHabitArchived(id, archivedOn) {
    const userId = currentUserId();
    const db = read();
    const habit = db.habits.find((h) => h.id === id && h.user_id === userId);
    if (!habit) throw new StoreError("That habit no longer exists.");
    habit.archived_on = archivedOn;
    habit.updated_at = now();
    write(db);
  },

  async deleteHabit(id) {
    const userId = currentUserId();
    const db = read();
    db.habits = db.habits.filter((h) => !(h.id === id && h.user_id === userId));
    db.entries = db.entries.filter((e) => e.habit_id !== id);
    db.subtasks = db.subtasks.filter((s) => s.habit_id !== id);
    db.items = db.items.filter((item) => item.habit_id !== id);
    write(db);
  },

  async listSubtasks() {
    const userId = currentUserId();
    return read()
      .subtasks.filter((s) => s.user_id === userId)
      .sort((a, b) => a.position - b.position);
  },

  async createSubtask(habitId, name, imagePath: string | null = null) {
    const userId = currentUserId();
    const db = read();
    if (!db.habits.some((h) => h.id === habitId && h.user_id === userId)) {
      throw new StoreError("That habit no longer exists.");
    }
    const siblings = db.subtasks.filter((s) => s.habit_id === habitId);
    const subtask: Subtask = {
      id: crypto.randomUUID(),
      habit_id: habitId,
      user_id: userId,
      name,
      image_path: imagePath,
      position: siblings.reduce((max, s) => Math.max(max, s.position), -1) + 1,
      created_at: now(),
      updated_at: now(),
    };
    db.subtasks.push(subtask);
    write(db);
    return subtask;
  },

  async renameSubtask(id, name) {
    const userId = currentUserId();
    const db = read();
    const subtask = db.subtasks.find((s) => s.id === id && s.user_id === userId);
    if (!subtask) throw new StoreError("That subtask no longer exists.");
    subtask.name = name;
    subtask.updated_at = now();
    write(db);
  },

  async setSubtaskImage(id, path) {
    const userId = currentUserId();
    const db = read();
    const subtask = db.subtasks.find((s) => s.id === id && s.user_id === userId);
    if (!subtask) throw new StoreError("That subtask no longer exists.");
    subtask.image_path = path;
    subtask.updated_at = now();
    write(db);
  },

  async deleteSubtask(id) {
    const userId = currentUserId();
    const db = read();
    db.subtasks = db.subtasks.filter((s) => !(s.id === id && s.user_id === userId));
    write(db);
  },

  async reorderHabits(orderedIds) {
    const userId = currentUserId();
    const db = read();
    orderedIds.forEach((id, index) => {
      const habit = db.habits.find((h) => h.id === id && h.user_id === userId);
      if (habit) habit.position = index;
    });
    write(db);
  },

  async listEntries(from: ISODate, to: ISODate) {
    const userId = currentUserId();
    return read()
      .entries.filter((e) => e.user_id === userId && e.date >= from && e.date <= to)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(normalizeEntry);
  },

  async listAllEntries() {
    const userId = currentUserId();
    return read()
      .entries.filter((e) => e.user_id === userId)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(normalizeEntry);
  },

  async getEntry(habitId, date, asUser?: string) {
    const userId = currentUserId(asUser);
    const found = read().entries.find(
      (e) => e.user_id === userId && e.habit_id === habitId && e.date === date,
    );
    return found ? normalizeEntry(found) : null;
  },

  async upsertEntry(draft: EntryDraft, asUser?: string) {
    const userId = currentUserId(asUser);
    const db = read();
    if (!db.habits.some((h) => h.id === draft.habit_id && h.user_id === userId)) {
      throw new StoreError("That habit no longer exists.", { code: "23503" });
    }
    const existing = db.entries.find(
      (e) => e.user_id === userId && e.habit_id === draft.habit_id && e.date === draft.date,
    );
    const entry: HabitEntry = existing
      ? Object.assign(existing, draft, { updated_at: now() })
      : {
          id: crypto.randomUUID(),
          user_id: userId,
          created_at: now(),
          updated_at: now(),
          ...draft,
        };
    if (!existing) db.entries.push(entry);
    write(db);
    return normalizeEntry(entry);
  },

  async deleteEntry(habitId, date, asUser?: string) {
    const userId = currentUserId(asUser);
    const db = read();
    db.entries = db.entries.filter(
      (e) => !(e.user_id === userId && e.habit_id === habitId && e.date === date),
    );
    write(db);
  },

  async listExercises() {
    const userId = currentUserId();
    return read()
      .exercises.filter((e) => e.user_id === userId)
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async createExercise(name, id?: string, asUser?: string) {
    const userId = currentUserId(asUser);
    const db = read();
    const clean = name.trim();
    const existing = db.exercises.find(
      (e) => e.user_id === userId && exerciseKey(e.name) === exerciseKey(clean),
    );
    if (existing) return existing;
    const exercise: Exercise = {
      id: id ?? crypto.randomUUID(),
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

  async deleteExercise(id) {
    const userId = currentUserId();
    const db = read();
    if (db.entries.some((e) => e.user_id === userId && e.workout?.some((block) => block.exercise_id === id))) {
      throw new StoreError(EXERCISE_IN_USE);
    }
    db.exercises = db.exercises.filter((e) => !(e.id === id && e.user_id === userId));
    write(db);
  },

  async listItems() {
    const userId = currentUserId();
    return read()
      .items.filter((item) => item.user_id === userId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  },

  async createItem(habitId, name, id?: string, asUser?: string) {
    const userId = currentUserId(asUser);
    const db = read();
    if (!db.habits.some((h) => h.id === habitId && h.user_id === userId)) {
      throw new StoreError("That habit no longer exists.", { code: "23503" });
    }
    const clean = name.trim();
    // A retry finds its own row by id, also after a rename.
    const existing =
      db.items.find((item) => item.id === id) ??
      db.items.find((item) => item.habit_id === habitId && exerciseKey(item.name) === exerciseKey(clean));
    if (existing) return existing;
    const item: HabitItem = {
      id: id ?? crypto.randomUUID(),
      habit_id: habitId,
      user_id: userId,
      name: clean,
      finished_on: null,
      image_path: null,
      created_at: now(),
      updated_at: now(),
    };
    db.items.push(item);
    write(db);
    return item;
  },

  async renameItem(id, name) {
    const userId = currentUserId();
    const db = read();
    const item = db.items.find((i) => i.id === id && i.user_id === userId);
    if (!item) throw new StoreError("That name is no longer in the list.");
    const clean = name.trim();
    const clash = db.items.some(
      (i) => i.id !== id && i.habit_id === item.habit_id && exerciseKey(i.name) === exerciseKey(clean),
    );
    if (clash) throw new StoreError("That name is already in the list.");
    item.name = clean;
    item.updated_at = now();
    write(db);
  },

  async setItemFinished(id, finishedOn) {
    const userId = currentUserId();
    const db = read();
    const item = db.items.find((i) => i.id === id && i.user_id === userId);
    if (!item) throw new StoreError("That name is no longer in the list.");
    item.finished_on = finishedOn;
    item.updated_at = now();
    write(db);
  },

  async setItemImage(id, path) {
    const userId = currentUserId();
    const db = read();
    const item = db.items.find((i) => i.id === id && i.user_id === userId);
    if (!item) throw new StoreError("That name is no longer in the list.");
    item.image_path = path;
    item.updated_at = now();
    write(db);
  },

  async deleteItem(id) {
    const userId = currentUserId();
    const db = read();
    db.items = db.items.filter((i) => !(i.id === id && i.user_id === userId));
    write(db);
  },

  async uploadPhoto(file, habitId, date) {
    const path = photoPath(currentUserId(), habitId, date, file.name);
    await localStore.uploadPhotoAt(path, file, file.type);
    return path;
  },

  async uploadPhotoAt(path, file, _contentType?: string, asUser?: string) {
    currentUserId(asUser);
    const dataUrl = await readAsDataUrl(file);
    await photoTx("readwrite", (store) => store.put(dataUrl, path));
  },

  async uploadIcon(file, kind) {
    const userId = currentUserId();
    const path = `${userId}/${kind}/${crypto.randomUUID()}`;
    const dataUrl = await readAsDataUrl(file);
    await photoTx("readwrite", (store) => store.put(dataUrl, path));
    return path;
  },

  async removePhoto(path, asUser?: string) {
    currentUserId(asUser);
    await photoTx("readwrite", (store) => store.delete(path));
  },

  // Demo photos never leave this browser, and neither do their thumbnails.
  async uploadThumb() {},

  async photoUrl(path) {
    try {
      const value = await photoTx<string | undefined>("readonly", (store) => store.get(path));
      return value ?? null;
    } catch {
      return null;
    }
  },
};
