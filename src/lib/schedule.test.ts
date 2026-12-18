import { describe, expect, it } from "vitest";
import { dateRange, weekStart } from "./dates";
import {
  cellState,
  dayProgressFor,
  didAnything,
  firstDayTicked,
  formatAmount,
  gridWeeks,
  habitSubtitle,
  isDue,
  isOffDay,
  isWeekly,
  storedCompleted,
  weekProgress,
  weekdayIndex,
  weekdaysLabel,
} from "./schedule";
import {
  dsa,
  gym,
  gymSplits,
  lookupFrom,
  makeEntry,
  makeHabit,
  makeSubtasks,
  meditate,
  read,
  stretch,
  swim,
} from "./testFixtures";

// Week of Monday 14 December 2026: Mon 14, Tue 15, Wed 16, Thu 17, Fri 18, Sat 19, Sun 20.
const WEEK = "2026-12-14";

describe("weekdayIndex", () => {
  it("numbers Monday 0 through Sunday 6", () => {
    expect(weekdayIndex("2026-12-14")).toBe(0);
    expect(weekdayIndex("2026-12-17")).toBe(3);
    expect(weekdayIndex("2026-12-20")).toBe(6);
    expect(weekdayIndex("2027-01-03")).toBe(6);
  });
});

describe("isDue, isOffDay, isWeekly", () => {
  it("makes a daily habit due every day", () => {
    expect(isDue(meditate, "2026-12-17")).toBe(true);
    expect(isOffDay(meditate, "2026-12-17")).toBe(false);
  });

  it("makes a Mon/Wed/Fri habit due on those days and off on the rest", () => {
    expect(isDue(swim, "2026-12-16")).toBe(true); // Wed
    expect(isOffDay(swim, "2026-12-16")).toBe(false);
    expect(isDue(swim, "2026-12-17")).toBe(false); // Thu
    expect(isOffDay(swim, "2026-12-17")).toBe(true);
  });

  it("never makes a weekly habit due on a single day", () => {
    expect(isDue(dsa, "2026-12-14")).toBe(false);
    expect(isOffDay(dsa, "2026-12-14")).toBe(false);
    expect(isWeekly(dsa)).toBe(true);
    expect(isWeekly(swim)).toBe(false);
  });
});

describe("dayProgressFor", () => {
  it("scores an amount against the per-day target", () => {
    expect(dayProgressFor(read, makeEntry("read", "2026-12-17", { amount: 10 }), [])).toEqual({
      fraction: 0.5,
      done: 10,
      total: 20,
      complete: false,
    });
    expect(dayProgressFor(read, makeEntry("read", "2026-12-17", { amount: 20 }), [])).toEqual({
      fraction: 1,
      done: 20,
      total: 20,
      complete: true,
    });
    expect(dayProgressFor(read, makeEntry("read", "2026-12-17", { amount: 25 }), [])).toEqual({
      fraction: 1,
      done: 25,
      total: 20,
      complete: true,
    });
    expect(dayProgressFor(read, undefined, [])).toEqual({ fraction: 0, done: 0, total: 20, complete: false });
  });

  it("ignores subtasks on an amount habit", () => {
    const subtasks = makeSubtasks("read", ["Fiction"]);
    const entry = makeEntry("read", "2026-12-17", { amount: 5, completed_subtasks: ["read-fiction"] });
    expect(dayProgressFor(read, entry, subtasks).fraction).toBe(0.25);
  });

  it("scores tick and workout habits the way dayProgress always has", () => {
    expect(dayProgressFor(meditate, makeEntry("meditate", "2026-12-17", { completed: true }), []).complete).toBe(true);
    const entry = makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] });
    expect(dayProgressFor(gym, entry, gymSplits)).toEqual({ fraction: 0.25, done: 1, total: 4, complete: false });
  });
});

