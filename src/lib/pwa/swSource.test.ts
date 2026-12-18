import { describe, expect, it } from "vitest";
import { CACHE_PREFIX, SW_BODY, swScript } from "./swSource";

describe("swScript", () => {
  it("puts the build's version line on top of the body", () => {
    const script = swScript("4f9c2e1");
    expect(script.startsWith('const VERSION = "4f9c2e1";\n')).toBe(true);
    expect(script.endsWith(SW_BODY)).toBe(true);
  });

  it("quotes a version that holds quotes or backslashes", () => {
    expect(swScript('a"b\\c').split("\n")[0]).toBe('const VERSION = "a\\"b\\\\c";');
  });

  it("names the three caches after the version", () => {
    expect(CACHE_PREFIX).toBe("hj-");
    for (const kind of ["static", "pages", "assets"]) {
      expect(SW_BODY).toContain(`"hj-${kind}-" + VERSION`);
    }
  });

  it("handles both messages the page sends", () => {
    expect(SW_BODY).toContain('message.type === "SKIP_WAITING"');
    expect(SW_BODY).toContain('message.type === "WARM"');
  });

  it("is JavaScript that parses, with no template left over", () => {
    expect(() => new Function(swScript("2026-12-17T10:00:00.000Z"))).not.toThrow();
    expect(SW_BODY).not.toContain("${");
  });
});
