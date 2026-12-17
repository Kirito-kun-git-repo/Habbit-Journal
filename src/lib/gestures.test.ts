import { describe, expect, it } from "vitest";
import { SWIPE, classifySwipe } from "./gestures";

describe("classifySwipe", () => {
  it("reads a quick sideways drag as a swipe, named for the way the finger went", () => {
    expect(classifySwipe({ dx: -120, dy: 8, dt: 180 })).toBe("left");
    expect(classifySwipe({ dx: 120, dy: -8, dt: 180 })).toBe("right");
  });

  it("needs at least 60 px sideways", () => {
    expect(classifySwipe({ dx: -60, dy: 0, dt: 200 })).toBe("left");
    expect(classifySwipe({ dx: 60, dy: 0, dt: 200 })).toBe("right");
    expect(classifySwipe({ dx: -59, dy: 0, dt: 200 })).toBeNull();
    expect(classifySwipe({ dx: 59, dy: 0, dt: 200 })).toBeNull();
  });

  it("needs the drag to be mostly sideways: |dx| at least 1.5 × |dy|", () => {
    expect(classifySwipe({ dx: 90, dy: 60, dt: 200 })).toBe("right");
    expect(classifySwipe({ dx: 90, dy: 61, dt: 200 })).toBeNull();
    expect(classifySwipe({ dx: -90, dy: -61, dt: 200 })).toBeNull();
  });

  it("leaves vertical scrolling alone", () => {
    expect(classifySwipe({ dx: 12, dy: -300, dt: 250 })).toBeNull();
    expect(classifySwipe({ dx: 70, dy: 400, dt: 250 })).toBeNull();
  });

  it("ignores a slow drag: over 600 ms is not a swipe", () => {
    expect(classifySwipe({ dx: -150, dy: 0, dt: 600 })).toBe("left");
    expect(classifySwipe({ dx: -150, dy: 0, dt: 601 })).toBeNull();
  });

  it("uses the thresholds from the spec", () => {
    expect(SWIPE).toEqual({ minDx: 60, ratio: 1.5, maxMs: 600 });
  });
});