describe("didAnything", () => {
  it("needs an amount above zero on an amount habit", () => {
    expect(didAnything(dsa, makeEntry("dsa", "2026-12-16", { amount: 0 }), [])).toBe(false);
    expect(didAnything(dsa, makeEntry("dsa", "2026-12-16", { amount: 4 }), [])).toBe(true);
  });

  it("needs a live subtask ticked on a habit with subtasks", () => {
    expect(didAnything(gym, makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-old"] }), gymSplits)).toBe(false);
    expect(didAnything(gym, makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] }), gymSplits)).toBe(true);
  });

  it("reads the toggle on a plain tick habit, and false without an entry", () => {
    expect(didAnything(meditate, makeEntry("meditate", "2026-12-17", { note: "Restless." }), [])).toBe(false);
    expect(didAnything(meditate, makeEntry("meditate", "2026-12-17", { completed: true }), [])).toBe(true);
    expect(didAnything(meditate, undefined, [])).toBe(false);
  });
});

describe("weekProgress", () => {
  it("adds a weekly amount up to its target (DSA: 4 + 5 + 3 + 3 = 15)", () => {
    const mon = makeEntry("dsa", "2026-12-14", { amount: 4 });
    const wed = makeEntry("dsa", "2026-12-16", { amount: 5 });
    const sat = makeEntry("dsa", "2026-12-19", { amount: 3 });
    const sun = makeEntry("dsa", "2026-12-20", { amount: 3 });
    expect(weekProgress(dsa, WEEK, lookupFrom([mon]), []).fraction).toBeCloseTo(0.27, 2);
    expect(weekProgress(dsa, WEEK, lookupFrom([mon, wed]), []).fraction).toBeCloseTo(0.6, 5);
    expect(weekProgress(dsa, WEEK, lookupFrom([mon, wed, sat]), []).fraction).toBeCloseTo(0.8, 5);
    expect(weekProgress(dsa, WEEK, lookupFrom([mon, wed, sat, sun]), [])).toEqual({
      fraction: 1,
      done: 15,
      total: 15,
      complete: true,
    });
  });

  it("rounds a decimal weekly total so 0.6 + 0.7 + 0.7 reaches a target of 2", () => {
    const run = makeHabit({ id: "run", schedule: "weekly", tracking: "amount", target: 2, unit: "km" });
    const entries = [
      makeEntry("run", "2026-12-14", { amount: 0.6 }),
      makeEntry("run", "2026-12-16", { amount: 0.7 }),
      makeEntry("run", "2026-12-18", { amount: 0.7 }),
    ];
    expect(weekProgress(run, WEEK, lookupFrom(entries), [])).toEqual({
      fraction: 1,
      done: 2,
      total: 2,
      complete: true,
    });
  });

  it("leaves the Sunday before and the Monday after out of the week", () => {
    const entries = [
      makeEntry("dsa", "2026-12-13", { amount: 7 }), // Sun, the week before
      makeEntry("dsa", "2026-12-20", { amount: 15 }), // Sun, this week
      makeEntry("dsa", "2026-12-21", { amount: 2 }), // Mon, the week after
    ];
    expect(weekProgress(dsa, WEEK, lookupFrom(entries), []).done).toBe(15);
    expect(weekProgress(dsa, "2026-12-21", lookupFrom(entries), []).done).toBe(2);
  });

  it("scores a week that crosses into a new month and year", () => {
    expect(weekStart("2027-01-03")).toBe("2026-12-28");
    const entries = [makeEntry("dsa", "2026-12-29", { amount: 8 }), makeEntry("dsa", "2027-01-02", { amount: 7 })];
    expect(weekProgress(dsa, "2026-12-28", lookupFrom(entries), []).complete).toBe(true);
  });

  it("counts distinct splits across the week (Gym: Chest twice is still one)", () => {
    const mon = makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] });
    const tue = makeEntry("gym", "2026-12-15", { completed_subtasks: ["gym-back"] });
    const thu = makeEntry("gym", "2026-12-17", { completed_subtasks: ["gym-chest"] });
    const fri = makeEntry("gym", "2026-12-18", { completed_subtasks: ["gym-legs", "gym-shoulders"] });
    expect(weekProgress(gym, WEEK, lookupFrom([mon, tue, thu]), gymSplits)).toEqual({
      fraction: 0.5,
      done: 2,
      total: 4,
      complete: false,
    });
    expect(weekProgress(gym, WEEK, lookupFrom([mon, tue, thu, fri]), gymSplits)).toEqual({
      fraction: 1,
      done: 4,
      total: 4,
      complete: true,
    });
  });

  it("ignores a split that has since been deleted", () => {
    const entry = makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-old", "gym-chest"] });
    expect(weekProgress(gym, WEEK, lookupFrom([entry]), gymSplits).done).toBe(1);
  });

  it("counts completed days against a times-per-week target", () => {
    const mon = makeEntry("stretch", "2026-12-14", { completed: true });
    const tue = makeEntry("stretch", "2026-12-15", { completed: false, note: "Too tired." });
    const wed = makeEntry("stretch", "2026-12-16", { completed: true });
    const fri = makeEntry("stretch", "2026-12-18", { completed: true });
    const partial = weekProgress(stretch, WEEK, lookupFrom([mon, tue, wed]), []);
    expect(partial.done).toBe(2);
    expect(partial.total).toBe(3);
    expect(partial.fraction).toBeCloseTo(2 / 3, 5);
    expect(weekProgress(stretch, WEEK, lookupFrom([mon, tue, wed, fri]), []).complete).toBe(true);
  });

  it("treats a weekly tick habit without a target as once a week", () => {
    const once = makeHabit({ id: "once", schedule: "weekly" });
    const entry = makeEntry("once", "2026-12-17", { completed: true });
    expect(weekProgress(once, WEEK, lookupFrom([entry]), [])).toEqual({
      fraction: 1,
      done: 1,
      total: 1,
      complete: true,
    });
  });
});

