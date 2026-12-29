import { describe, expect, it } from "vitest";
import { NO_ZOOM, ZOOM_MAX, clampZoom, panLimit, zoomAt } from "./useZoomPan";

describe("zoomAt", () => {
  it("keeps the point under the fingers still", () => {
    // The point 100 px right of the middle, at twice the size, is drawn 200 px right: the picture moves 100 px left.
    expect(zoomAt(NO_ZOOM, 2, 100, 0)).toEqual({ scale: 2, x: -100, y: 0 });
    // A zoom about the middle does not move the picture.
    expect(zoomAt(NO_ZOOM, 3, 0, 0)).toEqual({ scale: 3, x: 0, y: 0 });
  });

  it("stays between 1 and the limit", () => {
    expect(zoomAt(NO_ZOOM, 99, 0, 0).scale).toBe(ZOOM_MAX);
    expect(zoomAt({ scale: 2, x: 0, y: 0 }, 0.2, 0, 0).scale).toBe(1);
  });
});

describe("clampZoom", () => {
  it("returns to the middle at a scale of 1", () => {
    expect(clampZoom({ scale: 1, x: 40, y: -30 }, 300, 200)).toEqual(NO_ZOOM);
    expect(clampZoom({ scale: 0.5, x: 0, y: 0 }, 300, 200)).toEqual(NO_ZOOM);
  });

  it("keeps the picture from moving past its own edge", () => {
    expect(panLimit(300, 2)).toBe(150);
    expect(clampZoom({ scale: 2, x: 900, y: -900 }, 300, 200)).toEqual({ scale: 2, x: 150, y: -100 });
  });
});
