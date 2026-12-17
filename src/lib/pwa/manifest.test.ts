import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";

/** Signature, size and colour type from a PNG's IHDR chunk (colour type 2 = RGB, 6 = RGBA). */
function png(url: URL) {
  const bytes = readFileSync(url);
  return {
    signature: bytes.subarray(1, 4).toString("ascii"),
    size: `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`,
    colourType: bytes[25],
  };
}

describe("web app manifest", () => {
  it("is the manifest from the spec", () => {
    expect(manifest()).toEqual({
      id: "/",
      name: "Habit Journal",
      short_name: "Habits",
      description: "A habit tracker that remembers what actually happened.",
      start_url: "/?source=pwa",
      scope: "/",
      display: "standalone",
      background_color: "#faf8f4",
      theme_color: "#faf8f4",
      categories: ["health", "lifestyle", "productivity"],
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
        { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    });
  });

  it("points at committed PNGs of the stated sizes", () => {
    for (const icon of manifest().icons ?? []) {
      const file = png(new URL(`../../../public${icon.src}`, import.meta.url));
      expect(file.signature, icon.src).toBe("PNG");
      expect(file.size, icon.src).toBe(icon.sizes);
      // "any" icons keep their rounded corners see-through; maskable ones fill the square.
      expect(file.colourType, icon.src).toBe(icon.purpose === "maskable" ? 2 : 6);
    }
  });
});

describe("apple-icon.png", () => {
  it("is a 180 px full square with no transparency (iOS rounds it itself)", () => {
    expect(png(new URL("../../app/apple-icon.png", import.meta.url))).toEqual({
      signature: "PNG",
      size: "180x180",
      colourType: 2,
    });
  });
});
