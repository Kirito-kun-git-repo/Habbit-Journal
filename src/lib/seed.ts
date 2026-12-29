/**
 * Development-only demo data, so the grid, journal, weekly, and consistency
 * views can be looked at with realistic content. Never exposed in production
 * builds — the entry point is guarded by NODE_ENV in the UI.
 */
import { remoteStore as store, type EntryItem, type EntryPart, type HabitSettings, type Subtask, type WorkoutBlock, type WorkoutSet } from "@/lib/data";
import { COLOR_PRESETS } from "@/lib/colors";
import { addDays, today } from "@/lib/dates";
import { draftFromEntry } from "@/lib/quick";
import { storedCompleted, weekdayIndex } from "@/lib/schedule";

const HABITS = ["Gym", "Read", "DSA", "Swim", "Drink water", "Meditation", "Sleep before 11 PM", "System design"];

// One habit per schedule and tracking type. Anything not listed is a daily tick.
const SETTINGS: Record<string, HabitSettings> = {
  // Four splits, each once a week, on whichever day suits.
  Gym: { schedule: "weekly", weekdays: [], tracking: "workout", target: null, unit: null, has_list: false, has_parts: false },
  Read: { schedule: "daily", weekdays: [], tracking: "amount", target: 20, unit: "pages", has_list: false, has_parts: false },
  // A weekly total, done on whichever days suit.
  DSA: { schedule: "weekly", weekdays: [], tracking: "amount", target: 15, unit: "questions", has_list: false, has_parts: true },
  // Three topics a week, each with a name from the list below.
  "System design": { schedule: "weekly", weekdays: [], tracking: "amount", target: 3, unit: "topics", has_list: true, has_parts: false },
  Swim: { schedule: "weekdays", weekdays: [0, 2, 4], tracking: "check", target: null, unit: null, has_list: false, has_parts: false },
};

const SUBTASKS: Record<string, string[]> = {
  Gym: ["Chest", "Back", "Legs", "Shoulders"],
  // A daily habit with subtasks, so part-finished days show up in the grid.
  "Drink water": ["Morning bottle", "Afternoon bottle", "Evening bottle"],
};

// The demo logs these in order, one a day.
const TOPICS = ["Caching", "Load balancing", "Sharding", "Message queues", "Consistent hashing", "Rate limiting"];

// Rough weekly rhythms — how likely each habit is to get done, by weekday.
const CADENCE: Record<string, number[]> = {
  Gym: [0.85, 0.75, 0.3, 0.75, 0.55, 0.65, 0.2],
  Read: [0.7, 0.75, 0.6, 0.8, 0.5, 0.85, 0.9],
  DSA: [0.85, 0.8, 0.75, 0.8, 0.6, 0.35, 0.25],
  // Mon/Wed/Fri, plus the odd Saturday swim on a day it isn't due.
  Swim: [0.85, 0, 0.8, 0, 0.75, 0.2, 0],
  "Drink water": [0.95, 0.9, 0.95, 0.9, 0.85, 0.7, 0.75],
  Meditation: [0.6, 0.55, 0.6, 0.5, 0.45, 0.7, 0.8],
  "Sleep before 11 PM": [0.7, 0.65, 0.6, 0.55, 0.2, 0.25, 0.7],
  "System design": [0.6, 0.2, 0.6, 0.2, 0.5, 0.4, 0.1],
};

const NOTES: Record<string, string[]> = {
  Gym: [
    "Chest day — bench finally moved past the plateau.",
    "Back: rows felt strong, pull-ups still grinding.",
    "Legs. Increased squat weight to 80kg.",
    "Short session, 25 minutes, but showed up.",
  ],
  Read: [
    "Finished 40 pages. The middle section drags.",
    "Read on the balcony before the heat set in.",
    "Two chapters. Took notes on the argument in ch. 7.",
  ],
  DSA: [
    "Two graph problems. Union-find finally clicked.",
    "Sliding window set. Got 3 of 4 without hints.",
    "Reviewed yesterday's mistakes instead of new problems.",
  ],
  Swim: ["40 lengths at a steady pace.", "Drills today — kick sets and catch-up stroke."],
  Meditation: ["Ten minutes, mostly restless.", "Twenty minutes. Much calmer afterwards."],
  "Drink water": ["Three full bottles.", "Kept the bottle on the desk — that's the whole trick."],
  "Sleep before 11 PM": ["Lights out at 10:40.", "Close — 11:10, but no screens after 10."],
};

type Lift = { name: string; start: number | null; reps: number };

