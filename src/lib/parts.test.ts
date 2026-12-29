import { describe, expect, it } from "vitest";
import { normalizeEntry, normalizeParts, entryPhotoPaths } from "./data/normalize";
import { isEmptyDraft, emptyDraft } from "./quick";
import { newPart, partTitle, partWord, partsAmount, usesParts } from "./parts";
import { makeEntry, meditate, read } from "./testFixtures";

describe("usesParts", () => {
  it("is for an amount habit with the setting on", () => {
    expect(usesParts({ ...read, has_parts: true })).toBe(true);
    expect(usesParts(read)).toBe(false);
    expect(usesParts({ ...meditate, has_parts: true })).toBe(false);
  });
});

describe("partWord", () => {
  it("makes the unit singular", () => {
    expect(partWord("questions")).toBe("question");
    expect(partWord("Topics")).toBe("topic");
    expect(partWord("stories")).toBe("story");
    expect(partWord("sketches")).toBe("sketch");
  });

  it("falls back to item, and leaves what it cannot change", () => {
    expect(partWord(null)).toBe("item");
    expect(partWord("  ")).toBe("item");
    expect(partWord("km")).toBe("km");
    expect(partWord("pages read")).toBe("pages read");
  });
});

describe("partsAmount and partTitle", () => {
  it("counts one for each card", () => {
    expect(partsAmount([])).toBeNull();
    expect(partsAmount([newPart("a"), newPart("b")])).toBe(2);
  });

  it("names a card with no title by its place", () => {
    expect(partTitle(newPart("a"), 1, "questions")).toBe("Question 2");
    expect(partTitle({ ...newPart("a"), title: " LRU Cache " }, 0, "questions")).toBe("LRU Cache");
  });
});

describe("normalizeParts", () => {
  it("keeps good cards, drops bad shapes and repeated ids, and cuts long text", () => {
    const parts = normalizeParts([
      { id: "a", title: "Two Sum", photo_path: "u/h/x.jpg", note: "Two pointers" },
      { id: "a", title: "again" },
      { title: "no id" },
      "junk",
      { id: "b", title: "t".repeat(300), photo_path: "", note: 5 },
    ]);
    expect(parts).toEqual([
      { id: "a", title: "Two Sum", photo_path: "u/h/x.jpg", note: "Two pointers" },
      { id: "b", title: "t".repeat(120), photo_path: null, note: "" },
    ]);
    expect(normalizeParts(undefined)).toEqual([]);
  });

  it("gives an entry from before cards an empty list", () => {
    const old: Record<string, unknown> = { ...makeEntry("read", "2026-12-29") };
    delete old.parts;
    expect(normalizeEntry(old as never).parts).toEqual([]);
  });
});

describe("cards in the rest of an entry", () => {
  it("lists a card's photo with the entry's photos", () => {
    const entry = makeEntry("read", "2026-12-29", {
      photo_paths: ["day.jpg"],
      parts: [{ ...newPart("a"), photo_path: "q1.jpg" }, newPart("b")],
    });
    expect(entryPhotoPaths(entry)).toEqual(["day.jpg", "q1.jpg"]);
  });

  it("keeps a day that has only a card", () => {
    const draft = { ...emptyDraft("read", "2026-12-29"), parts: [newPart("a")] };
    expect(isEmptyDraft(draft, [])).toBe(false);
    expect(isEmptyDraft(emptyDraft("read", "2026-12-29"), [])).toBe(true);
  });
});

describe("a day ticked before the habit counted numbers", () => {
  it("counts as 1 on the number habit", async () => {
    const { dayProgressFor, didAnything, loggedAmount } = await import("./schedule");
    const ticked = makeEntry("read", "2026-12-28", { completed: true, amount: null });
    const open = { ...read, target: null };
    expect(loggedAmount(ticked)).toBe(1);
    expect(didAnything(open, ticked, [])).toBe(true);
    expect(dayProgressFor(open, ticked, []).complete).toBe(true);
    expect(loggedAmount(makeEntry("read", "2026-12-28", { completed: false, amount: null }))).toBe(0);
    expect(loggedAmount(makeEntry("read", "2026-12-28", { completed: true, amount: 3 }))).toBe(3);
  });
});
