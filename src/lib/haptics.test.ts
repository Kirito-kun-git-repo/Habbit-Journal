import { afterEach, describe, expect, it, vi } from "vitest";
import { useSettings } from "@/lib/store/settings";
import { HAPTIC_PATTERNS, haptic } from "./haptics";

const fakeNav = () => ({ vibrate: vi.fn(() => true) });

describe("haptic", () => {
  afterEach(() => useSettings.setState({ vibration: true }));

  it("vibrates with each kind's pattern when on", () => {
    const nav = fakeNav();
    haptic("tick", { enabled: true, nav });
    haptic("set", { enabled: true, nav });
    haptic("timer", { enabled: true, nav });
    expect(nav.vibrate.mock.calls).toEqual([[12], [18], [[200, 100, 200, 100, 400]]]);
  });

  it("does nothing when off", () => {
    const nav = fakeNav();
    haptic("tick", { enabled: false, nav });
    expect(nav.vibrate).not.toHaveBeenCalled();
  });

  it("follows the Vibration setting when not told", () => {
    const nav = fakeNav();
    useSettings.setState({ vibration: false });
    haptic("tick", { nav });
    expect(nav.vibrate).not.toHaveBeenCalled();
    useSettings.setState({ vibration: true });
    haptic("tick", { nav });
    expect(nav.vibrate).toHaveBeenCalledExactlyOnceWith(12);
  });

  it("does not throw where vibrate is missing or refuses", () => {
    expect(() => haptic("tick", { enabled: true, nav: {} })).not.toThrow();
    // Node's own navigator has no vibrate, like iPhone browsers.
    expect(() => haptic("tick", { enabled: true })).not.toThrow();
    const refuses = {
      vibrate: () => {
        throw new Error("blocked");
      },
    };
    expect(() => haptic("timer", { enabled: true, nav: refuses })).not.toThrow();
  });

  it("uses the patterns from the spec", () => {
    expect(HAPTIC_PATTERNS).toEqual({ open: 8, tick: 12, set: 18, timer: [200, 100, 200, 100, 400] });
  });
});