// Gym exercises per split: a starting load in kg (null = bodyweight) and reps.
const LIFTS: Record<string, Lift[]> = {
  Chest: [
    { name: "Bench Press", start: 60, reps: 8 },
    { name: "Incline Dumbbell Press", start: 22, reps: 10 },
    { name: "Cable Fly", start: 15, reps: 12 },
    { name: "Push-up", start: null, reps: 15 },
  ],
  Back: [
    { name: "Deadlift", start: 100, reps: 5 },
    { name: "Barbell Row", start: 50, reps: 8 },
    { name: "Lat Pulldown", start: 45, reps: 10 },
    { name: "Pull-up", start: null, reps: 6 },
  ],
  Legs: [
    { name: "Squat", start: 80, reps: 6 },
    { name: "Romanian Deadlift", start: 60, reps: 8 },
    { name: "Leg Press", start: 120, reps: 10 },
  ],
  Shoulders: [
    { name: "Overhead Press", start: 40, reps: 6 },
    { name: "Lateral Raise", start: 8, reps: 12 },
    { name: "Face Pull", start: 20, reps: 15 },
  ],
};

/** Three working sets for a split's nth session (0 = first). The load steps up every second session. */
function liftSets(lift: Lift, n: number): WorkoutSet[] {
  const level = Math.floor(n / 2);
  if (lift.start === null) {
    const reps = lift.reps + level;
    return [
      { weight: null, reps },
      { weight: null, reps: reps - 1 },
      { weight: null, reps: reps - 3 },
    ];
  }
  // Barbell lifts climb 2.5 kg at a time; light dumbbell and cable work, 1 kg.
  const step = lift.start >= 40 ? 2.5 : 1;
  const weight = lift.start + step * level;
  return [
    { weight, reps: lift.reps },
    { weight, reps: lift.reps },
    { weight: weight + step, reps: lift.reps - 2 },
  ];
}

/** A small generated image, so photo handling can be exercised without assets. */
/** A question and what was learned from it, for the demo's cards. */
const QUESTIONS: [string, string][] = [
  ["Two pointers on a sorted array", "Move the side that cannot be part of the answer."],
  ["Sliding window maximum", "A deque keeps the candidates in falling order."],
  ["Cycle in a linked list", "Fast and slow pointers meet inside the cycle."],
  ["Binary search on the answer", "Search the value space when the check is monotonic."],
  ["Top K frequent", "A bucket for each count is O(n), with no heap."],
  ["Course schedule", "A topological sort finds the cycle."],
  ["Merge intervals", "Sort by start, then extend the last interval."],
];

function makePhoto(label: string, seed: number): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 420;
  const ctx = canvas.getContext("2d")!;
  const hue = (seed * 47) % 360;
  ctx.fillStyle = `hsl(${hue}, 24%, 82%)`;
  ctx.fillRect(0, 0, 640, 420);
  ctx.fillStyle = `hsl(${(hue + 40) % 360}, 30%, 62%)`;
  for (let i = 0; i < 5; i += 1) {
    ctx.fillRect(60 + i * 110, 420 - 60 - ((seed * (i + 3)) % 240), 70, 400);
  }
  ctx.fillStyle = "rgba(35,30,26,0.75)";
  ctx.font = "600 28px system-ui, sans-serif";
  ctx.fillText(label, 40, 62);
  return new Promise((resolve) =>
    canvas.toBlob(
      (blob) => resolve(new File([blob!], `${label.toLowerCase().replace(/\W+/g, "-")}.jpg`, { type: "image/jpeg" })),
      "image/jpeg",
      0.82,
    ),
  );
}

