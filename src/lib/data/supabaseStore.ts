import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { supabaseClient } from "@/lib/supabase/client";
import type { ISODate } from "@/lib/dates";
import { exerciseKey, normalizeEntry, normalizeHabit } from "./normalize";
import {
  StoreError,
  type EntryDraft,
  type Exercise,
  type Habit,
  type HabitEntry,
  type HabitSettings,
  type HabitStore,
  type SessionUser,
  type Subtask,
} from "./types";

const BUCKET = "habit-photos";

function fail(message: string, error: { message?: string } | null): never {
  throw new StoreError(error?.message ? `${message}: ${error.message}` : message);
}

async function requireUserId(): Promise<string> {
  const { data } = await supabaseClient().auth.getUser();
  if (!data.user) throw new StoreError("You are signed out. Sign in again to continue.");
  return data.user.id;
}

/**
 * The user in the session stored on this device, read straight from storage:
 * no request and no wait. getSession() fails here: offline with an expired
 * access token it retries a refresh for about 25 s, then reports no session,
 * although supabase-js keeps the stored one after a network failure.
 * `storage` and `storageKey` are supabase-js internals, so anything unexpected
 * means "no cached user" (the sign-in form), never a crash.
 */
export async function readStoredUser(auth: unknown): Promise<SessionUser | null> {
  try {
    const { storage, storageKey } = auth as {
      storage: { getItem(key: string): string | null | Promise<string | null> };
      storageKey: string;
    };
    const raw = await storage.getItem(storageKey);
    const user = raw ? (JSON.parse(raw) as { user?: { id?: unknown; email?: unknown } }).user : undefined;
    if (!user || typeof user.id !== "string") return null;
    return { id: user.id, email: typeof user.email === "string" ? user.email : null };
  } catch (error) {
    console.warn("Could not read the saved session", error);
    return null;
  }
}

