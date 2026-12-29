import { describe, expect, it } from "vitest";
import type { HabitEntry, Subtask, WorkoutBlock, WorkoutSet } from "./data/types";
import {
  addSet,
  blocksFromDraft,
  countLostSets,
  confirmSet,
  draftFromBlocks,
  draftFromPrevious,
  confirmHinted,
  draftSetValue,
  isHinted,
  editSet,
  isShownBlock,
  newBlock,
  prefillGroups,
  stepWeight,
  workoutForSave,
  workoutGroups,
  type DraftBlock,
  type DraftSet,
  type Session,
} from "./workout";

const s = (weight: number | null, reps: number): WorkoutSet => ({ weight, reps });

/** A copied row: empty inputs, last time's set as the placeholder. */
const hinted = (hint: WorkoutSet | null): DraftSet => ({ weight: "", reps: "", confirmed: false, hint });

/** A logged row with typed values. */
const typed = (weight: string, reps: string, hint: WorkoutSet | null = null): DraftSet => ({
  weight,
  reps,
  confirmed: true,
  hint,
});

const block = (subtaskId: string | null, exerciseId: string, sets: WorkoutSet[]): WorkoutBlock => ({
  subtask_id: subtaskId,
  exercise_id: exerciseId,
  sets,
});

function entry(date: string, workout: WorkoutBlock[], habitId = "gym"): HabitEntry {
  return {
    id: `${habitId}-${date}`,
    habit_id: habitId,
    user_id: "user-1",
    date,
    completed: false,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout,
    items: [], parts: [],
    created_at: "",
    updated_at: "",
  };
}

function split(id: string, name: string, position: number): Subtask {
  return {
    id,
    habit_id: "gym",
    user_id: "user-1",
    name,
    position,
    image_path: null,
    created_at: "",
    updated_at: "",
  };
}

const SPLITS = [split("chest", "Chest", 0), split("back", "Back", 1), split("legs", "Legs", 2)];

describe("opening a draft", () => {
  it("opens saved sets as confirmed rows", () => {
    const draft = draftFromBlocks([
      block("chest", "bench", [s(60, 10), s(null, 12)]),
      block("chest", "pushup", [s(null, 15)]),
    ]);
    expect(draft[0]).toMatchObject({
      subtaskId: "chest",
      exerciseId: "bench",
      sets: [typed("60", "10"), typed("", "12")],
    });
    expect(draft[1].sets).toEqual([typed("", "15")]);
    expect(draft[0].key).not.toBe(draft[1].key);
  });

  it("copies a previous session as unconfirmed, hinted rows", () => {
    const draft = draftFromPrevious([block("chest", "bench", [s(60, 10), s(62.5, 8)])], "chest");
    expect(draft[0]).toMatchObject({
      subtaskId: "chest",
      exerciseId: "bench",
      sets: [hinted(s(60, 10)), hinted(s(62.5, 8))],
    });
  });

  it("starts a new exercise from its last session, or with one empty row", () => {
    const previous: Session = {
      date: "2026-12-07",
      habitId: "gym",
      subtaskId: "chest",
      sets: [s(60, 10), s(65, 8)],
    };
    expect(newBlock("bench", "chest", previous)).toMatchObject({
      subtaskId: "chest",
      exerciseId: "bench",
      sets: [hinted(s(60, 10)), hinted(s(65, 8))],
    });
    expect(newBlock("bench", null, null).sets).toEqual([hinted(null)]);
  });
});

describe("editing sets", () => {
  it("confirms a copied row with last time's values", () => {
    expect(confirmSet(hinted(s(62.5, 8)))).toEqual(typed("62.5", "8", s(62.5, 8)));
    expect(confirmSet({ ...hinted(s(62.5, 8)), reps: "6" })).toEqual(typed("62.5", "6", s(62.5, 8)));
    expect(confirmSet(hinted(s(null, 12)))).toEqual(typed("", "12", s(null, 12)));
    expect(confirmSet(hinted(null))).toEqual(typed("", ""));
  });

  it("logs a row when the user types into it", () => {
    // Typing 8 reps over a copied 60×10 keeps last time's 60 kg.
    expect(editSet(hinted(s(60, 10)), "reps", "8")).toEqual(typed("60", "8"));
  });

  it("keeps a typed set when ✓ follows, however often", () => {
    const row = editSet(editSet(hinted(s(60, 10)), "weight", "65"), "reps", "8");
    expect(confirmSet(confirmSet(row))).toEqual(row);
    expect(draftSetValue(confirmSet(row))).toEqual(s(65, 8));
    // A weight cleared for a bodyweight set stays clear too.
    const bodyweight = editSet(row, "weight", "");
    expect(draftSetValue(confirmSet(bodyweight))).toEqual(s(null, 8));
  });

  it("keeps a cleared weight clear, which makes it a bodyweight set", () => {
    const cleared = editSet(typed("60", "8", s(60, 10)), "weight", "");
    expect(cleared).toEqual(typed("", "8"));
    expect(draftSetValue(cleared)).toEqual(s(null, 8));
  });

  it("steps the weight by 2.5 kg from what the row shows", () => {
    expect(stepWeight(hinted(s(60, 10)), 2.5)).toEqual(typed("62.5", "10"));
    expect(stepWeight(hinted(null), 2.5)).toEqual(typed("2.5", ""));
    expect(stepWeight(typed("2.5", "10"), -2.5).weight).toBe("0");
    expect(stepWeight(typed("0", "10"), -2.5).weight).toBe("0");
    expect(stepWeight(typed("999", "1"), 2.5).weight).toBe("1000");
    expect(stepWeight(typed("62,5", "8"), 2.5).weight).toBe("65");
  });

  it("leaves a bodyweight row alone when − is pressed, and + still starts at 2.5", () => {
    expect(stepWeight(hinted(s(null, 15)), -2.5)).toEqual(hinted(s(null, 15)));
    expect(stepWeight(typed("", "15"), -2.5)).toEqual(typed("", "15"));
    expect(stepWeight(hinted(s(null, 15)), 2.5)).toEqual(typed("2.5", "15"));
  });

  it("adds a row hinting the row above", () => {
    const logged: DraftBlock = { key: "k1", subtaskId: "chest", exerciseId: "bench", sets: [typed("65", "8")] };
    expect(addSet(logged).sets).toEqual([typed("65", "8"), hinted(s(65, 8))]);
    expect(addSet({ ...logged, sets: [hinted(s(70, 6))] }).sets[1]).toEqual(hinted(s(70, 6)));
    expect(addSet({ ...logged, sets: [hinted(null)] }).sets[1]).toEqual(hinted(null));
    expect(addSet({ ...logged, sets: [] }).sets).toEqual([hinted(null)]);
  });
});

