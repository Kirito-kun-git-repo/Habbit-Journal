import { describe, expect, it } from "vitest";
import { photoKey } from "@/lib/offline/ops";
import { photoPath } from "./photoPath";

describe("photoPath", () => {
  it("files a photo under its user, habit and day, with the file's extension", () => {
    expect(photoPath("user-1", "habit-gym", "2026-12-18", "IMG_0042.HEIC", "abc")).toBe("user-1/habit-gym/2026-12-18-abc.heic");
  });

  it("falls back to jpg when the name has no usable extension", () => {
    expect(photoPath("u", "h", "2026-12-18", "photo", "abc")).toBe("u/h/2026-12-18-abc.jpg");
    expect(photoPath("u", "h", "2026-12-18", ".hidden", "abc")).toBe("u/h/2026-12-18-abc.jpg");
    expect(photoPath("u", "h", "2026-12-18", "a.!!", "abc")).toBe("u/h/2026-12-18-abc.jpg");
  });

  it("makes a new id each time when none is given", () => {
    expect(photoPath("u", "h", "2026-12-18", "a.jpg")).not.toBe(photoPath("u", "h", "2026-12-18", "a.jpg"));
  });

  it("gives a path the offline layer can read the habit and day from", () => {
    expect(photoKey(photoPath("u", "habit-gym", "2026-12-18", "a.png"))).toBe("habit-gym|2026-12-18");
  });
});