export const supabaseStore: HabitStore = {
  kind: "supabase",

  async getUser() {
    // No connection: say so at once. supabase-js would first retry an expired
    // token's refresh for about 25 s.
    if (!navigator.onLine) throw new StoreError("You're offline.");
    const { data, error } = await supabaseClient().auth.getUser();
    // An unreachable server is not "signed out". Throw, so the app can show
    // the offline screen instead of the sign-in form.
    if (isAuthRetryableFetchError(error)) throw error;
    return data.user ? { id: data.user.id, email: data.user.email ?? null } : null;
  },

  async getCachedUser() {
    return readStoredUser(supabaseClient().auth);
  },

  async signIn(email, password) {
    const { data, error } = await supabaseClient().auth.signInWithPassword({ email, password });
    if (error || !data.user) fail("Could not sign in", error);
    return { id: data.user.id, email: data.user.email ?? null };
  },

  async signUp(email, password) {
    const { data, error } = await supabaseClient().auth.signUp({ email, password });
    if (error) fail("Could not create the account", error);
    // Null when the project requires email confirmation before a session exists.
    return data.user && data.session ? { id: data.user.id, email: data.user.email ?? null } : null;
  },

  async signOut() {
    const { error } = await supabaseClient().auth.signOut();
    if (error) fail("Could not sign out", error);
  },

  async listHabits() {
    const { data, error } = await supabaseClient()
      .from("habits")
      .select("*")
      .eq("is_active", true)
      .order("position", { ascending: true });
    if (error) fail("Could not load habits", error);
    return ((data ?? []) as Habit[]).map(normalizeHabit);
  },

  async createHabit(name, color: string, imagePath: string | null = null, settings?: HabitSettings) {
    const userId = await requireUserId();
    const existing = await this.listHabits();
    const position = existing.reduce((max, h) => Math.max(max, h.position), -1) + 1;
    const { data, error } = await supabaseClient()
      .from("habits")
      // Absent settings fall to the column defaults: a daily tick habit.
      .insert({ user_id: userId, name, position, color, image_path: imagePath, ...settings })
      .select()
      .single();
    if (error || !data) fail("Could not add the habit", error);
    return normalizeHabit(data as Habit);
  },

  async renameHabit(id, name) {
    const { error } = await supabaseClient().from("habits").update({ name }).eq("id", id);
    if (error) fail("Could not rename the habit", error);
  },

  async recolorHabit(id, color: string) {
    const { error } = await supabaseClient().from("habits").update({ color }).eq("id", id);
    if (error) fail("Could not change the colour", error);
  },

  async setHabitImage(id, path) {
    const { error } = await supabaseClient()
      .from("habits")
      .update({ image_path: path })
      .eq("id", id);
    if (error) fail("Could not update the habit image", error);
  },

  async updateHabitSettings(id, settings) {
    const { schedule, weekdays, tracking, target, unit } = settings;
    const { error } = await supabaseClient()
      .from("habits")
      .update({ schedule, weekdays, tracking, target, unit })
      .eq("id", id);
    if (error) fail("Could not save the habit settings", error);
  },

  async listSubtasks() {
    const { data, error } = await supabaseClient()
      .from("habit_subtasks")
      .select("*")
      .order("position", { ascending: true });
    if (error) fail("Could not load subtasks", error);
    return (data ?? []) as Subtask[];
  },

  async createSubtask(habitId, name, imagePath: string | null = null) {
    const userId = await requireUserId();
    const { data: siblings } = await supabaseClient()
      .from("habit_subtasks")
      .select("position")
      .eq("habit_id", habitId);
    const positions = ((siblings ?? []) as { position: number }[]).map((s) => s.position);
    const position = positions.reduce((max, n) => Math.max(max, n), -1) + 1;
    const { data, error } = await supabaseClient()
      .from("habit_subtasks")
      .insert({ habit_id: habitId, user_id: userId, name, position, image_path: imagePath })
      .select()
      .single();
    if (error || !data) fail("Could not add the subtask", error);
    return data as Subtask;
  },

  async renameSubtask(id, name) {
    const { error } = await supabaseClient().from("habit_subtasks").update({ name }).eq("id", id);
    if (error) fail("Could not rename the subtask", error);
  },

  async setSubtaskImage(id, path) {
    const { error } = await supabaseClient()
      .from("habit_subtasks")
      .update({ image_path: path })
      .eq("id", id);
    if (error) fail("Could not update the subtask image", error);
  },

  async deleteSubtask(id) {
    const { error } = await supabaseClient().from("habit_subtasks").delete().eq("id", id);
    if (error) fail("Could not delete the subtask", error);
  },

  async deleteHabit(id) {
    const { error } = await supabaseClient().from("habits").delete().eq("id", id);
    if (error) fail("Could not delete the habit", error);
  },

  async reorderHabits(orderedIds) {
    const client = supabaseClient();
    const results = await Promise.all(
      orderedIds.map((id, index) => client.from("habits").update({ position: index }).eq("id", id)),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) fail("Could not save the new order", failed.error);
  },

  async listEntries(from: ISODate, to: ISODate) {
    const { data, error } = await supabaseClient()
      .from("habit_entries")
      .select("*")
      .gte("date", from)
      .lte("date", to)
      .order("date", { ascending: true });
    if (error) fail("Could not load entries", error);
    return ((data ?? []) as HabitEntry[]).map(normalizeEntry);
  },

  async listAllEntries() {
    const { data, error } = await supabaseClient()
      .from("habit_entries")
      .select("*")
      .order("date", { ascending: true });
    if (error) fail("Could not load entries", error);
    return ((data ?? []) as HabitEntry[]).map(normalizeEntry);
  },

  async upsertEntry(draft: EntryDraft) {
    const userId = await requireUserId();
    const { data, error } = await supabaseClient()
      .from("habit_entries")
      .upsert({ ...draft, user_id: userId }, { onConflict: "user_id,habit_id,date" })
      .select()
      .single();
    if (error || !data) fail("Could not save the entry", error);
    return normalizeEntry(data as HabitEntry);
  },

  async deleteEntry(habitId, date) {
    const { error } = await supabaseClient()
      .from("habit_entries")
      .delete()
      .eq("habit_id", habitId)
      .eq("date", date);
    if (error) fail("Could not delete the entry", error);
  },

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
    const userId = await requireUserId();
    const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `${userId}/${habitId}/${date}-${crypto.randomUUID()}.${ext || "jpg"}`;
    const { error } = await supabaseClient()
      .storage.from(BUCKET)
      .upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
    if (error) fail("Photo upload failed", error);
    return path;
  },

  async uploadIcon(file, kind) {
    const userId = await requireUserId();
    const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `${userId}/${kind}/${crypto.randomUUID()}.${ext || "jpg"}`;
    const { error } = await supabaseClient()
      .storage.from(BUCKET)
      .upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
    if (error) fail("Image upload failed", error);
    return path;
  },

  async removePhoto(path) {
    const { error } = await supabaseClient().storage.from(BUCKET).remove([path]);
    if (error) fail("Could not remove the photo", error);
  },

  async photoUrl(path) {
    const { data, error } = await supabaseClient()
      .storage.from(BUCKET)
      .createSignedUrl(path, 60 * 60);
    if (error || !data) return null;
    return data.signedUrl;
  },
};
