import { describe, expect, it } from "vitest";
import { START_CROP, clampCrop, coverScale, cropSquare, zoomCrop } from "./avatarCrop";

// A wide photo of two people: 1200 x 800, under a 300 px window.
const W = 1200;
const H = 800;
const SIZE = 300;

describe("coverScale", () => {
  it("fits the short side to the window", () => {
    expect(coverScale(W, H, SIZE)).toBe(0.375);
    expect(coverScale(800, 1200, SIZE)).toBe(0.375);
  });
});

describe("cropSquare", () => {
  it("starts on the middle square of the picture", () => {
    expect(cropSquare(START_CROP, W, H, SIZE)).toEqual({ left: 200, top: 0, side: 800 });
  });

  it("moves the other way from the picture: a drag right shows what is on the left", () => {
    // 75 px on screen is 200 px of the picture.
    expect(cropSquare({ zoom: 1, x: 75, y: 0 }, W, H, SIZE)).toEqual({ left: 0, top: 0, side: 800 });
  });

  it("takes a smaller square at a higher zoom", () => {
    expect(cropSquare({ zoom: 2, x: 0, y: 0 }, W, H, SIZE)).toEqual({ left: 400, top: 200, side: 400 });
  });
});

describe("clampCrop and zoomCrop", () => {
  it("stops the picture at its own edge", () => {
    expect(clampCrop({ zoom: 1, x: 999, y: 999 }, W, H, SIZE)).toEqual({ zoom: 1, x: 75, y: 0 });
    expect(clampCrop({ zoom: 2, x: -999, y: -999 }, W, H, SIZE)).toEqual({ zoom: 2, x: -300, y: -150 });
  });

  it("keeps the zoom between 1 and 4", () => {
    expect(clampCrop({ zoom: 9, x: 0, y: 0 }, W, H, SIZE).zoom).toBe(4);
    expect(clampCrop({ zoom: 0.3, x: 0, y: 0 }, W, H, SIZE).zoom).toBe(1);
  });

  it("holds the middle of the window while the zoom changes", () => {
    const before = cropSquare({ zoom: 2, x: -100, y: 40 }, W, H, SIZE);
    const after = cropSquare(zoomCrop({ zoom: 2, x: -100, y: 40 }, 4, W, H, SIZE), W, H, SIZE);
    expect(after.left + after.side / 2).toBeCloseTo(before.left + before.side / 2);
    expect(after.top + after.side / 2).toBeCloseTo(before.top + before.side / 2);
  });
});
