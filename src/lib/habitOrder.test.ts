import { describe, expect, it } from "vitest";
import { moveHabitInList } from "./habitOrder";
import { makeHabit } from "./testFixtures";

const a = makeHabit({ id: "a" });
const old = makeHabit({ id: "old", archived_on: "2026-12-22" });
const b = makeHabit({ id: "b" });
const ids = (list: { id: string }[] | null) => list?.map((habit) => habit.id) ?? null;

describe("moveHabitInList", () => {
  it("swaps two neighbours", () => {
    expect(ids(moveHabitInList([a, b], "a", 1))).toEqual(["b", "a"]);
  });

  it("skips an archived habit, which keeps its place", () => {
    expect(ids(moveHabitInList([a, old, b], "a", 1))).toEqual(["b", "old", "a"]);
    expect(ids(moveHabitInList([a, old, b], "b", -1))).toEqual(["b", "old", "a"]);
  });

  it("returns null with no active habit that way, or for an unknown id", () => {
    expect(moveHabitInList([old, a], "a", -1)).toBeNull();
    expect(moveHabitInList([a, old], "a", 1)).toBeNull();
    expect(moveHabitInList([a, b], "nope", 1)).toBeNull();
  });
});