// Deterministic pseudo-random so a reseed looks the same.
function rand(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export async function seedDemoData(days = 38) {
  const habits = await Promise.all(
    HABITS.map((name, i) =>
      store.createHabit(name, COLOR_PRESETS[i % COLOR_PRESETS.length].hex, null, SETTINGS[name]),
    ),
  );

  const subtasksByHabit: Record<string, Subtask[]> = {};
  for (const habit of habits) {
    const created: Subtask[] = [];
    for (const name of SUBTASKS[habit.name] ?? []) created.push(await store.createSubtask(habit.id, name));
    subtasksByHabit[habit.id] = created;
  }
  const topicIds: string[] = [];
  const design = habits.find((h) => h.has_list);
  if (design) for (const topic of TOPICS) topicIds.push((await store.createItem(design.id, topic)).id);
  let topicsDone = 0;

  const start = addDays(today(), -(days - 1));
  let photoBudget = 6;
  let seed = 1;
  // Gym splits already trained this week; the next gym day takes the first one left.
  let splitsDone = new Set<string>();

  for (let dayIndex = 0; dayIndex < days; dayIndex += 1) {
    const date = addDays(start, dayIndex);
    const weekday = weekdayIndex(date);
    if (weekday === 0) splitsDone = new Set();

    for (const habit of habits) {
      seed += 1;
      const chance = CADENCE[habit.name]?.[weekday] ?? 0.6;
      if (rand(seed) > chance) continue;

      const subtasks = subtasksByHabit[habit.id] ?? [];
      let doneSubtasks = subtasks.map((s) => s.id);
      let amount: number | null = null;
      let items: EntryItem[] = [];
      let parts: EntryPart[] = [];

      if (habit.schedule === "weekly" && subtasks.length > 0) {
        // One split per gym day, in order, until the week has all four.
        const next = subtasks.find((s) => !splitsDone.has(s.id));
        if (!next) continue;
        splitsDone.add(next.id);
        doneSubtasks = [next.id];
      } else if (habit.has_list) {
        doneSubtasks = [];
        amount = 1;
        items = [{ item_id: topicIds[topicsDone++ % topicIds.length], count: 1 }];
      } else if (habit.has_parts) {
        // One card for each question of the day, some with what was learned.
        doneSubtasks = [];
        amount = 1 + Math.floor(rand(seed + 2.1) * 3);
        parts = Array.from({ length: amount }, (_, n) => {
          const [title, note] = QUESTIONS[Math.floor(rand(seed + 3.1 + n) * QUESTIONS.length)];
          return { id: crypto.randomUUID(), title, photo_path: null, note: rand(seed + 3.7 + n) < 0.7 ? note : "" };
        });
      } else if (habit.tracking === "amount") {
        doneSubtasks = [];
        amount =
          habit.schedule === "weekly"
            ? 1 + Math.floor(rand(seed + 2.1) * 4) // a few questions toward the week
            : rand(seed + 2.1) < 0.7
              ? (habit.target ?? 1) // the day's pages, read in full
              : 5 + Math.floor(rand(seed + 2.3) * 12); // a short day
      } else if (subtasks.length > 0 && rand(seed + 1.4) < 0.35) {
        // Habits with subtasks land on a partial day now and then.
        const keep = 1 + Math.floor(rand(seed + 1.7) * (subtasks.length - 1));
        doneSubtasks = doneSubtasks.slice(0, keep);
      }

      const noteOptions = NOTES[habit.name] ?? [];
      const wantsNote = noteOptions.length > 0 && rand(seed + 0.3) < 0.28;
      const wantsPhoto = photoBudget > 0 && rand(seed + 0.6) < 0.06;

      let photoPath: string | null = null;
      if (wantsPhoto) {
        photoBudget -= 1;
        const file = await makePhoto(`${habit.name} · ${date}`, seed);
        photoPath = await store.uploadPhoto(file, habit.id, date);
      }

      await store.upsertEntry({
        habit_id: habit.id,
        date,
        completed: storedCompleted(
          habit,
          { completed: true, completed_subtasks: doneSubtasks, amount },
          subtasks,
        ),
        completed_subtasks: doneSubtasks,
        note: wantsNote ? noteOptions[Math.floor(rand(seed + 0.9) * noteOptions.length)] : null,
        photo_paths: photoPath ? [photoPath] : [],
        subtask_photos: {},
        amount,
        workout: [],
        items,
        parts,
      });
    }
  }

  await seedWorkouts();
}

/**
 * Sets for the gym days the loop above ticked. Each split's lifts climb every
 * second session, so the Journal shows records and lifts have a trend.
 */
async function seedWorkouts() {
  const gym = (await store.listHabits()).find((h) => h.tracking === "workout");
  if (!gym) return;
  const splits = (await store.listSubtasks()).filter((s) => s.habit_id === gym.id);

  const exerciseIds = new Map<string, string>();
  for (const lift of Object.values(LIFTS).flat()) {
    exerciseIds.set(lift.name, (await store.createExercise(lift.name)).id);
  }

  // Sessions so far, per split. Entries come back oldest first.
  const sessions = new Map<string, number>();
  const entries = (await store.listAllEntries()).filter((e) => e.habit_id === gym.id);
  for (const entry of entries) {
    const workout: WorkoutBlock[] = [];
    for (const split of splits) {
      if (!entry.completed_subtasks.includes(split.id)) continue;
      const n = sessions.get(split.id) ?? 0;
      sessions.set(split.id, n + 1);
      for (const lift of LIFTS[split.name] ?? []) {
        workout.push({
          subtask_id: split.id,
          exercise_id: exerciseIds.get(lift.name)!,
          sets: liftSets(lift, n),
        });
      }
    }
    if (workout.length > 0) await store.upsertEntry({ ...draftFromEntry(entry), workout });
  }
}
