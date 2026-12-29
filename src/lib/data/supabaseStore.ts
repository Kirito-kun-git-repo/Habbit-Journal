import { EMPTY_PROFILE, normalizeProfile, type Profile } from "@/lib/profile";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { thumbPath } from "@/lib/thumbs";
import { isNetworkError } from "@/lib/pwa/offlineGate";
import { supabaseClient } from "@/lib/supabase/client";
import type { ISODate } from "@/lib/dates";
import { exerciseKey, normalizeEntry, normalizeHabit } from "./normalize";
import { photoPath } from "./photoPath";
import {
  EXERCISE_IN_USE,
  StoreError,
  type EntryDraft,
  type Exercise,
  type Habit,
  type HabitEntry,
  type HabitItem,
  type HabitSettings,
  type RemoteStore,
  type SessionUser,
  type Subtask,
} from "./types";

const BUCKET = "habit-photos";

type ApiError = { message?: string; code?: unknown; status?: number; name?: string } | null;

// What a request that never reached the server says, in each browser and in supabase-js.
const UNREACHED = /Failed to fetch|NetworkError|Load failed|AbortError|TimeoutError/;

function fail(message: string, error: ApiError, status?: number): never {
  const code = typeof error?.code === "string" && error.code ? error.code : undefined;
  let httpStatus = status ?? error?.status;
  // storage-js reports a request that never got an answer as StorageUnknownError.
  if (error?.name === "StorageUnknownError" || (!httpStatus && UNREACHED.test(error?.message ?? ""))) httpStatus = 0;
  throw new StoreError(error?.message ? `${message}: ${error.message}` : message, {
    code,
    status: httpStatus,
    cause: error,
  });
}

/** The signed-in user. With `asUser`, another user signed in here counts as signed out. */
async function requireUserId(asUser?: string): Promise<string> {
  const { data, error } = await supabaseClient().auth.getUser();
  // No answer is not "signed out": the sync engine waits and tries again.
  if (error && isNetworkError(error)) throw new StoreError("You're offline.", { status: 0, cause: error });
  // Another tab may have signed in as someone else: one user's waiting changes must never land in another's account.
  if (!data.user || (asUser !== undefined && data.user.id !== asUser)) {
    throw new StoreError("You are signed out. Sign in again to continue.", { status: 401 });
  }
  return data.user.id;
}

/**
 * The user in the session stored on this device, read straight from storage:
 * no request and no wait. getSession() fails here: offline with an expired
 * access token it retries a refresh for about 25 s, then reports no session,
 * although supabase-js keeps the stored one after a network failure.
 * `storage` and `storageKey` are supabase-js internals, so anything unexpected
 * means "no cached user" (the sign-in form), never a crash. With `strict`, it
 * throws instead: a sign-out must not take "could not read" for "nobody".
 */
type StoredUser = { id?: unknown; email?: unknown; user_metadata?: unknown };

/** Where the profile lives in the account's metadata: one key, so it never meets a field of Supabase's own. */
const PROFILE_KEY = "habit_journal_profile";

/** The profile in the session stored on this device. updateUser rewrites that session, so it is current. */
async function readStoredProfile(auth: unknown): Promise<Profile> {
  try {
    const { storage, storageKey } = auth as {
      storage: { getItem(key: string): string | null | Promise<string | null> };
      storageKey: string;
    };
    const raw = await storage.getItem(storageKey);
    const meta = raw ? (JSON.parse(raw) as { user?: StoredUser }).user?.user_metadata : undefined;
    return normalizeProfile((meta as Record<string, unknown> | undefined)?.[PROFILE_KEY]);
  } catch (error) {
    console.warn("Could not read the saved profile", error);
    return EMPTY_PROFILE;
  }
}

export async function readStoredUser(auth: unknown, { strict = false } = {}): Promise<SessionUser | null> {
  try {
    const { storage, storageKey } = auth as {
      storage: { getItem(key: string): string | null | Promise<string | null> };
      storageKey: string;
    };
    const raw = await storage.getItem(storageKey);
    const user = raw ? (JSON.parse(raw) as { user?: StoredUser }).user : undefined;
    if (!user || typeof user.id !== "string") return null;
    return { id: user.id, email: typeof user.email === "string" ? user.email : null };
  } catch (error) {
    if (strict) throw error;
    console.warn("Could not read the saved session", error);
    return null;
  }
}