describe("draftSetValue", () => {
  it("stores nothing for an unconfirmed row", () => {
    expect(draftSetValue(hinted(s(60, 10)))).toBeNull();
  });

  it("reads typed values, blanks as bodyweight, and falls back to the hint", () => {
    expect(draftSetValue(typed("62.5", "8"))).toEqual(s(62.5, 8));
    expect(draftSetValue(typed(" 60 ", " 10 "))).toEqual(s(60, 10));
    expect(draftSetValue(typed("62,5", "8"))).toEqual(s(62.5, 8));
    expect(draftSetValue(typed("", "12"))).toEqual(s(null, 12));
    expect(draftSetValue(typed("", "", s(60, 10)))).toEqual(s(60, 10));
  });

  it("rejects values out of range", () => {
    expect(draftSetValue(typed("60", "0"))).toBeNull();
    expect(draftSetValue(typed("60", ""))).toBeNull();
    expect(draftSetValue(typed("60", "1000"))).toBeNull();
    expect(draftSetValue(typed("1200", "5"))).toBeNull();
    expect(draftSetValue(typed("sixty", "5"))).toBeNull();
  });
});

describe("blocksFromDraft", () => {
  it("keeps confirmed valid sets, and an exercise left with none", () => {
    const draft: DraftBlock[] = [
      {
        key: "a",
        subtaskId: "chest",
        exerciseId: "bench",
        sets: [typed("60", "10"), hinted(s(65, 8)), typed("", "", s(70, 6))],
      },
      { key: "b", subtaskId: "chest", exerciseId: "fly", sets: [hinted(s(15, 12))] },
      { key: "c", subtaskId: null, exerciseId: "pushup", sets: [typed("", "15"), typed("", "0")] },
    ];
    expect(blocksFromDraft(draft)).toEqual([
      block("chest", "bench", [s(60, 10), s(70, 6)]),
      block("chest", "fly", []),
      block(null, "pushup", [s(null, 15)]),
    ]);
  });
});

describe("countLostSets", () => {
  it("counts the logged rows a save would drop, in the shown splits only", () => {
    const draft: DraftBlock[] = [
      { key: "a", subtaskId: "chest", exerciseId: "bench", sets: [typed("60", "10"), typed("60", ""), hinted(s(65, 8))] },
      { key: "b", subtaskId: "chest", exerciseId: "fly", sets: [typed("", "")] },
      { key: "c", subtaskId: "back", exerciseId: "row", sets: [typed("50", "")] },
    ];
    expect(countLostSets(draft, ["chest"])).toBe(2);
    expect(countLostSets(draft, ["back"])).toBe(1);
    expect(countLostSets([], ["chest"])).toBe(0);
  });
});

describe("an exercise saved with no sets", () => {
  const history = [
    entry("2026-12-07", [block("chest", "bench", [s(60, 10), s(65, 8)])]),
    entry("2026-12-14", [block("chest", "bench", []), block("chest", "fly", [])]),
  ];

  it("opens with rows to fill, hinted by its own last sets", () => {
    const draft = draftFromBlocks(history[1].workout, history, "2026-12-14");
    expect(draft.map((b) => b.sets)).toEqual([[hinted(s(60, 10)), hinted(s(65, 8))], [hinted(null)]]);
  });

  it("copies to the next session of the split", () => {
    const { draft, copiedFrom } = prefillGroups([], ["chest"], history, "gym", "2026-12-21");
    expect(copiedFrom).toEqual({ chest: "2026-12-14" });
    expect(draft.map((b) => [b.exerciseId, b.sets])).toEqual([
      ["bench", [hinted(s(60, 10)), hinted(s(65, 8))]],
      ["fly", [hinted(null)]],
    ]);
  });
});