describe("gridWeeks", () => {
  // Today is Thursday 17 December; the strip runs Wed 9 Dec – Sun 3 Jan.
  const TODAY = "2026-12-17";
  const strip = dateRange("2026-12-09", "2027-01-03");
  const entryMap = {
    dsa: {
      "2026-12-08": makeEntry("dsa", "2026-12-08", { amount: 10 }),
      "2026-12-12": makeEntry("dsa", "2026-12-12", { amount: 5 }),
      "2026-12-14": makeEntry("dsa", "2026-12-14", { amount: 4 }),
    },
    gym: {
      "2026-12-14": makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] }),
      "2026-12-16": makeEntry("gym", "2026-12-16", { completed_subtasks: ["gym-chest", "gym-back"] }),
    },
  };
  const weeks = gridWeeks([meditate, dsa, gym], strip, entryMap, { gym: gymSplits }, TODAY);

  it("puts each week's result on its Sunday, for the weeks that have started", () => {
    // This week counts (it started on Monday 14); the weeks of 21 and 28 December have not.
    expect(Object.keys(weeks.pills.dsa)).toEqual(["2026-12-13", "2026-12-20"]);
    expect(weeks.pills.dsa["2026-12-20"]).toMatchObject({ done: 4, total: 15, complete: false });
  });

  it("scores the whole week, even the days before the strip's first day", () => {
    // Tuesday 8 December is off the strip, but its 10 still counts toward the week.
    expect(weeks.pills.dsa["2026-12-13"]).toEqual({ fraction: 1, done: 15, total: 15, complete: true });
  });

  it("gives this week's progress, from its Monday, for the line under the name", () => {
    expect(weeks.thisWeek.dsa).toMatchObject({ done: 4, total: 15 });
    // Distinct splits: Chest twice is still one.
    expect(weeks.thisWeek.gym).toMatchObject({ done: 2, total: 4 });
  });

  it("leaves habits that are not weekly out", () => {
    expect(weeks.pills.meditate).toBeUndefined();
    expect(weeks.thisWeek.meditate).toBeUndefined();
  });

  it("scores a started week across the year end as one week, on its Sunday 3 January", () => {
    // Today is Wednesday 6 January 2027. Mon 28 Dec – Sun 3 Jan has 6 on 30 Dec and 4 on 2 Jan.
    const yearEnd = {
      dsa: {
        "2026-12-30": makeEntry("dsa", "2026-12-30", { amount: 6 }),
        "2027-01-02": makeEntry("dsa", "2027-01-02", { amount: 4 }),
      },
    };
    const result = gridWeeks([dsa], dateRange("2026-12-21", "2027-01-10"), yearEnd, {}, "2027-01-06");
    expect(Object.keys(result.pills.dsa)).toEqual(["2026-12-27", "2027-01-03", "2027-01-10"]);
    expect(result.pills.dsa["2027-01-03"]).toMatchObject({ done: 10, total: 15, complete: false });
    // The weeks on either side count neither entry; this week (from Mon 4 Jan) is empty.
    expect(result.pills.dsa["2026-12-27"].done).toBe(0);
    expect(result.pills.dsa["2027-01-10"].done).toBe(0);
    expect(result.thisWeek.dsa.done).toBe(0);
  });

  it("scores a started week across a month end as one week", () => {
    // Mon 30 Nov – Sun 6 Dec 2026: 5 on the last day of November, 7 on 2 December.
    const monthEnd = {
      dsa: {
        "2026-11-30": makeEntry("dsa", "2026-11-30", { amount: 5 }),
        "2026-12-02": makeEntry("dsa", "2026-12-02", { amount: 7 }),
      },
    };
    const result = gridWeeks([dsa], dateRange("2026-11-23", "2026-12-13"), monthEnd, {}, TODAY);
    expect(result.pills.dsa["2026-12-06"]).toMatchObject({ done: 12, total: 15, complete: false });
    expect(result.pills.dsa["2026-11-29"].done).toBe(0);
    expect(result.pills.dsa["2026-12-13"].done).toBe(0);
  });
});

