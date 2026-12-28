import { describe, expect, it } from "vitest";
import { waveDelay, waveReach } from "./celebrate";

describe("waveReach", () => {
  it("passes the far corner from any start", () => {
    // From the top-left tile of a 390x844 phone, the far corner is bottom-right.
    const reach = waveReach(100, 300, 390, 844);
    expect(reach / 2).toBeGreaterThan(Math.hypot(290, 544));
    // From the middle the ring is smaller.
    expect(waveReach(195, 422, 390, 844)).toBeLessThan(reach);
  });
});

describe("waveDelay", () => {
  it("grows with distance and stops at 900 ms", () => {
    expect(waveDelay(0)).toBe(0);
    expect(waveDelay(200)).toBe(260);
    expect(waveDelay(5000)).toBe(900);
  });
});
