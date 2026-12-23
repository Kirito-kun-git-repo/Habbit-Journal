import { describe, expect, it } from "vitest";
import type { HabitItem } from "@/lib/data/types";
import {
  changeItem,
  changeUnnamed,
  dayCover,
  itemLines,
  itemNames,
  itemUsage,
  parseNames,
  searchItems,
  suggestItems,
  unnamedAmount,
  usesList,
} from "./items";
import { makeEntry, makeHabit } from "./testFixtures";

const reading = makeHabit({ id: "reading", name: "Book reading", tracking: "amount", target: 1, unit: "chapters", has_list: true });

function item(id: string, name: string, change: Partial<HabitItem> = {}): HabitItem {
  return { id, habit_id: "reading", user_id: "user", name, finished_on: null, image_path: null, created_at: `2026-12-01T00:00:0${id.length}.000Z`, updated_at: "x", ...change };
}

const atomic = item("a", "Atomic Habits", { created_at: "2026-12-01T00:00:01.000Z" });
const deep = item("b", "Deep Work", { created_at: "2026-12-01T00:00:02.000Z" });
const ddia = item("c", "Designing Data-Intensive Applications", { created_at: "2026-12-01T00:00:03.000Z" });
const done = item("d", "Sapiens", { created_at: "2026-12-01T00:00:00.000Z", finished_on: "2026-12-10" });
const list = [atomic, deep, ddia, done];

describe("usesList", () => {
  it("applies only while the habit tracks an amount", () => {
    expect(usesList(reading)).toBe(true);
    expect(usesList({ ...reading, tracking: "check" })).toBe(false);
    expect(usesList({ ...reading, has_list: false })).toBe(false);
  });
});

describe("the amount rule", () => {
  it("follows the spec's day: log, log again, pick another, clear both", () => {
    let day = changeItem({ amount: null, items: [] }, "a", 1);
    expect(day).toEqual({ amount: 1, items: [{ item_id: "a", count: 1 }] });
    day = changeItem(day, "a", 1);
    day = changeItem(day, "b", 1);
    expect(day).toEqual({ amount: 3, items: [{ item_id: "a", count: 2 }, { item_id: "b", count: 1 }] });
    day = changeItem(changeItem(day, "a", -2), "b", -1);
    expect(day).toEqual({ amount: null, items: [] });
  });

  it("keeps an amount logged before the list existed", () => {
    const day = changeItem({ amount: 2, items: [] }, "a", 1);
    expect(day.amount).toBe(3);
    expect(unnamedAmount(day)).toBe(2);
    expect(changeUnnamed(day, -2)).toEqual({ amount: 1, items: [{ item_id: "a", count: 1 }] });
  });

  it("trusts the items again once an old tab wrote a smaller amount", () => {
    const stale = { amount: 1, items: [{ item_id: "a", count: 3 }] };
    expect(unnamedAmount(stale)).toBe(0);
    expect(changeItem(stale, "a", 1).amount).toBe(4);
  });

  it("stays at 2 decimals and never goes below 0", () => {
    const day = changeItem({ amount: 0.1, items: [{ item_id: "a", count: 0.1 }] }, "a", 0.2);
    expect(day).toEqual({ amount: 0.3, items: [{ item_id: "a", count: 0.3 }] });
    expect(changeItem(day, "a", -1)).toEqual({ amount: null, items: [] });
    expect(changeItem({ amount: null, items: [] }, "a", -1)).toEqual({ amount: null, items: [] });
  });
});

describe("itemUsage", () => {
  it("adds up the counts and the days, and keeps the last date in any order", () => {
    const usage = itemUsage([
      makeEntry("reading", "2026-12-20", { items: [{ item_id: "a", count: 2 }] }),
      makeEntry("reading", "2026-12-18", { items: [{ item_id: "a", count: 1 }, { item_id: "b", count: 1 }] }),
    ]);
    expect(usage.get("a")).toEqual({ total: 3, entries: 2, last: "2026-12-20" });
    expect(usage.get("b")).toEqual({ total: 1, entries: 1, last: "2026-12-18" });
  });
});

