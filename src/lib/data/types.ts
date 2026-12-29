import type { Profile } from "@/lib/profile";
import type { ISODate } from "@/lib/dates";

export type Schedule = "daily" | "weekly" | "weekdays";
export type Tracking = "check" | "amount" | "workout";

export type Habit = {
  id: string;
  user_id: string;
  name: string;
  position: number;
  is_active: boolean;
  color: string;
  /** Identifying picture for the habit itself, not a per-day photo. */
  image_path: string | null;
  /** What the habit is and why it was started, in the user's words; null when there is none. */
  description: string | null;
  /** When the habit is due. */
  schedule: Schedule;
  /** Due days for `weekdays`: 0 = Monday … 6 = Sunday. */
  weekdays: number[];
  tracking: Tracking;
  /** Per day for daily/weekday amounts; per week for weekly habits. */
  target: number | null;
  /** Label for amounts, e.g. "questions". */
  unit: string | null;
  /** An amount habit whose days name what was counted: books, topics. */
  has_list: boolean;
  /** An amount habit whose days are made of cards: a title, a photo and a note for each thing counted. */
  has_parts: boolean;
  /** The first day the habit is no longer active; null while it is not archived. */
  archived_on: ISODate | null;
  created_at: string;
  updated_at: string;
};

export type HabitSettings = Pick<Habit, "schedule" | "weekdays" | "tracking" | "target" | "unit" | "has_list" | "has_parts">;

/** How every habit behaved before schedules existed: due daily, one tick. */
export const DEFAULT_SETTINGS: HabitSettings = {
  schedule: "daily",
  weekdays: [],
  tracking: "check",
  target: null,
  unit: null,
  has_list: false,
  has_parts: false,
};

export type Subtask = {
  id: string;
  habit_id: string;
  user_id: string;
  name: string;
  position: number;
  image_path: string | null;
  created_at: string;
  updated_at: string;
};

export type Exercise = { id: string; user_id: string; name: string; created_at: string; updated_at: string };

/** One book or topic in a habit's list. */
export type HabitItem = {
  id: string;
  habit_id: string;
  user_id: string;
  name: string;
  /** The day it was finished; null while it is open. */
  finished_on: ISODate | null;
  /** The cover of a book, or a picture of a topic. */
  image_path: string | null;
  created_at: string;
  updated_at: string;
};

/** What one day logged against one item, e.g. 2 chapters of a book. */
export type EntryItem = { item_id: string; count: number };

/** One thing an amount habit counted that day, e.g. one question: what it was, a photo, what was learned. */
export type EntryPart = { id: string; title: string; photo_path: string | null; note: string };

/** kg; null = bodyweight. */
export type WorkoutSet = { weight: number | null; reps: number };
export type WorkoutBlock = {
  /** The split; null when the habit has no subtasks. */
  subtask_id: string | null;
  exercise_id: string;
  /** Only confirmed sets are ever stored. Empty: the exercise was on the list, with nothing logged. */
  sets: WorkoutSet[];
};

/** Subtask id → the storage path of that subtask's photo for one day. */
export type SubtaskPhotos = Record<string, string>;

export type HabitEntry = {
  id: string;
  habit_id: string;
  user_id: string;
  date: ISODate;
  completed: boolean;
  completed_subtasks: string[];
  note: string | null;
  /** Any number of photos for the day, in the order they were added. */
  photo_paths: string[];
  subtask_photos: SubtaskPhotos;
  /** The number logged for an amount habit, e.g. 4 questions. */
  amount: number | null;
  /** Exercise blocks for a workout habit; [] for every other habit. */
  workout: WorkoutBlock[];
  /** What the amount was made of, for a habit with a list; [] for every other habit. */
  items: EntryItem[];
  /** The cards of a habit with parts, in the order they were added; [] for every other habit. */
  parts: EntryPart[];
  created_at: string;
  updated_at: string;
};

export type EntryDraft = {
  habit_id: string;
  date: ISODate;
  completed: boolean;
  completed_subtasks: string[];
  note: string | null;
  photo_paths: string[];
  subtask_photos: SubtaskPhotos;
  amount: number | null;
  workout: WorkoutBlock[];
  items: EntryItem[];
  parts: EntryPart[];
};

/** The folder an identifying image goes in. */
export type IconKind = "habits" | "subtasks" | "items" | "profile";

export type SessionUser = { id: string; email: string | null };

/**
 * Everything the UI needs from a backend. Two implementations exist: Supabase
 * (production) and a browser-local one used when Supabase isn't configured, so
 * the app runs and can be evaluated before credentials exist.
 */
export interface HabitStore {
  readonly kind: "supabase" | "local";

  getUser(): Promise<SessionUser | null>;
  /**
   * The user signed in on this device, read without a network request: what
   * the app knows when it opens offline. The server may no longer agree. A
   * storage read that fails gives null, or throws with `strict`.
   */
  getCachedUser(options?: { strict?: boolean }): Promise<SessionUser | null>;
  signIn(email: string, password: string): Promise<SessionUser>;
  signUp(email: string, password: string): Promise<SessionUser | null>;
  signOut(): Promise<void>;
  /** The signed-in user's name, quote and picture, as this device last knew them: no request. */
  getProfile(): Promise<Profile>;
  /** Saves the whole profile on the account, and gives back what was stored. Needs a connection. */
  updateProfile(profile: Profile): Promise<Profile>;