describe("firstDayTicked", () => {
  it("finds the first day of the week a split was ticked", () => {
    const lookup = lookupFrom([
      makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] }),
      makeEntry("gym", "2026-12-15", { completed_subtasks: ["gym-back"] }),
      makeEntry("gym", "2026-12-17", { completed_subtasks: ["gym-chest"] }),
    ]);
    expect(firstDayTicked(WEEK, lookup, "gym-chest")).toBe("2026-12-14");
    expect(firstDayTicked(WEEK, lookup, "gym-back")).toBe("2026-12-15");
    expect(firstDayTicked(WEEK, lookup, "gym-legs")).toBeNull();
  });
});

describe("cellState", () => {
  const water = makeHabit({ id: "water", name: "Drink water" });
  const bottles = makeSubtasks("water", ["Morning", "Afternoon", "Evening"]);

  it("checks a completed daily tick", () => {
    expect(cellState(meditate, makeEntry("meditate", "2026-12-17", { completed: true }), [])).toEqual({
      fraction: 1,
      complete: true,
      label: null,
      kind: "check",
    });
  });

  it("prints done/total on a part-finished day", () => {
    const entry = makeEntry("water", "2026-12-17", { completed_subtasks: ["water-morning", "water-afternoon"] });
    const state = cellState(water, entry, bottles);
    expect(state.label).toBe("2/3");
    expect(state.kind).toBe("label");
    expect(state.complete).toBe(false);
    expect(state.fraction).toBeCloseTo(2 / 3, 5);
  });

  it("marks a logged but unfinished day, and leaves an empty day empty", () => {
    expect(cellState(meditate, makeEntry("meditate", "2026-12-17", { note: "Restless." }), []).kind).toBe("logged");
    expect(cellState(meditate, undefined, [])).toEqual({ fraction: 0, complete: false, label: null, kind: "empty" });
  });

  it("prints the amount on a daily amount day", () => {
    expect(cellState(read, makeEntry("read", "2026-12-17", { amount: 12 }), [])).toEqual({
      fraction: 0.6,
      complete: false,
      label: "12",
      kind: "label",
    });
    expect(cellState(read, makeEntry("read", "2026-12-17", { amount: 20 }), [])).toEqual({
      fraction: 1,
      complete: true,
      label: "20",
      kind: "label",
    });
  });

  it("fills a weekly day fully when a split was done, and prints split initials in subtask order", () => {
    const entry = makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-back", "gym-chest"] });
    expect(cellState(gym, entry, gymSplits)).toEqual({ fraction: 1, complete: true, label: "CB", kind: "label" });
  });

  it("prints a weekly amount, and gives a weekly day with nothing done no fill", () => {
    expect(cellState(dsa, makeEntry("dsa", "2026-12-16", { amount: 4 }), [])).toEqual({
      fraction: 1,
      complete: true,
      label: "4",
      kind: "label",
    });
    expect(cellState(gym, makeEntry("gym", "2026-12-15", { note: "Rest day." }), gymSplits)).toEqual({
      fraction: 0,
      complete: false,
      label: null,
      kind: "logged",
    });
  });

  it("checks a weekly tick day", () => {
    expect(cellState(stretch, makeEntry("stretch", "2026-12-16", { completed: true }), [])).toEqual({
      fraction: 1,
      complete: true,
      label: null,
      kind: "check",
    });
  });
});

