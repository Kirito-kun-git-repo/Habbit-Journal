import { describe, expect, it } from "vitest";
import { EMPTY_PROFILE, displayName, greeting, initial, normalizeProfile } from "./profile";

describe("normalizeProfile", () => {
  it("trims text, cuts it to its limit and drops empty values", () => {
    expect(normalizeProfile({ name: "  Alex   K ", quote: "", avatar_path: "u/profile/a.jpg" })).toEqual({
      name: "Alex K",
      quote: null,
      avatar_path: "u/profile/a.jpg",
    });
    expect(normalizeProfile({ name: "n".repeat(60) }).name).toHaveLength(40);
    expect(normalizeProfile({ quote: "q".repeat(300) }).quote).toHaveLength(140);
  });

  it("reads anything else as not set", () => {
    expect(normalizeProfile(undefined)).toEqual(EMPTY_PROFILE);
    expect(normalizeProfile({ name: 5, quote: [], avatar_path: "" })).toEqual(EMPTY_PROFILE);
  });
});

describe("displayName and initial", () => {
  it("uses the name, then the start of the email, then You", () => {
    expect(displayName({ ...EMPTY_PROFILE, name: "Alex" }, "a@example.com")).toBe("Alex");
    expect(displayName(EMPTY_PROFILE, "sam@example.com")).toBe("sam");
    expect(displayName(EMPTY_PROFILE, null)).toBe("You");
    expect(initial(EMPTY_PROFILE, "sam@example.com")).toBe("S");
  });
});

describe("greeting", () => {
  it("follows the hour", () => {
    expect(greeting(7)).toBe("Good morning");
    expect(greeting(13)).toBe("Good afternoon");
    expect(greeting(20)).toBe("Good evening");
    expect(greeting(2)).toBe("Good night");
  });
});