  listHabits(): Promise<Habit[]>;
  /** Without settings, the habit is due daily and takes a single tick. */
  createHabit(
    name: string,
    color: string,
    imagePath?: string | null,
    settings?: HabitSettings,
  ): Promise<Habit>;
  /** Schedule, tracking, target, unit and list, saved together. History is re-scored, not rewritten. */
  updateHabitSettings(id: string, settings: HabitSettings): Promise<void>;
  renameHabit(id: string, name: string): Promise<void>;
  recolorHabit(id: string, color: string): Promise<void>;
  /** Null takes the description off. Needs migration 0010 on a database. */
  describeHabit(id: string, description: string | null): Promise<void>;
  setHabitImage(id: string, path: string | null): Promise<void>;
  /** Archives from `archivedOn`, the first inactive day; null restores. Entries stay. */
  setHabitArchived(id: string, archivedOn: ISODate | null): Promise<void>;
  deleteHabit(id: string): Promise<void>;
  reorderHabits(orderedIds: string[]): Promise<void>;

  listSubtasks(): Promise<Subtask[]>;
  createSubtask(habitId: string, name: string, imagePath?: string | null): Promise<Subtask>;
  renameSubtask(id: string, name: string): Promise<void>;
  setSubtaskImage(id: string, path: string | null): Promise<void>;
  deleteSubtask(id: string): Promise<void>;

  listEntries(from: ISODate, to: ISODate): Promise<HabitEntry[]>;
  listAllEntries(): Promise<HabitEntry[]>;
  upsertEntry(draft: EntryDraft): Promise<HabitEntry>;
  deleteEntry(habitId: string, date: ISODate): Promise<void>;

  listExercises(): Promise<Exercise[]>;
  /**
   * Returns the existing row when the name clashes (case and outer spaces
   * ignored). `id` is the ID a phone chose offline, so a retry finds its own row.
   */
  createExercise(name: string, id?: string): Promise<Exercise>;
  /** Throws StoreError("You already have an exercise with that name.") on a clash. */
  renameExercise(id: string, name: string): Promise<void>;
  /** Throws StoreError(EXERCISE_IN_USE) when a day has sets for it: they would lose their name. */
  deleteExercise(id: string): Promise<void>;

  /** Every item of every habit, finished ones included. */
  listItems(): Promise<HabitItem[]>;
  /**
   * Returns the existing row when the habit's list already has the name (case
   * and outer spaces ignored). `id` is the ID a phone chose offline.
   */
  createItem(habitId: string, name: string, id?: string): Promise<HabitItem>;
  /** Throws StoreError("That name is already in the list.") on a clash. */
  renameItem(id: string, name: string): Promise<void>;
  /** The day it was finished; null opens it again. */
  setItemFinished(id: string, finishedOn: ISODate | null): Promise<void>;
  /** The path of an uploaded cover; null takes the cover off. The file itself stays. */
  setItemImage(id: string, path: string | null): Promise<void>;
  /** Days that name the item keep their count. */
  deleteItem(id: string): Promise<void>;

  uploadPhoto(file: File, habitId: string, date: ISODate): Promise<string>;
  /** Upload an identifying image for a habit, a subtask or a list item. */
  uploadIcon(file: File, kind: IconKind): Promise<string>;
  removePhoto(path: string): Promise<void>;
  photoUrl(path: string): Promise<string | null>;
  /** Stores a small copy beside the photo at `path`, for other devices. One already there counts as done. */
  uploadThumb(path: string, thumb: Blob): Promise<void>;
}

/**
 * What the sync engine needs from a backend. `asUser` is the user whose
 * outbox the call comes from: when another user is signed in on this device
 * (in another tab, say), the call throws StoreError with status 401 and sends
 * nothing.
 */
export interface SyncRemote {
  /** One entry, or null when the server has no row for that habit and day. */
  getEntry(habitId: string, date: ISODate, asUser?: string): Promise<HabitEntry | null>;
  upsertEntry(draft: EntryDraft, asUser?: string): Promise<HabitEntry>;
  deleteEntry(habitId: string, date: ISODate, asUser?: string): Promise<void>;
  createExercise(name: string, id?: string, asUser?: string): Promise<Exercise>;
  createItem(habitId: string, name: string, id?: string, asUser?: string): Promise<HabitItem>;
  /** Uploads to a path chosen in advance. A file already there counts as done: the op may be a retry. */
  uploadPhotoAt(path: string, file: Blob, contentType: string, asUser?: string): Promise<void>;
  removePhoto(path: string, asUser?: string): Promise<void>;
}

/** A backend: what the app calls, and what the sync engine calls. */
export type RemoteStore = HabitStore & SyncRemote;

export const EXERCISE_IN_USE = "An entry uses this exercise, so it stays.";

export class StoreError extends Error {
  /** The Postgres error code, e.g. "23503" for a foreign key, or "storage" when this phone's offline storage failed. */
  readonly code?: string;
  /** The HTTP status; 0 when the request never reached the server. */
  readonly status?: number;

  constructor(message: string, options: { code?: string; status?: number; cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.code = options.code;
    this.status = options.status;
  }
}