describe("groups", () => {
  it("lists ticked splits in the habit's order, or one group without splits", () => {
    expect(workoutGroups(SPLITS, ["legs", "chest"])).toEqual(["chest", "legs"]);
    expect(workoutGroups(SPLITS, [])).toEqual([]);
    expect(workoutGroups(SPLITS, ["deleted-split"])).toEqual([]);
    expect(workoutGroups([], [])).toEqual([null]);
  });

  it("shows saved blocks of live splits only", () => {
    expect(isShownBlock(block("chest", "bench", [s(60, 10)]), SPLITS)).toBe(true);
    expect(isShownBlock(block("deleted-split", "bench", [s(60, 10)]), SPLITS)).toBe(false);
    expect(isShownBlock(block(null, "bench", [s(60, 10)]), SPLITS)).toBe(false);
    expect(isShownBlock(block(null, "bench", [s(60, 10)]), [])).toBe(true);
  });
});

describe("prefillGroups", () => {
  const history = [
    entry("2026-12-07", [
      block("chest", "bench", [s(60, 10), s(65, 8)]),
      block("chest", "pushup", [s(null, 15)]),
    ]),
    entry("2026-12-08", [block("back", "row", [s(50, 10)])]),
  ];

  it("copies the last session into groups with nothing in the draft", () => {
    const saved: DraftBlock[] = [{ key: "k", subtaskId: "back", exerciseId: "row", sets: [typed("55", "8")] }];
    const { draft, copiedFrom } = prefillGroups(saved, ["chest", "back"], history, "gym", "2026-12-14");
    expect(draft.map((b) => [b.subtaskId, b.exerciseId])).toEqual([
      ["back", "row"],
      ["chest", "bench"],
      ["chest", "pushup"],
    ]);
    expect(draft[1].sets).toEqual([hinted(s(60, 10)), hinted(s(65, 8))]);
    expect(copiedFrom).toEqual({ chest: "2026-12-07" });
  });

  it("leaves a split with no earlier session empty", () => {
    expect(prefillGroups([], ["legs"], history, "gym", "2026-12-14")).toEqual({ draft: [], copiedFrom: {} });
  });

  it("keys a habit without splits as day", () => {
    const home = [entry("2026-12-10", [block(null, "pushup", [s(null, 20)])], "home")];
    const { draft, copiedFrom } = prefillGroups([], [null], home, "home", "2026-12-17");
    expect(copiedFrom).toEqual({ day: "2026-12-10" });
    expect(draft[0]).toMatchObject({ subtaskId: null, exerciseId: "pushup", sets: [hinted(s(null, 20))] });
  });
});

describe("workoutForSave", () => {
  it("saves ticked splits, drops unticked ones, and keeps deleted splits' blocks", () => {
    const saved = [
      block("chest", "bench", [s(60, 10)]),
      block("back", "row", [s(50, 10)]),
      block("deleted-split", "squat", [s(80, 5)]),
    ];
    const draft: DraftBlock[] = [
      { key: "1", subtaskId: "chest", exerciseId: "bench", sets: [typed("62.5", "8"), hinted(s(65, 8))] },
      { key: "2", subtaskId: "back", exerciseId: "row", sets: [typed("50", "10")] },
    ];
    // Back was unticked before saving.
    expect(workoutForSave(saved, draft, ["chest"], SPLITS)).toEqual([
      block("chest", "bench", [s(62.5, 8)]),
      block("deleted-split", "squat", [s(80, 5)]),
    ]);
  });

  it("saves the one group of a habit without splits", () => {
    const saved = [block(null, "pushup", [s(null, 15)]), block("old-split", "row", [s(40, 10)])];
    const draft: DraftBlock[] = [{ key: "3", subtaskId: null, exerciseId: "pushup", sets: [typed("", "18")] }];
    expect(workoutForSave(saved, draft, [null], [])).toEqual([
      block(null, "pushup", [s(null, 18)]),
      block("old-split", "row", [s(40, 10)]),
    ]);
  });
});

describe("confirmHinted", () => {
  const hint = { weight: 40, reps: 8 };
  const block: DraftBlock = {
    key: "k",
    subtaskId: null,
    exerciseId: "bench",
    sets: [
      { weight: "", reps: "", confirmed: false, hint },
      { weight: "45", reps: "6", confirmed: true, hint: null },
      { weight: "", reps: "", confirmed: false, hint: null },
    ],
  };

  it("logs the rows that still show last session, and no other row", () => {
    const next = confirmHinted(block);
    expect(next.sets.map((set) => draftSetValue(set))).toEqual([{ weight: 40, reps: 8 }, { weight: 45, reps: 6 }, null]);
    expect(next.sets[2]).toEqual(block.sets[2]);
  });

  it("knows a grey row from a typed or an empty one", () => {
    expect(block.sets.map(isHinted)).toEqual([true, false, false]);
  });
});
