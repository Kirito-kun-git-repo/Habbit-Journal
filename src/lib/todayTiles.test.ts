import { describe, expect, it } from "vitest";
import type { HabitItem } from "@/lib/data/types";
import type { ItemUsage } from "@/lib/items";
import { makeEntry, makeHabit } from "./testFixtures";
import { INK_DARK, INK_LIGHT, barSegments, inkOn, quickAdd, tileKind } from "./todayTiles";

const DAY = "2026-12-29";
const pages = makeHabit({ id: "read", tracking: "amount", target: 20, unit: "pages" });
const reading = makeHabit({ id: "reading", tracking: "amount", target: 1, unit: "chapters", has_list: true });
const item = (id: string, change: Partial<HabitItem> = {}): HabitItem => ({
  id,
  habit_id: "reading",
  user_id: "user",
  name: id,
  finished_on: null,
  image_path: null,
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "x",
  ...change,
});
const none = new Map<string, ItemUsage>();

describe("tileKind", () => {
  it("gives a plain habit a tick tile and a habit with subtasks a wide one", () => {
    expect(tileKind(makeHabit(), 0)).toBe("tick");
    expect(tileKind(makeHabit({ tracking: "workout" }), 0)).toBe("tick");
    expect(tileKind(makeHabit({ tracking: "workout" }), 4)).toBe("splits");
  });

  it("gives an amount habit an amount tile, subtasks or not", () => {
    expect(tileKind(pages, 0)).toBe("amount");
    expect(tileKind(pages, 3)).toBe("amount");
  });
});

describe("quickAdd", () => {
  it("adds one to a plain amount", () => {
    expect(quickAdd(pages, undefined, [], none)).toEqual({ kind: "amount", value: 1 });
    expect(quickAdd(pages, makeEntry("read", DAY, { amount: 4.5 }), [], none)).toEqual({ kind: "amount", value: 5.5 });
  });

  it("adds to the book the day already has", () => {
    const entry = makeEntry("reading", DAY, { amount: 1, items: [{ item_id: "morisaki", count: 1 }] });
    expect(quickAdd(reading, entry, [item("morisaki"), item("other")], none)).toEqual({ kind: "item", id: "morisaki", delta: 1 });
  });

  it("starts a day with the book logged last, and never a finished one", () => {
    const usage = new Map<string, ItemUsage>([
      ["old", { total: 9, entries: 9, last: "2026-12-10" }],
      ["morisaki", { total: 5, entries: 5, last: "2026-12-28" }],
      ["done", { total: 3, entries: 3, last: "2026-12-29" }],
    ]);
    const list = [item("old"), item("morisaki"), item("done", { finished_on: "2026-12-29" })];
    expect(quickAdd(reading, undefined, list, usage)).toEqual({ kind: "item", id: "morisaki", delta: 1 });
  });

  it("has nothing to add when the list is empty: the picker asks", () => {
    expect(quickAdd(reading, undefined, [], none)).toBeNull();
  });
});

describe("barSegments", () => {
  it("draws a segment for each step of a short whole target", () => {
    expect(barSegments(3)).toBe(3);
    expect(barSegments(6)).toBe(6);
  });

  it("draws a plain bar for one step, a long target or a part number", () => {
    expect(barSegments(1)).toBeNull();
    expect(barSegments(15)).toBeNull();
    expect(barSegments(2.5)).toBeNull();
  });
});

describe("inkOn", () => {
  it("keeps white text on the deep colours", () => {
    for (const hex of ["#F43F5E", "#F97316", "#3B82F6", "#6366F1", "#A855F7", "#14B8A6", "#000000"]) {
      expect(inkOn(hex)).toBe(INK_LIGHT);
    }
  });

  it("uses dark text on the light colours, where white is hard to read", () => {
    for (const hex of ["#F59E0B", "#EAB308", "#84CC16", "#22C55E", "#ffffff"]) {
      expect(inkOn(hex)).toBe(INK_DARK);
    }
  });
});
