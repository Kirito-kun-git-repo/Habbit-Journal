import { describe, expect, it } from "vitest";
import {
  detectPlatform,
  isInstalledLaunch,
  nextVisitCount,
  parseInstallRecord,
  shouldOfferInstall,
  shouldShowBanner,
} from "./install";

const UA = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1",
  // iPadOS 13 and later asks for the desktop site and says it is a Mac.
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  android:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  desktop: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("detectPlatform", () => {
  it("knows iPhones and iPads by name", () => {
    expect(detectPlatform(UA.iphone, 5)).toBe("ios");
    expect(detectPlatform(UA.ipad, 5)).toBe("ios");
  });

  it("knows an iPad that says it is a Mac by its touch screen", () => {
    expect(detectPlatform(UA.mac, 5)).toBe("ios");
    // A real Mac reports no touch points.
    expect(detectPlatform(UA.mac, 0)).toBe("other");
  });

  it("leaves Android and desktops to the browser's install prompt", () => {
    expect(detectPlatform(UA.android, 5)).toBe("other");
    expect(detectPlatform(UA.desktop, 0)).toBe("other");
  });
});

describe("isInstalledLaunch", () => {
  const browserTab = { displayStandalone: false, iosStandalone: false, search: "" };

  it("is false in a browser tab", () => {
    expect(isInstalledLaunch(browserTab)).toBe(false);
    expect(isInstalledLaunch({ ...browserTab, search: "?source=web" })).toBe(false);
  });

  it("is true in standalone display, in iOS's home-screen mode, or from the manifest's start URL", () => {
    expect(isInstalledLaunch({ ...browserTab, displayStandalone: true })).toBe(true);
    expect(isInstalledLaunch({ ...browserTab, iosStandalone: true })).toBe(true);
    expect(isInstalledLaunch({ ...browserTab, search: "?source=pwa" })).toBe(true);
    expect(isInstalledLaunch({ ...browserTab, search: "?x=1&source=pwa" })).toBe(true);
  });
});

describe("shouldOfferInstall", () => {
  it("offers while Chrome holds a prompt, or on iOS, until installed", () => {
    expect(shouldOfferInstall({ installed: false, canPrompt: true, platform: "other" })).toBe(true);
    expect(shouldOfferInstall({ installed: false, canPrompt: false, platform: "ios" })).toBe(true);
    expect(shouldOfferInstall({ installed: false, canPrompt: false, platform: "other" })).toBe(false);
    expect(shouldOfferInstall({ installed: true, canPrompt: true, platform: "other" })).toBe(false);
    expect(shouldOfferInstall({ installed: true, canPrompt: false, platform: "ios" })).toBe(false);
  });
});

describe("shouldShowBanner", () => {
  const android = { visits: 3, dismissed: false, installed: false, canPrompt: true, platform: "other" as const };

  it("shows from the third visit day while an install is on offer", () => {
    expect(shouldShowBanner(android)).toBe(true);
    expect(shouldShowBanner({ ...android, visits: 7 })).toBe(true);
    expect(shouldShowBanner({ ...android, canPrompt: false, platform: "ios" })).toBe(true);
  });

  it("waits for the third day", () => {
    expect(shouldShowBanner({ ...android, visits: 2 })).toBe(false);
    expect(shouldShowBanner({ ...android, visits: 0 })).toBe(false);
  });

  it("never shows once dismissed, installed, or with nothing to offer", () => {
    expect(shouldShowBanner({ ...android, dismissed: true })).toBe(false);
    expect(shouldShowBanner({ ...android, installed: true })).toBe(false);
    expect(shouldShowBanner({ ...android, canPrompt: false })).toBe(false);
  });
});

describe("nextVisitCount", () => {
  it("starts at one on the first visit", () => {
    expect(nextVisitCount(null, "2026-12-15")).toEqual({ count: 1, lastDay: "2026-12-15" });
  });

  it("counts a day once, however many times the app loads that day", () => {
    let record = nextVisitCount(null, "2026-12-15");
    record = nextVisitCount(record, "2026-12-15");
    record = nextVisitCount(record, "2026-12-15");
    expect(record).toEqual({ count: 1, lastDay: "2026-12-15" });
  });

  it("adds one on a later day, with or without days in between", () => {
    expect(nextVisitCount({ count: 2, lastDay: "2026-12-16" }, "2026-12-17")).toEqual({ count: 3, lastDay: "2026-12-17" });
    expect(nextVisitCount({ count: 1, lastDay: "2026-11-30" }, "2026-12-17")).toEqual({ count: 2, lastDay: "2026-12-17" });
  });

  it("adds nothing when the clock reads an earlier day", () => {
    expect(nextVisitCount({ count: 2, lastDay: "2026-12-18" }, "2026-12-17")).toEqual({ count: 2, lastDay: "2026-12-18" });
  });
});

describe("parseInstallRecord", () => {
  const empty = { visits: null, dismissed: false };

  it("reads a stored record", () => {
    expect(parseInstallRecord('{"visits":{"count":2,"lastDay":"2026-12-16"},"dismissed":true}')).toEqual({
      visits: { count: 2, lastDay: "2026-12-16" },
      dismissed: true,
    });
  });

  it("treats missing or unreadable storage as never seen", () => {
    expect(parseInstallRecord(null)).toEqual(empty);
    expect(parseInstallRecord("")).toEqual(empty);
    expect(parseInstallRecord("{oops")).toEqual(empty);
    expect(parseInstallRecord("null")).toEqual(empty);
    expect(parseInstallRecord("42")).toEqual(empty);
    expect(parseInstallRecord('"text"')).toEqual(empty);
  });

  it("drops a visit count of the wrong shape and keeps the rest", () => {
    expect(parseInstallRecord('{"visits":{"count":"2","lastDay":"2026-12-16"},"dismissed":"yes"}')).toEqual(empty);
    expect(parseInstallRecord('{"visits":{"count":0,"lastDay":"2026-12-16"}}')).toEqual(empty);
    expect(parseInstallRecord('{"visits":{"count":1.5,"lastDay":"2026-12-16"}}')).toEqual(empty);
    expect(parseInstallRecord('{"visits":{"count":2,"lastDay":"Dec 16"}}')).toEqual(empty);
    expect(parseInstallRecord('{"visits":null,"dismissed":true}')).toEqual({ visits: null, dismissed: true });
  });
});