describe("storedCompleted", () => {
  it("completes a daily amount at its target", () => {
    const draft = (amount: number | null) => ({ completed: false, completed_subtasks: [], amount });
    expect(storedCompleted(read, draft(20), [])).toBe(true);
    expect(storedCompleted(read, draft(19), [])).toBe(false);
    expect(storedCompleted(read, draft(null), [])).toBe(false);
  });

  it("completes a weekly amount day on any amount above zero", () => {
    expect(storedCompleted(dsa, { completed: false, completed_subtasks: [], amount: 3 }, [])).toBe(true);
    expect(storedCompleted(dsa, { completed: true, completed_subtasks: [], amount: null }, [])).toBe(false);
  });

  it("completes a weekly day with subtasks on any live split", () => {
    const draft = (ids: string[]) => ({ completed: false, completed_subtasks: ids, amount: null });
    expect(storedCompleted(gym, draft(["gym-legs"]), gymSplits)).toBe(true);
    expect(storedCompleted(gym, draft([]), gymSplits)).toBe(false);
    expect(storedCompleted(gym, draft(["gym-old"]), gymSplits)).toBe(false);
  });

  it("keeps the daily rules for tick habits", () => {
    const water = makeHabit({ id: "water" });
    const bottles = makeSubtasks("water", ["Morning", "Evening"]);
    const draft = (ids: string[], completed = false) => ({ completed, completed_subtasks: ids, amount: null });
    expect(storedCompleted(water, draft(["water-morning", "water-evening"]), bottles)).toBe(true);
    expect(storedCompleted(water, draft(["water-morning"], true), bottles)).toBe(false);
    expect(storedCompleted(meditate, draft([], true), [])).toBe(true);
    expect(storedCompleted(meditate, draft([], false), [])).toBe(false);
  });
});

describe("labels", () => {
  it("formats amounts to at most two decimals", () => {
    expect(formatAmount(15)).toBe("15");
    expect(formatAmount(2.5)).toBe("2.5");
    expect(formatAmount(1 / 3)).toBe("0.33");
  });

  it("names weekdays in order", () => {
    expect(weekdaysLabel([0, 2, 4])).toBe("Mon · Wed · Fri");
    expect(weekdaysLabel([6, 5])).toBe("Sat · Sun");
  });

  it("subtitles each kind of habit", () => {
    expect(habitSubtitle(gym, { fraction: 0.5, done: 2, total: 4, complete: false })).toBe("2/4 this week");
    expect(habitSubtitle(dsa, { fraction: 0.8, done: 12, total: 15, complete: false })).toBe("12/15 questions");
    expect(habitSubtitle(swim, null)).toBe("Mon · Wed · Fri");
    expect(habitSubtitle(read, null)).toBe("20 pages a day");
    expect(habitSubtitle(meditate, null)).toBeNull();
    expect(habitSubtitle(dsa, null)).toBeNull();
    const pushups = makeHabit({ schedule: "weekly", tracking: "amount", target: 100 });
    expect(habitSubtitle(pushups, { fraction: 0.425, done: 42.5, total: 100, complete: false })).toBe("42.5/100");
  });
});