/**
 * Ends the session on this phone only, with auth-js's own teardown: it clears
 * the stored session, stops a refresh in flight from saving it again, and
 * fires SIGNED_OUT. The server keeps the refresh token. `_removeSession` is
 * private, so false (the phone stays signed in) when it is missing, when it
 * throws, or when a session may still be stored after it.
 */
async function endLocalSession(auth: unknown): Promise<boolean> {
  const remove = (auth as { _removeSession?: unknown })._removeSession;
  if (typeof remove !== "function") return false;
  try {
    await remove.call(auth);
    return (await readStoredUser(auth, { strict: true })) === null;
  } catch (error) {
    console.warn("Could not end the session on this phone", error);
    return false;
  }
}

export const supabaseStore: RemoteStore = {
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

  async getCachedUser(options) {
    return readStoredUser(supabaseClient().auth, options);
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

  async getProfile() {
    return readStoredProfile(supabaseClient().auth);
  },

  async updateProfile(profile) {
    const next = normalizeProfile(profile);
    const { data, error } = await supabaseClient().auth.updateUser({ data: { [PROFILE_KEY]: next } });
    if (error || !data.user) fail("Could not save the profile", error);
    return normalizeProfile(data.user.user_metadata?.[PROFILE_KEY]);
  },

  async signOut() {
    const auth = supabaseClient().auth;
    // Offline, ask no server: with an expired access token, supabase-js would
    // retry a refresh for about 25 s, fail, and keep the session.
    if (!navigator.onLine) {
      if (!(await endLocalSession(auth))) fail("Could not sign out", { message: "You're offline." }, 0);
      return;
    }
    const { error } = await auth.signOut();
    if (!error) return;
    // The server never heard it (no network, or a 5xx), and the session is still on this phone: end it here.
    // A refusal, a lock timeout or a session that cannot be read goes to the user.
    const stored = isAuthRetryableFetchError(error) && (await readStoredUser(auth, { strict: true }).catch(() => null));
    if (stored && (await endLocalSession(auth))) return;
    fail("Could not sign out", error);
  },

  async listHabits() {
    const { data, error, status } = await supabaseClient()
      .from("habits")
      .select("*")
      .eq("is_active", true)
      .order("position", { ascending: true });
    if (error) fail("Could not load habits", error, status);
    return ((data ?? []) as Habit[]).map(normalizeHabit);
  },

  async createHabit(name, color: string, imagePath: string | null = null, settings?: HabitSettings) {
    const userId = await requireUserId();
    const existing = await this.listHabits();
    const position = existing.reduce((max, h) => Math.max(max, h.position), -1) + 1;
    const { data, error, status } = await supabaseClient()
      .from("habits")
      // Absent settings fall to the column defaults: a daily tick habit.
      .insert({ user_id: userId, name, position, color, image_path: imagePath, ...settings })
      .select()
      .single();
    if (error || !data) fail("Could not add the habit", error, status);
    return normalizeHabit(data as Habit);
  },

  async renameHabit(id, name) {
    const { error, status } = await supabaseClient().from("habits").update({ name }).eq("id", id);
    if (error) fail("Could not rename the habit", error, status);
  },

  async recolorHabit(id, color: string) {
    const { error, status } = await supabaseClient().from("habits").update({ color }).eq("id", id);
    if (error) fail("Could not change the colour", error, status);
  },

  async describeHabit(id, description) {
    const { error, status } = await supabaseClient().from("habits").update({ description }).eq("id", id);
    if (error) fail("Could not save the description", error, status);
  },

  async setHabitImage(id, path) {
    const { error, status } = await supabaseClient()
      .from("habits")
      .update({ image_path: path })
      .eq("id", id);
    if (error) fail("Could not update the habit image", error, status);
  },

  async updateHabitSettings(id, settings) {
    const { schedule, weekdays, tracking, target, unit, has_list, has_parts } = settings;
    const { error, status } = await supabaseClient()
      .from("habits")
      .update({ schedule, weekdays, tracking, target, unit, has_list, has_parts })
      .eq("id", id);
    if (error) fail("Could not save the habit settings", error, status);
  },

  async listSubtasks() {
    const { data, error, status } = await supabaseClient()
      .from("habit_subtasks")
      .select("*")
      .order("position", { ascending: true });
    if (error) fail("Could not load subtasks", error, status);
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
    const { data, error, status } = await supabaseClient()
      .from("habit_subtasks")
      .insert({ habit_id: habitId, user_id: userId, name, position, image_path: imagePath })
      .select()
      .single();
    if (error || !data) fail("Could not add the subtask", error, status);
    return data as Subtask;
  },

  async renameSubtask(id, name) {
    const { error, status } = await supabaseClient().from("habit_subtasks").update({ name }).eq("id", id);
    if (error) fail("Could not rename the subtask", error, status);
  },

  async setSubtaskImage(id, path) {
    const { error, status } = await supabaseClient()
      .from("habit_subtasks")
      .update({ image_path: path })
      .eq("id", id);
    if (error) fail("Could not update the subtask image", error, status);
  },

  async deleteSubtask(id) {
    const { error, status } = await supabaseClient().from("habit_subtasks").delete().eq("id", id);
    if (error) fail("Could not delete the subtask", error, status);
  },

  async setHabitArchived(id, archivedOn) {
    const { error, status } = await supabaseClient()
      .from("habits")
      .update({ archived_on: archivedOn })
      .eq("id", id);
    if (error) fail(archivedOn ? "Could not archive the habit" : "Could not restore the habit", error, status);
  },

  async deleteHabit(id) {
    const { error, status } = await supabaseClient().from("habits").delete().eq("id", id);
    if (error) fail("Could not delete the habit", error, status);
  },

  async reorderHabits(orderedIds) {
    const client = supabaseClient();
    const results = await Promise.all(
      orderedIds.map((id, index) => client.from("habits").update({ position: index }).eq("id", id)),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) fail("Could not save the new order", failed.error, failed.status);
  },

  async listEntries(from: ISODate, to: ISODate) {
    const { data, error, status } = await supabaseClient()
      .from("habit_entries")
      .select("*")
      .gte("date", from)
      .lte("date", to)
      .order("date", { ascending: true });
    if (error) fail("Could not load entries", error, status);
    return ((data ?? []) as HabitEntry[]).map(normalizeEntry);
  },

  async listAllEntries() {
    const { data, error, status } = await supabaseClient()
      .from("habit_entries")
      .select("*")
      .order("date", { ascending: true });
    if (error) fail("Could not load entries", error, status);
    return ((data ?? []) as HabitEntry[]).map(normalizeEntry);
  },

  async getEntry(habitId, date, asUser?: string) {
    // Check the session first. As anon, RLS hides the row, and the sync engine would read that as "the delete landed".
    const userId = await requireUserId(asUser);
    const { data, error, status } = await supabaseClient()
      .from("habit_entries")
      .select("*")
      .eq("user_id", userId)
      .eq("habit_id", habitId)
      .eq("date", date)
      .maybeSingle();
    if (error) fail("Could not read the entry", error, status);
    return data ? normalizeEntry(data as HabitEntry) : null;
  },

  async upsertEntry(draft: EntryDraft, asUser?: string) {
    const userId = await requireUserId(asUser);
    const { data, error, status } = await supabaseClient()
      .from("habit_entries")
      .upsert({ ...draft, user_id: userId }, { onConflict: "user_id,habit_id,date" })
      .select()
      .single();
    if (error || !data) fail("Could not save the entry", error, status);
    return normalizeEntry(data as HabitEntry);
  },

  async deleteEntry(habitId, date, asUser?: string) {
    const userId = await requireUserId(asUser);
    const { error, status } = await supabaseClient()
      .from("habit_entries")
      .delete()
      .eq("user_id", userId)
      .eq("habit_id", habitId)
      .eq("date", date);
    if (error) fail("Could not delete the entry", error, status);
  },

  async listExercises() {
    const { data, error, status } = await supabaseClient()
      .from("exercises")
      .select("*")
      .order("name", { ascending: true });
    if (error) fail("Could not load exercises", error, status);
    return (data ?? []) as Exercise[];
  },

  async createExercise(name, id?: string, asUser?: string) {
    const userId = await requireUserId(asUser);
    const clean = name.trim();
    const match = (rows: Exercise[]) =>
      rows.find((e) => exerciseKey(e.name) === exerciseKey(clean));
    const existing = match(await this.listExercises());
    if (existing) return existing;
    const { data, error, status } = await supabaseClient()
      .from("exercises")
      .insert({ user_id: userId, name: clean, ...(id ? { id } : {}) })
      .select()
      .single();
    // 23505 is a unique index: another tab or device added the same name, or
    // a retry finds its own row (same id) since the read.
    if (error?.code === "23505") {
      const twin = match(await this.listExercises());
      if (twin) return twin;
    }
    if (error || !data) fail("Could not add the exercise", error, status);
    return data as Exercise;
  },

  async renameExercise(id, name) {
    const { error, status } = await supabaseClient()
      .from("exercises")
      .update({ name: name.trim() })
      .eq("id", id);
    if (error?.code === "23505") {
      throw new StoreError("You already have an exercise with that name.");
    }
    if (error) fail("Could not rename the exercise", error, status);
  },

  async deleteExercise(id) {
    // Another device may have logged it since this one last read the entries.
    const used = await supabaseClient()
      .from("habit_entries")
      .select("id")
      .contains("workout", JSON.stringify([{ exercise_id: id }]))
      .limit(1);
    if (used.error) fail("Could not delete the exercise", used.error, used.status);
    if (used.data?.length) throw new StoreError(EXERCISE_IN_USE);
    const { error, status } = await supabaseClient().from("exercises").delete().eq("id", id);
    if (error) fail("Could not delete the exercise", error, status);
  },

  async listItems() {
    const { data, error, status } = await supabaseClient()
      .from("habit_items")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) fail("Could not load the lists", error, status);
    return (data ?? []) as HabitItem[];
  },

  async createItem(habitId, name, id?: string, asUser?: string) {
    const userId = await requireUserId(asUser);
    const clean = name.trim();
    // The phone's own row comes first: another device may have renamed it since a lost answer.
    const match = (rows: HabitItem[]) =>
      rows.find((item) => item.id === id) ??
      rows.find((item) => item.habit_id === habitId && exerciseKey(item.name) === exerciseKey(clean));
    const existing = match(await this.listItems());
    if (existing) return existing;
    const { data, error, status } = await supabaseClient()
      .from("habit_items")
      .insert({ habit_id: habitId, user_id: userId, name: clean, ...(id ? { id } : {}) })
      .select()
      .single();
    // As for exercises: another device added the name, or a retry finds its own row, since the read.
    if (error?.code === "23505") {
      const twin = match(await this.listItems());
      if (twin) return twin;
    }
    if (error || !data) fail("Could not add it to the list", error, status);
    return data as HabitItem;
  },

  async renameItem(id, name) {
    const { error, status } = await supabaseClient().from("habit_items").update({ name: name.trim() }).eq("id", id);
    if (error?.code === "23505") throw new StoreError("That name is already in the list.");
    if (error) fail("Could not rename it", error, status);
  },

  async setItemFinished(id, finishedOn) {
    const { error, status } = await supabaseClient()
      .from("habit_items")
      .update({ finished_on: finishedOn })
      .eq("id", id);
    if (error) fail("Could not update the list", error, status);
  },

  async setItemImage(id, path) {
    const { error, status } = await supabaseClient().from("habit_items").update({ image_path: path }).eq("id", id);
    if (error) fail("Could not save the cover", error, status);
  },

  async deleteItem(id) {
    const { error, status } = await supabaseClient().from("habit_items").delete().eq("id", id);
    if (error) fail("Could not delete it from the list", error, status);
  },

  async uploadPhoto(file, habitId, date) {
    const path = photoPath(await requireUserId(), habitId, date, file.name);
    await this.uploadPhotoAt(path, file, file.type);
    return path;
  },

  async uploadPhotoAt(path, file, contentType, asUser?: string) {
    await requireUserId(asUser);
    const { error } = await supabaseClient()
      .storage.from(BUCKET)
      .upload(path, file, { cacheControl: "3600", upsert: false, contentType });
    if (!error) return;
    // A retry of an upload whose answer was lost finds its own file there.
    const statusCode = String((error as { statusCode?: unknown }).statusCode ?? "");
    if (statusCode === "409" || /already exists/i.test(error.message)) return;
    fail("Photo upload failed", error);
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

  async removePhoto(path, asUser?: string) {
    await requireUserId(asUser);
    const { error } = await supabaseClient().storage.from(BUCKET).remove([path, thumbPath(path)]);
    if (error) fail("Could not remove the photo", error);
  },

  async uploadThumb(path, thumb) {
    await this.uploadPhotoAt(thumbPath(path), thumb, "image/jpeg");
  },

  async photoUrl(path) {
    const { data, error } = await supabaseClient()
      .storage.from(BUCKET)
      .createSignedUrl(path, 60 * 60);
    if (error || !data) return null;
    return data.signedUrl;
  },
};
