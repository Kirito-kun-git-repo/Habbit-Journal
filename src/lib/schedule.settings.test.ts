import { describe, expect, it } from "vitest";
import type { HabitSettings } from "./data/types";
import { cleanSettings, settingsProblem, targetLabel } from "./schedule";

const DAILY_TICK: HabitSettings = { schedule: "daily", weekdays: [], tracking: "check", target: null, unit: null, has_list: false, has_parts: false };
const READ: HabitSettings = { schedule: "daily", weekdays: [], tracking: "amount", target: 20, unit: "pages", has_list: false, has_parts: false };
const SWIM: HabitSettings = { schedule: "weekdays", weekdays: [0, 2, 4], tracking: "check", target: null, unit: null, has_list: false, has_parts: false };
const DSA: HabitSettings = { schedule: "weekly", weekdays: [], tracking: "amount", target: 15, unit: "questions", has_list: false, has_parts: false };
const GYM: HabitSettings = { schedule: "weekly", weekdays: [], tracking: "workout", target: null, unit: null, has_list: false, has_parts: false };
const STRETCH: HabitSettings = { schedule: "weekly", weekdays: [], tracking: "check", target: 3, unit: null, has_list: false, has_parts: false };

describe("targetLabel", () => {
  it("labels the target by what it counts", () => {
    expect(targetLabel(DAILY_TICK, false)).toBeNull();
    expect(targetLabel(READ, false)).toBe("Target per day (optional)");
    expect(targetLabel({ ...SWIM, tracking: "amount" }, false)).toBe("Target per day (optional)");
    expect(targetLabel(DSA, false)).toBe("Total per week");
    expect(targetLabel(DSA, true)).toBe("Total per week");
    expect(targetLabel(STRETCH, false)).toBe("Times per week");
    expect(targetLabel(GYM, false)).toBe("Times per week");
  });

  it("hides the target on a weekly habit with subtasks: each subtask once is the goal", () => {
    expect(targetLabel(GYM, true)).toBeNull();
    expect(targetLabel(STRETCH, true)).toBeNull();
  });
});

describe("settingsProblem", () => {
  it("accepts the spec's habits", () => {
    expect(settingsProblem(READ, false)).toBeNull();
    expect(settingsProblem(SWIM, false)).toBeNull();
    expect(settingsProblem(DSA, false)).toBeNull();
    expect(settingsProblem(GYM, true)).toBeNull();
    expect(settingsProblem(STRETCH, false)).toBeNull();
  });

  it("needs at least one day for a weekday habit", () => {
    expect(settingsProblem({ ...SWIM, weekdays: [] }, false)).toBe("Pick at least one day.");
  });

  it("lets an amount go without a target, and refuses a target of 0", () => {
    expect(settingsProblem({ ...DSA, target: null }, false)).toBe("Set a target above 0.");
    expect(settingsProblem({ ...READ, target: null }, false)).toBeNull();
    expect(settingsProblem({ ...READ, target: 0 }, false)).toBe("Set the target above 0, or leave it empty.");
  });

  it("keeps times per week a whole number from 1 to 7", () => {
    const message = "Times per week must be 1 to 7.";
    expect(settingsProblem({ ...STRETCH, target: null }, false)).toBe(message);
    expect(settingsProblem({ ...STRETCH, target: 0 }, false)).toBe(message);
    expect(settingsProblem({ ...STRETCH, target: 8 }, false)).toBe(message);
    expect(settingsProblem({ ...STRETCH, target: 2.5 }, false)).toBe(message);
    expect(settingsProblem({ ...STRETCH, target: 7 }, false)).toBeNull();
    expect(settingsProblem({ ...STRETCH, target: null }, true)).toBeNull();
  });

  it("caps the unit at 24 characters", () => {
    expect(settingsProblem({ ...DSA, unit: "q".repeat(25) }, false)).toBe("Keep the unit to 24 characters.");
    expect(settingsProblem({ ...DSA, unit: "q".repeat(24) }, false)).toBeNull();
  });
});

describe("cleanSettings", () => {
  it("keeps weekdays only for a weekday schedule, sorted and unique", () => {
    expect(cleanSettings({ ...SWIM, weekdays: [4, 0, 2, 0] }, false).weekdays).toEqual([0, 2, 4]);
    expect(cleanSettings({ ...DAILY_TICK, weekdays: [1] }, false).weekdays).toEqual([]);
  });

  it("keeps the target only where the form shows it", () => {
    expect(cleanSettings({ ...DAILY_TICK, target: 5 }, false).target).toBeNull();
    expect(cleanSettings({ ...GYM, target: 3 }, true).target).toBeNull();
    expect(cleanSettings(STRETCH, false).target).toBe(3);
    expect(cleanSettings(DSA, false).target).toBe(15);
  });

  it("keeps a trimmed unit only for an amount", () => {
    expect(cleanSettings({ ...DSA, unit: "  questions " }, false).unit).toBe("questions");
    expect(cleanSettings({ ...DSA, unit: "   " }, false).unit).toBeNull();
    expect(cleanSettings({ ...STRETCH, unit: "sessions" }, false).unit).toBeNull();
  });

  it("keeps the list only for an amount", () => {
    expect(cleanSettings({ ...READ, has_list: true, has_parts: false }, false).has_list).toBe(true);
    expect(cleanSettings({ ...DAILY_TICK, has_list: true, has_parts: false }, false).has_list).toBe(false);
  });

  it("returns the settings and nothing else", () => {
    expect(cleanSettings(DSA, false)).toEqual(DSA);
  });
});
