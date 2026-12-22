import { describe, expect, it } from "vitest";
import { makeHabit as habit } from "@/lib/testFixtures";
import { canLogOn, canMoveTo, moveMark } from "./moves";

const TODAY = "2026-12-23";
const gym = habit({ id: "gym" });

describe("canLogOn", () => {
  it("allows today and the past, never the future", () => {
    expect(canLogOn("2026-12-22", TODAY)).toBe(true);
    expect(canLogOn(TODAY, TODAY)).toBe(true);
    expect(canLogOn("2026-12-24", TODAY)).toBe(false);
    expect(canLogOn("2027-01-01", TODAY)).toBe(false);
  });
});

describe("canMoveTo", () => {
  it("takes an empty day, today or earlier", () => {
    expect(canMoveTo(gym, "2026-12-22", TODAY, false)).toBe(true);
    expect(canMoveTo(gym, TODAY, TODAY, false)).toBe(true);
    expect(canMoveTo(gym, "2026-12-24", TODAY, false)).toBe(false);
    expect(canMoveTo(gym, "2026-12-22", TODAY, true)).toBe(false);
  });

  it("refuses a day from the archive date on", () => {
    const archived = habit({ id: "gym", archived_on: "2026-12-20" });
    expect(canMoveTo(archived, "2026-12-19", TODAY, false)).toBe(true);
    expect(canMoveTo(archived, "2026-12-20", TODAY, false)).toBe(false);
  });
});

describe("moveMark", () => {
  it("marks the picked-up day, the open days and the day under the finger", () => {
    const drag = { from: TODAY, over: "2026-12-22" };
    expect(moveMark(drag, gym, TODAY, TODAY, true)).toBe("source");
    expect(moveMark(drag, gym, "2026-12-22", TODAY, false)).toBe("over");
    expect(moveMark(drag, gym, "2026-12-21", TODAY, false)).toBe("open");
    expect(moveMark(drag, gym, "2026-12-20", TODAY, true)).toBeUndefined();
    expect(moveMark(drag, gym, "2026-12-24", TODAY, false)).toBeUndefined();
  });
});
