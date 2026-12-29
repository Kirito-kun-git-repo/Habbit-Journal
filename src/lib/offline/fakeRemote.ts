import type { Profile } from "@/lib/profile";
import { exerciseKey, normalizeEntry } from "@/lib/data/normalize";
import { StoreError, type EntryDraft, type Exercise, type Habit, type HabitEntry, type HabitItem, type RemoteStore, type SessionUser, type Subtask } from "@/lib/data/types";
import { entryKey } from "./ops";

/**
 * An in-memory backend for the sync engine and offline store tests. Its
 * clock moves one second per write, so each row gets its own stamp, and
 * `failNext` makes the next call to one method throw.
 */

export const FAKE_USER: SessionUser = { id: "user-1", email: "ana@example.com" };
export const OTHER_USER: SessionUser = { id: "user-2", email: "bo@example.com" };

export function createFakeRemote(start = "2026-12-18T11:00:00.000Z") {
  let clock = Date.parse(start);
  const tick = () => new Date((clock += 1000)).toISOString();
  const habits: Habit[] = [];
  const subtasks: Subtask[] = [];
  const exercises: Exercise[] = [];
  const items: HabitItem[] = [];
  const entries = new Map<string, HabitEntry>();
  const photos = new Map<string, Blob>();
  const failures = new Map<string, unknown>();
  const calls: string[] = [];
  let user: SessionUser | null = FAKE_USER;

  const call = (method: keyof RemoteStore) => {
    calls.push(method);
    if (!failures.has(method)) return;
    const error = failures.get(method);
    failures.delete(method);
    throw error;
  };

  // As the real stores do: a sync call for a user who is not the one signed in is refused as signed out.
  const checkUser = (asUser?: string) => {
    if (asUser !== undefined && user?.id !== asUser) {
      throw new StoreError("You are signed out. Sign in again to continue.", { status: 401 });
    }
  };

  const writeRow = (draft: EntryDraft, at: string): HabitEntry => {
    const key = entryKey(draft.habit_id, draft.date);
    const previous = entries.get(key);
    const row = normalizeEntry({
      id: previous?.id ?? `row-${entries.size + 1}`,
      user_id: FAKE_USER.id,
      created_at: previous?.created_at ?? at,
      updated_at: at,
      ...draft,
    });
    entries.set(key, row);
    return row;
  };

  let profile: Profile = { name: null, quote: null, avatar_path: null };
  const remote: RemoteStore = {
    kind: "supabase",
    async getUser() {
      call("getUser");
      return user;
    },
    async getCachedUser() {
      return user;
    },
    async getProfile() {
      return profile;
    },
    async updateProfile(next) {
      call("updateProfile");
      profile = next;
      return profile;
    },
    async signIn() {
      call("signIn");
      user = FAKE_USER;
      return FAKE_USER;
    },
    async signUp() {
      call("signUp");
      return FAKE_USER;
    },
    async signOut() {
      call("signOut");
      user = null;
    },
    async listHabits() {
      call("listHabits");
      return [...habits];
    },
    async createHabit(name, color, imagePath = null) {
      call("createHabit");
      const at = tick();
      const habit: Habit = {
        id: `habit-${habits.length + 1}`,
        user_id: FAKE_USER.id,
        name,
        color,
        image_path: imagePath,
        description: null,
        position: habits.length,
        is_active: true,
        archived_on: null,
        schedule: "daily",
        weekdays: [],
        tracking: "check",
        target: null,
        unit: null,
        has_list: false, has_parts: false,
        created_at: at,
        updated_at: at,
      };
      habits.push(habit);
      return habit;
    },
    async updateHabitSettings() {
      call("updateHabitSettings");
    },
    async renameHabit(id, name) {
      call("renameHabit");
      const habit = habits.find((h) => h.id === id);
      if (habit) habit.name = name;
    },
    async recolorHabit() {
      call("recolorHabit");
    },
    async describeHabit() {
      call("describeHabit");
    },
    async setHabitImage() {
      call("setHabitImage");
    },
    async setHabitArchived(id, archivedOn) {
      call("setHabitArchived");
      const index = habits.findIndex((h) => h.id === id);
      if (index >= 0) habits[index] = { ...habits[index], archived_on: archivedOn };
    },
    async deleteHabit(id) {
      call("deleteHabit");
      const index = habits.findIndex((h) => h.id === id);
      if (index >= 0) habits.splice(index, 1);
      for (const [key, entry] of entries) if (entry.habit_id === id) entries.delete(key);
    },
    async reorderHabits() {
      call("reorderHabits");
    },
    async listSubtasks() {
      call("listSubtasks");
      return [...subtasks];
    },
    async createSubtask(habitId, name, imagePath = null) {
      call("createSubtask");
      const at = tick();
      const subtask: Subtask = { id: `sub-${subtasks.length + 1}`, habit_id: habitId, user_id: FAKE_USER.id, name, position: subtasks.length, image_path: imagePath, created_at: at, updated_at: at };
      subtasks.push(subtask);
      return subtask;
    },
    async renameSubtask() {
      call("renameSubtask");
    },
    async setSubtaskImage() {
      call("setSubtaskImage");
    },
    async deleteSubtask() {
      call("deleteSubtask");
    },
    async listEntries(from, to) {
      call("listEntries");
      return [...entries.values()].filter((e) => e.date >= from && e.date <= to);
    },
    async listAllEntries() {
      call("listAllEntries");
      return [...entries.values()];
    },
    async getEntry(habitId, date, asUser?: string) {
      call("getEntry");
      checkUser(asUser);
      return entries.get(entryKey(habitId, date)) ?? null;
    },
    async upsertEntry(draft, asUser?: string) {
      call("upsertEntry");
      checkUser(asUser);
      return writeRow(draft, tick());
    },
    async deleteEntry(habitId, date, asUser?: string) {
      call("deleteEntry");
      checkUser(asUser);
      entries.delete(entryKey(habitId, date));
    },
    async listExercises() {
      call("listExercises");
      return [...exercises];
    },
    async createExercise(name, id?: string, asUser?: string) {
      call("createExercise");
      checkUser(asUser);
      const clean = name.trim();
      const twin = exercises.find((e) => exerciseKey(e.name) === exerciseKey(clean));
      if (twin) return twin;
      const at = tick();
      const exercise: Exercise = { id: id ?? `ex-${exercises.length + 1}`, user_id: FAKE_USER.id, name: clean, created_at: at, updated_at: at };
      exercises.push(exercise);
      return exercise;
    },
    async renameExercise(id, name) {
      call("renameExercise");
      const index = exercises.findIndex((e) => e.id === id);
      if (index >= 0) exercises[index] = { ...exercises[index], name };
    },
    async deleteExercise(id) {
      call("deleteExercise");
      const index = exercises.findIndex((e) => e.id === id);
      if (index >= 0) exercises.splice(index, 1);
    },
    async listItems() {
      call("listItems");
      return [...items];
    },
    async createItem(habitId, name, id?: string, asUser?: string) {
      call("createItem");
      checkUser(asUser);
      const clean = name.trim();
      const twin =
        items.find((i) => i.id === id) ??
        items.find((i) => i.habit_id === habitId && exerciseKey(i.name) === exerciseKey(clean));
      if (twin) return twin;
      const at = tick();
      const item: HabitItem = { id: id ?? `item-${items.length + 1}`, habit_id: habitId, user_id: FAKE_USER.id, name: clean, finished_on: null, image_path: null, created_at: at, updated_at: at };
      items.push(item);
      return item;
    },
    async renameItem(id, name) {
      call("renameItem");
      const index = items.findIndex((i) => i.id === id);
      if (index >= 0) items[index] = { ...items[index], name };
    },
    async setItemFinished(id, finishedOn) {
      call("setItemFinished");
      const index = items.findIndex((i) => i.id === id);
      if (index >= 0) items[index] = { ...items[index], finished_on: finishedOn };
    },
    async setItemImage(id, path) {
      call("setItemImage");
      const index = items.findIndex((i) => i.id === id);
      if (index >= 0) items[index] = { ...items[index], image_path: path };
    },
    async deleteItem(id) {
      call("deleteItem");
      const index = items.findIndex((i) => i.id === id);
      if (index >= 0) items.splice(index, 1);
    },
    async uploadPhoto(file, habitId, date) {
      call("uploadPhoto");
      const path = `${FAKE_USER.id}/${habitId}/${date}-direct.jpg`;
      photos.set(path, file);
      return path;
    },
    async uploadPhotoAt(path, file, _contentType?: string, asUser?: string) {
      call("uploadPhotoAt");
      checkUser(asUser);
      photos.set(path, file);
    },
    async uploadIcon() {
      call("uploadIcon");
      return `${FAKE_USER.id}/habits/icon.png`;
    },
    async removePhoto(path, asUser?: string) {
      call("removePhoto");
      checkUser(asUser);
      photos.delete(path);
    },
    async uploadThumb(path, thumb) {
      call("uploadThumb");
      photos.set(`${path}.thumb.jpg`, thumb);
    },
    async photoUrl(path) {
      call("photoUrl");
      return photos.has(path) ? `remote:${path}` : null;
    },
  };

  return {
    remote,
    habits,
    subtasks,
    exercises,
    items,
    entries,
    photos,
    calls,
    /** The next call to `method` throws `error`. */
    failNext(method: keyof RemoteStore, error: unknown) {
      failures.set(method, error);
    },
    /** Another tab signs in as `next`, or signs out with null: the session is one per browser. */
    switchUser(next: SessionUser | null) {
      user = next;
    },
    /** Another device writes this row, stamped `at`. */
    writeElsewhere(draft: EntryDraft, at: string): HabitEntry {
      return writeRow(draft, at);
    },
  };
}