describe("suggestItems", () => {
  const usage = itemUsage([makeEntry("reading", "2026-12-20", { items: [{ item_id: "c", count: 1 }, { item_id: "d", count: 1 }] })]);

  it("offers the last logged first, then the oldest never logged, and no finished one", () => {
    expect(suggestItems(list, [], usage).map((i) => i.id)).toEqual(["c", "a", "b"]);
  });

  it("leaves out what the day already holds, and stops at the limit", () => {
    expect(suggestItems(list, [{ item_id: "c", count: 1 }], usage).map((i) => i.id)).toEqual(["a", "b"]);
    expect(suggestItems(list, [], usage, 1).map((i) => i.id)).toEqual(["c"]);
  });
});

describe("searchItems", () => {
  const none = itemUsage([]);

  it("shows everything for an empty search, with finished ones apart", () => {
    const found = searchItems(list, none, "  ");
    expect(found.open.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(found.finished.map((i) => i.id)).toEqual(["d"]);
    expect(found.add).toBeNull();
  });

  it("offers to add a name only when no item has it, finished ones included", () => {
    expect(searchItems(list, none, "deep").add).toBe("deep");
    expect(searchItems(list, none, " deep WORK ").add).toBeNull();
    expect(searchItems(list, none, "sapiens").add).toBeNull();
    expect(searchItems(list, none, " Consistent hashing ").add).toBe("Consistent hashing");
  });
});

describe("parseNames", () => {
  it("takes one name per line, and counts what the list or the text already has", () => {
    expect(parseNames("Dune\r\n\n  deep work \nEmma\nDUNE\n", list)).toEqual({ names: ["Dune", "Emma"], skipped: 2 });
  });

  it("cuts a name to the length the database takes", () => {
    expect(parseNames("x".repeat(200), []).names[0]).toHaveLength(120);
  });
});

describe("itemLines", () => {
  it("writes one line per item, then the unnamed rest", () => {
    const entry = makeEntry("reading", "2026-12-20", { amount: 4, items: [{ item_id: "a", count: 2 }, { item_id: "gone", count: 1 }] });
    expect(itemLines(reading, entry, list)).toEqual(["Atomic Habits · 2 chapters", "Removed item · 1 chapters", "No name · 1 chapters"]);
  });

  it("joins the names alone for a grid cell", () => {
    const entry = makeEntry("reading", "2026-12-20", { amount: 3, items: [{ item_id: "a", count: 2 }, { item_id: "b", count: 1 }] });
    expect(itemNames(reading, entry, list)).toBe("Atomic Habits, Deep Work");
    expect(itemNames(reading, makeEntry("reading", "2026-12-20", { amount: 2 }), list)).toBeUndefined();
  });

  it("writes nothing for a plain amount, or while the list is off", () => {
    expect(itemLines(reading, makeEntry("reading", "2026-12-20", { amount: 2 }), list)).toEqual([]);
    const entry = makeEntry("reading", "2026-12-20", { amount: 1, items: [{ item_id: "a", count: 1 }] });
    expect(itemLines({ ...reading, has_list: false }, entry, list)).toEqual([]);
  });
});

describe("dayCover", () => {
  const covered = [atomic, { ...deep, image_path: "u/items/deep.jpg" }, { ...ddia, image_path: "u/items/ddia.jpg" }];
  const day = (...ids: string[]) =>
    makeEntry("reading", "2026-12-22", { amount: ids.length, items: ids.map((item_id) => ({ item_id, count: 1 })) });

  it("takes the first cover in the day's own order, past a book without one", () => {
    expect(dayCover(reading, day("c", "b"), covered)).toBe("u/items/ddia.jpg");
    expect(dayCover(reading, day("a", "b"), covered)).toBe("u/items/deep.jpg");
  });

  it("has none for a day without a cover, a removed book, an empty day or a list that is off", () => {
    expect(dayCover(reading, day("a"), covered)).toBeUndefined();
    expect(dayCover(reading, day("gone"), covered)).toBeUndefined();
    expect(dayCover(reading, undefined, covered)).toBeUndefined();
    expect(dayCover({ ...reading, has_list: false }, day("b"), covered)).toBeUndefined();
  });
});
