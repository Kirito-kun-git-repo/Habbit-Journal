# Mobile Website Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Habit Journal website feel native on a phone: a bottom tab bar and More sheet, a one-row header, week-page Grid, full-height entry sheet, Lifts phone layout, swipe between days, haptic ticks and a gym rest timer — while the desktop layout stays exactly as it is.

**Architecture:** A `useIsPhone()` hook (< 768 px) switches a few components into phone variants; CSS-only differences use Tailwind `md:`. Pure logic (swipe classification, week paging, rest-timer maths, haptics) lives in `src/lib` with Vitest tests; the rest timer and two new settings live in persisted zustand stores. No database change.

**Tech Stack:** Next 15, React 19, TypeScript (strict), Tailwind v4, zustand 5, Vitest 3.2.4.

**Spec:** `docs/superpowers/specs/2026-12-17-mobile-website-design.md`

## Global Constraints

- Stack: Next 15 (app router, client components), React 19, TypeScript strict, Tailwind v4
  (tokens: `text-ink`, `text-ink-soft`, `text-muted`, `bg-surface`, `bg-sunken`, `bg-page`,
  `border-line`, `border-line-strong`, `bg-accent`, `text-accent-strong`, `bg-accent-tint`,
  `text-danger`), zustand 5 (`persist`), supabase-js 2. Path alias `@/` = `src/`.
- Phone layout = viewport width < 768 px. JS decides with `useIsPhone()`; CSS uses Tailwind `md:`.
  At ≥ 768 px the app must look and behave exactly as on `main` (desktop regression).
- Dates are ISO `YYYY-MM-DD` strings; never `new Date("YYYY-MM-DD")`; use `src/lib/dates.ts` helpers.
  Weeks are Monday–Sunday (`weekStart()`).
- No new runtime or dev dependencies. No database change.
- Touch targets on phones ≥ 44 × 44 px. Phone inputs/selects/textareas ≥ 16 px font.
- Match the surrounding code: comment density and tone, naming, Tailwind arbitrary sizes
  (`text-[14px]`), `"use client"` on components.
- Commits: one per task, imperative message in the style of `git log`, last line
  `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` (the implementer model).
- Checks: `npm test`, `npx tsc --noEmit`, `npm run lint`; `npm run build` in the last task.
- Browser checks in DEMO MODE ONLY:
  `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100`.
  Drive system Chrome with playwright-core 1.57.0 installed in `/tmp/claude-1000/hj-walk`
  (`chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true })`), phone contexts
  `{ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }`
  and `{ width: 412, height: 915 }`. Swipes via CDP `Input.dispatchTouchEvent`. Never add Playwright
  to package.json. Never touch the real Supabase project.


## Cross-task interfaces

Shared names and signatures are listed once in "Appendix: contracts" at the end; each task's **Interfaces** block quotes what it uses.

---

## Part a: Phone foundations, shell, swipe, week pages

These four tasks add the phone layout. Task 1 adds the phone breakpoint hook, safe areas, 16 px fields, the theme colour and the two phone switches in settings. Task 2 replaces the tall header with a bottom tab bar, a More sheet and a one-row header. Task 3 adds swipes between days on Today and a short buzz on quick ticks. Task 4 turns the phone Grid into Monday–Sunday week pages with a small quick sheet. On screens 768 px and wider, nothing changes. Each task ends with a demo-mode phone check. The browser helpers that Task 1 writes (`/tmp/claude-1000/hj-walk/phone.mjs`) are used again in Tasks 2–4.

Real values used below: today is **Thu 17 Dec 2026**, so its week is **Mon 14 – Sun 20 Dec**. The demo seed creates Gym (weekly, workout, splits Chest/Back/Legs/Shoulders), Read (daily, 20 pages), DSA (weekly, 15 questions), Swim (Mon/Wed/Fri), Drink water (daily, three bottles), Meditation (daily tick) and Sleep before 11 PM (daily tick).

---

### Task 1: Phone foundations

**Files:**
- Create: `src/lib/hooks/useIsPhone.ts`
- Create: `src/lib/themeColors.ts`
- Create: `src/lib/store/settings.test.ts`
- Modify: `src/lib/store/settings.ts:20-64` (re-export, two fields, two setters)
- Modify: `src/app/layout.tsx` (whole file: viewport, no-flash script)
- Modify: `src/components/SettingsSync.tsx` (whole file)
- Modify: `src/app/globals.css:120-129` (body) and append a phone section after line 247
- Scratch, not committed: `/tmp/claude-1000/hj-walk/phone.mjs`, `/tmp/claude-1000/hj-walk/m1.mjs`

**Interfaces:**
- Consumes: nothing new.
- Produces:
  - `src/lib/hooks/useIsPhone.ts`: `export const PHONE_QUERY = "(max-width: 767px)"`, `export function useIsPhone(): boolean`
  - `src/lib/themeColors.ts`: `export const THEME_COLORS: Record<ThemeKey, string>`, re-exported from `@/lib/store/settings` (client code imports it from there; the server layout imports `@/lib/themeColors`)
  - `useSettings` state: `vibration: boolean` (default `true`), `restTimer: boolean` (default `true`), `setVibration: (on: boolean) => void`, `setRestTimer: (on: boolean) => void`
  - CSS: `body { touch-action: manipulation }`; on `(max-width: 767px)` every `input, select, textarea` is 16 px; Tailwind utilities `pt-safe`, `pb-safe`, `pl-safe`, `pr-safe`
  - `/tmp/claude-1000/hj-walk/phone.mjs`: `IPHONE`, `PIXEL`, `openPhone(device, { seed })`, `swipe(page, from, to, ms)`, `longPress(page, at, ms)`, `overflowX(page)`, `recordBuzz(page)`, `buzzes(page)`

Why `THEME_COLORS` gets its own module: `src/app/layout.tsx` is a server component, and `src/lib/store/settings.ts` starts with `"use client"`. A server component that imports a value from a client module gets a client reference, not the object, so `THEME_COLORS.warm` would fail there. The plain module has no directive, so both sides can read it.

- [ ] **Step 1: Write the failing test**

Create `src/lib/store/settings.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { THEMES, THEME_COLORS, useSettings } from "./settings";

const css = readFileSync(fileURLToPath(new URL("../../app/globals.css", import.meta.url)), "utf8");

describe("THEME_COLORS", () => {
  it("matches each theme's page colour in globals.css", () => {
    for (const theme of THEMES) {
      const block = css.match(new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`));
      const page = block?.[1].match(/--t-page:\s*(#[0-9a-f]{6})/i)?.[1];
      expect(THEME_COLORS[theme], theme).toBe(page);
    }
  });
});

describe("phone settings", () => {
  afterEach(() => {
    useSettings.setState({ vibration: true, restTimer: true });
    vi.restoreAllMocks();
  });

  it("vibration and the rest timer start on", () => {
    expect(useSettings.getState().vibration).toBe(true);
    expect(useSettings.getState().restTimer).toBe(true);
  });

  it("setVibration and setRestTimer switch them", () => {
    // Node has no localStorage, so persist warns on every write. Quiet it here.
    vi.spyOn(console, "warn").mockImplementation(() => {});
    useSettings.getState().setVibration(false);
    useSettings.getState().setRestTimer(false);
    expect(useSettings.getState().vibration).toBe(false);
    expect(useSettings.getState().restTimer).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to see it fail**

Run: `npx vitest run src/lib/store/settings.test.ts`
Expected: FAIL. `THEME_COLORS` is not exported yet, so the first test throws `TypeError: Cannot read properties of undefined (reading 'light')`. The second test fails with `expected undefined to be true`. The third fails with `setVibration is not a function`.

- [ ] **Step 3: Create the theme colour module**

Create `src/lib/themeColors.ts`:

```ts
import type { ThemeKey } from "@/lib/store/settings";

/**
 * Each theme's page colour (--t-page in globals.css), for the browser's
 * theme-color bar. Its own module, without "use client", so the root layout
 * (a server component) can read it for the no-flash script.
 */
export const THEME_COLORS: Record<ThemeKey, string> = {
  warm: "#faf8f4",
  light: "#f7f8fa",
  dark: "#17181c",
  midnight: "#0d1117",
};
```

- [ ] **Step 4: Add the re-export and the phone switches to the settings store**

In `src/lib/store/settings.ts`:

Replace:
```ts
  courier: "Courier Prime",
};
```
With:
```ts
  courier: "Courier Prime",
};

// Lives in its own module so the root layout, a server component, can read it.
export { THEME_COLORS } from "@/lib/themeColors";
```

Replace:
```ts
  /** The tab the app opens on next time. */
  view: ViewKey;
  setTheme: (theme: ThemeKey) => void;
```
With:
```ts
  /** The tab the app opens on next time. */
  view: ViewKey;
  /** Short buzzes on ticks, sets and the end of a rest, where the phone can vibrate. */
  vibration: boolean;
  /** Start the rest timer when a set is ticked off. */
  restTimer: boolean;
  setTheme: (theme: ThemeKey) => void;
```

Replace:
```ts
  setView: (view: ViewKey) => void;
};
```
With:
```ts
  setView: (view: ViewKey) => void;
  setVibration: (on: boolean) => void;
  setRestTimer: (on: boolean) => void;
};
```

Replace:
```ts
/**
 * Theme, typeface, and grid density. Persisted so the app comes back looking
 * the way you left it; `data-theme` / `data-font` on <html> do the actual work
 * so a change is one attribute write rather than a re-render of the grid.
 */
```
With:
```ts
/**
 * Theme, typeface, grid density and the phone switches. Persisted so the app
 * comes back looking the way you left it; `data-theme` / `data-font` on <html>
 * do the actual work so a change is one attribute write rather than a
 * re-render of the grid.
 */
```

Replace:
```ts
      view: "today",
      setTheme: (theme) => set({ theme }),
```
With:
```ts
      view: "today",
      vibration: true,
      restTimer: true,
      setTheme: (theme) => set({ theme }),
```

Replace:
```ts
      setView: (view) => set({ view }),
    }),
```
With:
```ts
      setView: (view) => set({ view }),
      setVibration: (vibration) => set({ vibration }),
      setRestTimer: (restTimer) => set({ restTimer }),
    }),
```

A saved store from before this change has no `vibration` or `restTimer` key. Persist merges the saved state over these defaults, so both come back `true`.

- [ ] **Step 5: Run the test to see it pass**

Run: `npx vitest run src/lib/store/settings.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 6: Add the phone hook**

Create `src/lib/hooks/useIsPhone.ts`:

```ts
"use client";

import { useSyncExternalStore } from "react";

/** Below Tailwind's `md` (768 px), so JS and the `md:` classes agree on what a phone is. */
export const PHONE_QUERY = "(max-width: 767px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Whether the phone layout applies. False on the server and while hydrating,
 * so the first client render matches the server's HTML. Any later mount gets
 * the live answer at once, so a phone never flashes the desktop layout, and
 * the value follows the media query as the window changes.
 */
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}
```

`useSyncExternalStore` gives the spec's behaviour (false for the server render and hydration) without a set-state-in-effect. `HabitTracker` mounts after the session check, which is not a hydration, so phones get `true` on its very first render.

- [ ] **Step 7: Viewport and theme colour in the layout**

Replace the whole of `src/app/layout.tsx` with:

```tsx
import type { Metadata, Viewport } from "next";
import { Courier_Prime, Inter, Lexend, Montserrat, Poppins } from "next/font/google";
import { THEME_COLORS } from "@/lib/themeColors";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const montserrat = Montserrat({ subsets: ["latin"], variable: "--font-montserrat", display: "swap" });
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});
const lexend = Lexend({ subsets: ["latin"], variable: "--font-lexend", display: "swap" });
const courier = Courier_Prime({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-courier",
  display: "swap",
});

const fontVars = [inter, montserrat, poppins, lexend, courier].map((f) => f.variable).join(" ");

export const metadata: Metadata = {
  // `template` keeps "Habit Journal" in the tab even on nested routes.
  title: { default: "Habit Journal", template: "%s · Habit Journal" },
  description: "A habit tracker that remembers what actually happened.",
  applicationName: "Habit Journal",
  appleWebApp: { title: "Habit Journal" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Draw under the notch and the gesture bar. The header, the tab bar and
  // full-height sheets pad themselves back out with env(safe-area-inset-*).
  viewportFit: "cover",
  // The browser's bar in the page colour; the script below swaps in the saved theme's.
  themeColor: THEME_COLORS.warm,
};

// Applies the saved theme before first paint so the page never flashes the
// default one on the way to the chosen one. The browser's bar follows it. If
// Next's theme-color tag is not in the head yet, the script adds one; the
// first tag in the document is the one browsers use, and SettingsSync keeps
// every tag in step afterwards.
const NO_FLASH = `
try {
  var s = JSON.parse(localStorage.getItem("habit-journal/settings") || "{}").state || {};
  document.documentElement.dataset.theme = s.theme || "warm";
  document.documentElement.dataset.font = s.font || "inter";
} catch (e) {
  document.documentElement.dataset.theme = "warm";
  document.documentElement.dataset.font = "inter";
}
try {
  var colors = ${JSON.stringify(THEME_COLORS)};
  var meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  meta.content = colors[document.documentElement.dataset.theme] || colors.warm;
} catch (e) {}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVars} data-theme="warm" data-font="inter">
      <head>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
```

- [ ] **Step 8: Keep the bar colour in step with the theme**

Replace the whole of `src/components/SettingsSync.tsx` with:

```tsx
"use client";

import { useEffect } from "react";
import { THEME_COLORS, useSettings } from "@/lib/store/settings";

/**
 * Mirrors the persisted theme and typeface onto <html>, and the theme's page
 * colour onto the browser's bar. The inline script in the layout sets these
 * before first paint; this keeps them in step afterwards.
 */
export function SettingsSync() {
  const theme = useSettings((s) => s.theme);
  const font = useSettings((s) => s.font);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // Every tag: the layout script may have added one ahead of Next's.
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      meta.content = THEME_COLORS[theme];
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.font = font;
  }, [font]);

  return null;
}
```

- [ ] **Step 9: Phone CSS — touch-action, safe areas, 16 px fields**

In `src/app/globals.css`:

Replace:
```css
  text-rendering: optimizeLegibility;
  transition: background-color 200ms ease, color 200ms ease;
}
```
With:
```css
  text-rendering: optimizeLegibility;
  transition: background-color 200ms ease, color 200ms ease;
  /* No double-tap zoom, so a quick second tap on a tick is a tap, not a zoom. */
  touch-action: manipulation;
}
```

Then append to the end of the file, after the `.is-resizing` rule:

```css

/* --- phones -------------------------------------------------------------------
 * The page runs under the notch and the gesture bar (viewport-fit=cover).
 * These pad one edge back out; each is 0 on a screen without that inset. */

@utility pt-safe {
  padding-top: env(safe-area-inset-top);
}
@utility pb-safe {
  padding-bottom: env(safe-area-inset-bottom);
}
@utility pl-safe {
  padding-left: env(safe-area-inset-left);
}
@utility pr-safe {
  padding-right: env(safe-area-inset-right);
}

/* iOS zooms into any field under 16px when it takes focus. Unlayered, so it
 * wins over the text-[14px] utilities (Tailwind's utilities layer) on the
 * fields themselves. */
@media (max-width: 767px) {
  input,
  select,
  textarea {
    font-size: 16px;
  }
}
```

- [ ] **Step 10: Run the checks**

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: the output ends with `✔ No ESLint warnings or errors`.

Run: `npm test`
Expected: `Test Files  13 passed (13)`.

- [ ] **Step 11: Write the phone helpers (scratch, outside the repo)**

Create `/tmp/claude-1000/hj-walk/phone.mjs`. Tasks 2–4 use it too.

```js
// Phone checks for the mobile website. Demo mode only: the dev server runs
// with empty Supabase env vars on port 3100.
import { chromium } from "playwright-core";

export const IPHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 };
export const PIXEL = { viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2.625 };

/** A fresh browser signed up as walk@example.com, with the demo data loaded unless `seed` is false. */
export async function openPhone(device = IPHONE, { seed = true } = {}) {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true });
  const page = await (await browser.newContext(device)).newPage();
  await page.goto("http://localhost:3100");
  await page.getByRole("button", { name: "Create one" }).click({ timeout: 60000 });
  await page.getByLabel("Email").fill("walk@example.com");
  await page.getByLabel("Password").fill("walkpass1");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("button", { name: "Load demo data" }).waitFor({ timeout: 30000 });
  if (seed) {
    await page.getByRole("button", { name: "Load demo data" }).click();
    await page.getByText("Demo data loaded.").waitFor({ timeout: 60000 });
  }
  return { browser, page };
}

/** A one-finger drag from `from` to `to` over about `ms`, sent as real touch events (CDP). */
export async function swipe(page, from, to, ms = 200) {
  const cdp = await page.context().newCDPSession(page);
  const at = (x, y) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(from.x, from.y) });
  const steps = 8;
  for (let i = 1; i <= steps; i += 1) {
    await page.waitForTimeout(ms / steps);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: at(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps),
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(200);
}

/** A finger resting on `at` for `ms`, then lifting. */
export async function longPress(page, at, ms = 700) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: Math.round(at.x), y: Math.round(at.y), id: 1 }],
  });
  await page.waitForTimeout(ms);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(200);
}

/** How far the page reaches past the right edge, in px. 0 means no sideways scroll. */
export const overflowX = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Records navigator.vibrate calls in window.__buzz instead of buzzing. */
export const recordBuzz = (page) =>
  page.evaluate(() => {
    window.__buzz = [];
    navigator.vibrate = (pattern) => (window.__buzz.push(pattern), true);
  });

export const buzzes = (page) => page.evaluate(() => JSON.stringify(window.__buzz));
```

- [ ] **Step 12: Write the Task 1 check**

Create `/tmp/claude-1000/hj-walk/m1.mjs`:

```js
import { open } from "./lib.mjs";
import { IPHONE, openPhone } from "./phone.mjs";

const meta = (page) =>
  page.evaluate(() => ({
    viewport: document.querySelector('meta[name="viewport"]')?.content,
    themeColor: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content),
    touchAction: getComputedStyle(document.body).touchAction,
  }));

let { browser, page } = await openPhone(IPHONE);
console.log("phone", JSON.stringify(await meta(page)));
await page.getByRole("button", { name: "Habits", exact: true }).click();
console.log("phone field font", await page.getByLabel("New habit name").evaluate((el) => getComputedStyle(el).fontSize));
await page.keyboard.press("Escape");
await page.getByRole("button", { name: "Look" }).click();
await page.getByRole("button", { name: "Dark", exact: true }).click();
console.log("after Dark", JSON.stringify((await meta(page)).themeColor));
await page.reload();
await page.getByRole("heading", { name: "Due today" }).waitFor();
console.log("after reload", JSON.stringify((await meta(page)).themeColor));
await browser.close();

({ browser, page } = await open(1280, 800));
await page.getByRole("button", { name: "Habits", exact: true }).click();
console.log("desktop field font", await page.getByLabel("New habit name").evaluate((el) => getComputedStyle(el).fontSize));
await browser.close();
```

- [ ] **Step 13: Start the demo-mode dev server**

The empty variables force the browser-local demo store. `.env` holds the real Supabase project, so never start the server without them.

Run in the background (it keeps running):
```bash
cd /home/kirito/habit-journal && NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100 > /tmp/claude-1000/hj-walk/dev.log 2>&1
```

Then wait for it:
```bash
curl -s -o /dev/null --retry 60 --retry-connrefused --retry-delay 1 --max-time 180 -w "%{http_code}\n" http://localhost:3100
```
Expected: `200`

- [ ] **Step 14: Check the served head, then run the phone check**

Run: `curl -s http://localhost:3100 | grep -o '<meta name="\(viewport\|theme-color\)"[^>]*>'`
Expected:
```
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
<meta name="theme-color" content="#faf8f4"/>
```

Run: `cd /tmp/claude-1000/hj-walk && node m1.mjs`
Expected:
```
phone {"viewport":"width=device-width, initial-scale=1, viewport-fit=cover","themeColor":["#faf8f4"],"touchAction":"manipulation"}
phone field font 16px
after Dark ["#17181c"]
after reload ["#17181c"]
desktop field font 15px
```

`desktop field font 15px` is the field's own `text-[15px]`: the 16 px rule must not reach desktop. If `themeColor` lists two tags, both must hold the same colour.

- [ ] **Step 15: Stop the dev server**

Run: `pkill -f "next dev -p 3100"`
Expected: no output.

- [ ] **Step 16: Commit**

Run: `git status --short`
Expected: exactly these seven paths (`??` for new files, ` M` for changed ones): `src/app/globals.css`, `src/app/layout.tsx`, `src/components/SettingsSync.tsx`, `src/lib/hooks/useIsPhone.ts`, `src/lib/store/settings.test.ts`, `src/lib/store/settings.ts`, `src/lib/themeColors.ts`.

```bash
git add src/lib/hooks/useIsPhone.ts src/lib/themeColors.ts src/lib/store/settings.ts src/lib/store/settings.test.ts src/app/layout.tsx src/components/SettingsSync.tsx src/app/globals.css
git commit -F - <<'EOF'
Lay the phone groundwork: safe areas, 16 px fields, theme colour

useIsPhone decides the phone layout (below 768 px). The viewport now
covers the notch, the pt/pb/pl/pr-safe utilities pad edges back out,
phone fields are 16 px so iOS does not zoom, and the browser bar takes
the theme's page colour from first paint. Settings gain the Vibration
and Rest timer switches, both on by default.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 2: Bottom tab bar, More sheet and the one-row header

**Files:**
- Create: `src/lib/dates.test.ts`
- Create: `src/components/ui/SwitchRow.tsx`
- Create: `src/components/ui/BottomTabBar.tsx`
- Create: `src/components/ui/MoreSheet.tsx`
- Modify: `src/lib/dates.ts` (append `monthAbbr`, `formatDayShort` after line 149)
- Modify: `src/components/ui/icons.tsx` (append six icons after line 119)
- Modify: `src/components/ui/ViewSwitcher.tsx:6-13, 46` (export `VIEW_LABELS`)
- Modify: `src/components/ui/SettingsMenu.tsx` (whole file: move the theme and typeface lists into an exported `LookOptions`)
- Modify: `src/components/calendar/CalendarHeader.tsx:11-53` (prop `phone`, phone branch)
- Modify: `src/components/ui/Toast.tsx:52-56` (phones: toasts along the top)
- Modify: `src/components/HabitTracker.tsx` (imports, state, label, header prop, banner, main padding, bar and sheet)
- Scratch, not committed: `/tmp/claude-1000/hj-walk/m2.mjs`

**Interfaces:**
- Consumes (Task 1): `useIsPhone(): boolean` from `@/lib/hooks/useIsPhone`; `useSettings` fields `vibration`, `restTimer`, `setVibration`, `setRestTimer`; the `pt-safe` / `pb-safe` utilities; `openPhone`, `IPHONE`, `PIXEL`, `overflowX` from `/tmp/claude-1000/hj-walk/phone.mjs`.
- Produces:
  - `src/lib/dates.ts`: `export function formatDayShort(iso: ISODate): string` ("Thu, Dec 17"); private `monthAbbr(iso: ISODate): string` ("Dec"), which Task 4 reuses.
  - `src/components/ui/BottomTabBar.tsx`: `export const TAB_BAR_HEIGHT = 56`; `export function barViews(hasWorkouts: boolean): ViewKey[]`; `export function BottomTabBar(props: { view: ViewKey; hasWorkouts: boolean; onChange: (view: ViewKey) => void; onMore: () => void }): JSX.Element`
  - `src/components/ui/MoreSheet.tsx`: `export function MoreSheet(props: { open: boolean; onClose: () => void; view: ViewKey; onViewChange: (view: ViewKey) => void; hasWorkouts: boolean; onManageHabits: () => void; email: string | null; onSignOut: () => void }): JSX.Element`
  - `src/components/ui/SwitchRow.tsx`: `export function SwitchRow(props: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }): JSX.Element` (`role="switch"`, accessible name = `label`; Task 6 can reuse it for the desktop Rest timer switch)
  - `src/components/ui/SettingsMenu.tsx`: `export function LookOptions(): JSX.Element` (Theme + Typeface lists). The desktop popover now renders `<LookOptions />`.
  - `src/components/ui/ViewSwitcher.tsx`: `export const VIEW_LABELS: Record<ViewKey, string>`
  - `src/components/ui/icons.tsx`: `TodayIcon`, `GridIcon`, `DumbbellIcon`, `JournalIcon`, `WeekIcon`, `MoreIcon`
  - `CalendarHeader` prop `phone: boolean`
  - `HabitTracker`: `const isPhone = useIsPhone()`, More sheet state; the `<main>` gets `paddingBottom: calc(56px + env(safe-area-inset-bottom))` on phones.

Two decisions to know:
- **Lifts never appears in the More sheet.** While a habit tracks workouts, Lifts has a bar slot. While none does, Lifts is hidden everywhere (`hiddenViews`). So More lists the views on offer that the bar does not hold: Weekly and Consistency, or only Consistency when Weekly took the bar slot.
- **Phone toasts move to the top.** The bottom of a phone screen now holds the tab bar, the bottom sheets and (Task 6) the rest timer pill. An Undo toast there would cover them. At 768 px and wider the toasts stay bottom-right, as on `main`.

On phones the Grid is still the month grid until Task 4, so its header label stays the month here. Task 4 switches it to the week.

- [ ] **Step 1: Write the failing test**

Create `src/lib/dates.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { formatDayShort } from "./dates";

describe("formatDayShort", () => {
  it("names the weekday, the month and the day", () => {
    expect(formatDayShort("2026-12-17")).toBe("Thu, Dec 17");
  });

  it("works across the year end", () => {
    expect(formatDayShort("2027-01-03")).toBe("Sun, Jan 3");
  });
});
```

- [ ] **Step 2: Run the test to see it fail**

Run: `npx vitest run src/lib/dates.test.ts`
Expected: FAIL with `TypeError: ... formatDayShort is not a function` (twice).

- [ ] **Step 3: Implement `formatDayShort`**

Append to the end of `src/lib/dates.ts`, after `formatMonth`:

```ts

/** "Dec". Fixed English, like WEEKDAY_LABELS, so a phone header never outgrows its row. */
function monthAbbr(iso: ISODate): string {
  return MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3);
}

/** "Thu, Dec 17": the selected day in the phone header. */
export function formatDayShort(iso: ISODate): string {
  return `${weekdayShort(iso)}, ${monthAbbr(iso)} ${dayOfMonth(iso)}`;
}
```

- [ ] **Step 4: Run the test to see it pass**

Run: `npx vitest run src/lib/dates.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 5: Add the tab bar icons**

Append to the end of `src/components/ui/icons.tsx`:

```tsx

export function TodayIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <rect x="3" y="4.25" width="14" height="12.5" rx="1.75" {...stroke} />
      <path d="M3 8h14M7 2.75v3M13 2.75v3" {...stroke} />
      <circle cx="10" cy="12.25" r="1.6" fill="currentColor" />
    </svg>
  );
}

export function GridIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <rect x="3.25" y="3.25" width="5.5" height="5.5" rx="1" {...stroke} />
      <rect x="11.25" y="3.25" width="5.5" height="5.5" rx="1" {...stroke} />
      <rect x="3.25" y="11.25" width="5.5" height="5.5" rx="1" {...stroke} />
      <rect x="11.25" y="11.25" width="5.5" height="5.5" rx="1" {...stroke} />
    </svg>
  );
}

export function DumbbellIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M5.5 6v8M14.5 6v8M3 8.25v3.5M17 8.25v3.5M5.5 10h9" {...stroke} strokeWidth={2} />
    </svg>
  );
}

export function JournalIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M4.5 4.5a1.75 1.75 0 0 1 1.75-1.75h9v12h-9A1.75 1.75 0 0 0 4.5 16.5v-12Z" {...stroke} />
      <path d="M4.5 16.5a1.75 1.75 0 0 0 1.75 1.75h9v-3.5M8 6.5h4" {...stroke} />
    </svg>
  );
}

export function WeekIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <rect x="3" y="4.25" width="14" height="12.5" rx="1.75" {...stroke} />
      <path d="M3 8h14M7 2.75v3M13 2.75v3M6 12.25h8" {...stroke} />
    </svg>
  );
}

export function MoreIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <circle cx="4.75" cy="10" r="1.5" fill="currentColor" />
      <circle cx="10" cy="10" r="1.5" fill="currentColor" />
      <circle cx="15.25" cy="10" r="1.5" fill="currentColor" />
    </svg>
  );
}
```

- [ ] **Step 6: Export the view labels**

In `src/components/ui/ViewSwitcher.tsx`:

Replace:
```tsx
const LABELS: Record<ViewKey, string> = {
```
With:
```tsx
export const VIEW_LABELS: Record<ViewKey, string> = {
```

Replace:
```tsx
            {LABELS[view]}
```
With:
```tsx
            {VIEW_LABELS[view]}
```

- [ ] **Step 7: Add the switch row**

Create `src/components/ui/SwitchRow.tsx`:

```tsx
"use client";

import { useId } from "react";

/** A setting that is on or off. The whole row is the switch, so it is one easy tap. */
export function SwitchRow({
  label,
  hint,
  on,
  onChange,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const labelId = useId();
  const hintId = useId();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelId}
      aria-describedby={hint ? hintId : undefined}
      onClick={() => onChange(!on)}
      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-sm border border-line-strong px-3.5 py-2 text-left transition-colors duration-150 hover:bg-sunken"
    >
      <span className="min-w-0">
        <span id={labelId} className="block text-[15px] font-medium text-ink">
          {label}
        </span>
        {hint && (
          <span id={hintId} className="block text-[13px] text-muted">
            {hint}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-150 ${
          on ? "bg-accent" : "bg-line-strong"
        }`}
      >
        <span
          className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-transform duration-150 ${
            on ? "translate-x-[18px]" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}
```

- [ ] **Step 8: Move the theme and typeface lists into `LookOptions`**

Replace the whole of `src/components/ui/SettingsMenu.tsx` with the version below. The More sheet shows the same lists as the desktop Look menu, so they move into an exported `LookOptions`. The desktop popover renders exactly the same markup as before. The only class change is `max-md:min-h-11` on the buttons, which gives 44 px rows below 768 px and nothing at desktop widths.

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import {
  FONTS,
  FONT_LABELS,
  THEMES,
  THEME_LABELS,
  useSettings,
  type FontKey,
  type ThemeKey,
} from "@/lib/store/settings";

const THEME_SWATCH: Record<ThemeKey, string[]> = {
  light: ["#f7f8fa", "#3b82f6"],
  warm: ["#faf8f4", "#f97316"],
  dark: ["#1f2126", "#fb923c"],
  midnight: ["#151b23", "#38bdf8"],
};

const FONT_VAR: Record<FontKey, string> = {
  inter: "var(--font-inter)",
  montserrat: "var(--font-montserrat)",
  poppins: "var(--font-poppins)",
  lexend: "var(--font-lexend)",
  courier: "var(--font-courier)",
};

export function SettingsMenu() {
  const theme = useSettings((s) => s.theme);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-8 items-center gap-2 rounded-sm border border-line-strong bg-surface px-2.5 text-[13.5px] font-medium text-ink transition-colors duration-150 hover:bg-sunken"
      >
        <span className="flex gap-[3px]" aria-hidden="true">
          {THEME_SWATCH[theme].map((c) => (
            <span key={c} className="h-3 w-3 rounded-full border border-line" style={{ background: c }} />
          ))}
        </span>
        Look
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Appearance"
          className="anim-rise absolute right-0 z-50 mt-1.5 w-60 rounded-md border border-line bg-surface p-3 shadow-[0_6px_24px_rgba(0,0,0,0.14)]"
        >
          <LookOptions />
        </div>
      )}
    </div>
  );
}

/**
 * The theme swatches and the typeface list. The Look menu shows them on
 * desktop; the More sheet shows them on phones, where each row grows to a
 * 44px target.
 */
export function LookOptions() {
  const { theme, font, setTheme, setFont } = useSettings();

  return (
    <>
      <p className="pb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
        Theme
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {THEMES.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={theme === key}
            onClick={() => setTheme(key)}
            className={`flex items-center gap-2 rounded-sm border px-2 py-1.5 text-[13.5px] transition-colors duration-150 max-md:min-h-11 ${
              theme === key
                ? "border-accent bg-accent-tint text-ink"
                : "border-line-strong text-ink-soft hover:bg-sunken"
            }`}
          >
            <span
              className="h-4 w-4 shrink-0 rounded-full border border-line"
              style={{
                background: `linear-gradient(135deg, ${THEME_SWATCH[key][0]} 50%, ${THEME_SWATCH[key][1]} 50%)`,
              }}
              aria-hidden="true"
            />
            {THEME_LABELS[key]}
          </button>
        ))}
      </div>

      <p className="pb-2 pt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
        Typeface
      </p>
      <div className="space-y-1">
        {FONTS.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={font === key}
            onClick={() => setFont(key)}
            style={{ fontFamily: FONT_VAR[key] }}
            className={`flex w-full items-center justify-between rounded-sm border px-2.5 py-1.5 text-[14px] transition-colors duration-150 max-md:min-h-11 ${
              font === key
                ? "border-accent bg-accent-tint text-ink"
                : "border-transparent text-ink-soft hover:bg-sunken"
            }`}
          >
            {FONT_LABELS[key]}
            <span className="tabular text-[13px] text-muted">31</span>
          </button>
        ))}
      </div>
    </>
  );
}
```

- [ ] **Step 9: Create the bottom tab bar**

Create `src/components/ui/BottomTabBar.tsx`:

```tsx
"use client";

import {
  DumbbellIcon,
  GridIcon,
  JournalIcon,
  MoreIcon,
  TodayIcon,
  WeekIcon,
} from "@/components/ui/icons";
import { VIEW_LABELS, type ViewKey } from "@/components/ui/ViewSwitcher";

/** The bar's own height in px. The bottom safe area is added under it. */
export const TAB_BAR_HEIGHT = 56;

type Slot = { view: ViewKey; Icon: typeof TodayIcon };

/** Lifts takes the third slot while some habit tracks workouts; Weekly takes it otherwise. */
function barSlots(hasWorkouts: boolean): Slot[] {
  return [
    { view: "today", Icon: TodayIcon },
    { view: "grid", Icon: GridIcon },
    hasWorkouts ? { view: "lifts", Icon: DumbbellIcon } : { view: "weekly", Icon: WeekIcon },
    { view: "journal", Icon: JournalIcon },
  ];
}

/** The four views the bar holds. The More sheet holds the rest. */
export function barViews(hasWorkouts: boolean): ViewKey[] {
  return barSlots(hasWorkouts).map((slot) => slot.view);
}

/**
 * The phone's main navigation, fixed to the bottom edge: four views and More.
 * More reads as active while a view from the More sheet is showing.
 */
export function BottomTabBar({
  view,
  hasWorkouts,
  onChange,
  onMore,
}: {
  view: ViewKey;
  hasWorkouts: boolean;
  onChange: (view: ViewKey) => void;
  onMore: () => void;
}) {
  const slots = barSlots(hasWorkouts);
  const moreActive = !slots.some((slot) => slot.view === view);

  return (
    <nav
      aria-label="Views"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-safe"
    >
      <div
        role="tablist"
        aria-label="View"
        className="grid grid-cols-5"
        style={{ height: TAB_BAR_HEIGHT }}
      >
        {slots.map(({ view: key, Icon }) => (
          <Tab key={key} label={VIEW_LABELS[key]} active={key === view} onClick={() => onChange(key)}>
            <Icon className="h-[22px] w-[22px]" />
          </Tab>
        ))}
        <Tab label="More" active={moreActive} popup onClick={onMore}>
          <MoreIcon className="h-[22px] w-[22px]" />
        </Tab>
      </div>
    </nav>
  );
}

/** One slot: an icon over its label, the full 56px tall and a fifth of the width. */
function Tab({
  label,
  active,
  popup = false,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  /** Opens a sheet rather than a view. */
  popup?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      aria-haspopup={popup ? "dialog" : undefined}
      onClick={onClick}
      className={`flex min-w-0 flex-col items-center justify-center gap-0.5 text-[11.5px] font-medium transition-colors duration-150 ${
        active ? "text-accent-strong" : "text-muted hover:text-ink"
      }`}
    >
      {children}
      {label}
    </button>
  );
}
```

- [ ] **Step 10: Create the More sheet**

Create `src/components/ui/MoreSheet.tsx`:

```tsx
"use client";

import { useId } from "react";
import { barViews } from "@/components/ui/BottomTabBar";
import { ChevronRightIcon, CloseIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/Modal";
import { LookOptions } from "@/components/ui/SettingsMenu";
import { SwitchRow } from "@/components/ui/SwitchRow";
import { VIEW_LABELS, type ViewKey } from "@/components/ui/ViewSwitcher";
import { useSettings } from "@/lib/store/settings";

const HEADING = "pb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted";
const ROW =
  "flex min-h-11 w-full items-center justify-between gap-3 rounded-sm border px-3.5 text-left text-[15px] font-medium transition-colors duration-150";

// Lifts never shows here: while a habit tracks workouts it has a slot in the
// bar, and while none does it is not on offer at all.
const SHEET_VIEWS: readonly ViewKey[] = ["weekly", "consistency"];

/**
 * Everything the phone's tab bar has no room for: the other views, the habit
 * manager, the look, the phone switches and the account.
 */
export function MoreSheet({
  open,
  onClose,
  view,
  onViewChange,
  hasWorkouts,
  onManageHabits,
  email,
  onSignOut,
}: {
  open: boolean;
  onClose: () => void;
  view: ViewKey;
  onViewChange: (view: ViewKey) => void;
  hasWorkouts: boolean;
  onManageHabits: () => void;
  email: string | null;
  onSignOut: () => void;
}) {
  const titleId = useId();
  const vibration = useSettings((s) => s.vibration);
  const restTimer = useSettings((s) => s.restTimer);
  const setVibration = useSettings((s) => s.setVibration);
  const setRestTimer = useSettings((s) => s.setRestTimer);
  const inBar = barViews(hasWorkouts);
  const views = SHEET_VIEWS.filter((key) => !inBar.includes(key));

  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId}>
      <div className="pb-safe">
        <div className="flex items-center justify-between gap-3 border-b border-line py-1.5 pl-5 pr-2.5">
          <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
            More
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-6 px-5 py-5">
          <section>
            <h3 className={HEADING}>Views</h3>
            <div className="space-y-1.5">
              {views.map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-current={key === view ? "page" : undefined}
                  onClick={() => {
                    onViewChange(key);
                    onClose();
                  }}
                  className={`${ROW} ${
                    key === view
                      ? "border-accent bg-accent-tint text-ink"
                      : "border-line-strong text-ink-soft hover:bg-sunken"
                  }`}
                >
                  {VIEW_LABELS[key]}
                  <ChevronRightIcon className="h-4 w-4 text-muted" />
                </button>
              ))}
            </div>
          </section>

          <section>
            <h3 className={HEADING}>Habits</h3>
            <button
              type="button"
              onClick={onManageHabits}
              className={`${ROW} border-line-strong text-ink-soft hover:bg-sunken`}
            >
              Manage habits
              <ChevronRightIcon className="h-4 w-4 text-muted" />
            </button>
          </section>

          <section aria-label="Look">
            <LookOptions />
          </section>

          <section>
            <h3 className={HEADING}>Phone</h3>
            <div className="space-y-1.5">
              <SwitchRow
                label="Vibration"
                hint="A short buzz on ticks, sets and the end of a rest. iPhone browsers cannot vibrate."
                on={vibration}
                onChange={setVibration}
              />
              <SwitchRow
                label="Rest timer"
                hint="Starts when you tick off a set."
                on={restTimer}
                onChange={setRestTimer}
              />
            </div>
          </section>

          <section>
            <h3 className={HEADING}>Account</h3>
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 truncate text-[14.5px] text-ink-soft">{email ?? "Signed in"}</p>
              <button
                type="button"
                onClick={onSignOut}
                className="flex h-11 shrink-0 items-center rounded-sm border border-line-strong px-3.5 text-[14.5px] font-medium text-ink transition-colors duration-150 hover:bg-sunken"
              >
                Sign out
              </button>
            </div>
          </section>
        </div>
      </div>
    </Modal>
  );
}
```

- [ ] **Step 11: Give `CalendarHeader` its one-row phone form**

In `src/components/calendar/CalendarHeader.tsx`:

Replace:
```tsx
export function CalendarHeader({
  view,
```
With:
```tsx
const PHONE_ARROW =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink";

export function CalendarHeader({
  phone,
  view,
```

Replace:
```tsx
}: {
  view: ViewKey;
```
With:
```tsx
}: {
  /** One compact row: ‹ period › and Today. The tab bar and the More sheet hold the rest. */
  phone: boolean;
  view: ViewKey;
```

Replace:
```tsx
  onSignOut: () => void;
}) {
  return (
    <header className="shrink-0 border-b border-line bg-page">
```
With:
```tsx
  onSignOut: () => void;
}) {
  if (phone) {
    return (
      <header className="shrink-0 border-b border-line bg-page pt-safe">
        <div className="flex h-14 items-center gap-1 px-2">
          {periodLabel === null ? (
            <h2 className="min-w-0 flex-1 truncate px-2 text-[17px] font-semibold tracking-[-0.015em] text-ink">
              {view === "lifts" ? "Lifts" : "All entries"}
            </h2>
          ) : (
            <>
              <button type="button" onClick={onPrev} aria-label={prevLabel} className={PHONE_ARROW}>
                <ChevronLeftIcon className="h-5 w-5" />
              </button>
              <h2 className="min-w-0 flex-1 truncate text-center text-[17px] font-semibold tracking-[-0.015em] text-ink">
                {periodLabel}
              </h2>
              <button type="button" onClick={onNext} aria-label={nextLabel} className={PHONE_ARROW}>
                <ChevronRightIcon className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={onToday}
                className="ml-1 flex h-11 shrink-0 items-center rounded-sm border border-line-strong bg-surface px-3.5 text-[14.5px] font-medium text-ink transition-colors duration-150 hover:bg-sunken"
              >
                {todayLabel}
              </button>
            </>
          )}
        </div>
      </header>
    );
  }

  return (
    <header className="shrink-0 border-b border-line bg-page">
```

Journal and Lifts show only their title on phones, as on desktop: they have no period, so Today has nothing to move.

- [ ] **Step 12: Phones show toasts along the top**

In `src/components/ui/Toast.tsx`:

Replace:
```tsx
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end sm:p-6"
        role="status"
```
With:
```tsx
      {/* Phones keep toasts along the top: the bottom belongs to the tab bar,
          the sheets and the rest timer. From 768px they sit bottom-right. */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 px-4 pb-4 pt-[calc(env(safe-area-inset-top)+12px)] sm:items-end sm:p-6 md:top-auto md:bottom-0"
        role="status"
```

At 768 px and wider this computes to the old box: `top: auto`, `bottom: 0`, 24 px padding, items at the end.

- [ ] **Step 13: Wire the shell into `HabitTracker`**

In `src/components/HabitTracker.tsx`:

Replace:
```tsx
import { GridSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
```
With:
```tsx
import { BottomTabBar, TAB_BAR_HEIGHT } from "@/components/ui/BottomTabBar";
import { MoreSheet } from "@/components/ui/MoreSheet";
import { GridSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
```

Replace:
```tsx
  daysBetween,
  formatLongDate,
```
With:
```tsx
  daysBetween,
  formatDayShort,
  formatLongDate,
```

Replace:
```tsx
import { useHabitData } from "@/lib/hooks/useHabitData";
```
With:
```tsx
import { useHabitData } from "@/lib/hooks/useHabitData";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
```

Replace:
```tsx
  const [managerOpen, setManagerOpen] = useState(false);
```
With:
```tsx
  const [managerOpen, setManagerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const closeMore = useCallback(() => setMoreOpen(false), []);
  // Phones get the tab bar, the one-row header and (Grid) week pages.
  const isPhone = useIsPhone();
```

`closeMore` is stable on purpose: `Modal` re-runs its focus effect whenever `onClose` changes, and this component re-renders on every settings change made inside the sheet.

Replace:
```tsx
        ? formatLongDate(dayISO)
```
With:
```tsx
        ? (isPhone ? formatDayShort : formatLongDate)(dayISO)
```

Replace:
```tsx
  const noHabits = !data.loading && data.habits.length === 0;
```
With:
```tsx
  const noHabits = !data.loading && data.habits.length === 0;

  // The tab bar is fixed over the bottom edge; every view stops above it.
  const clearOfTabBar = isPhone
    ? { paddingBottom: `calc(${TAB_BAR_HEIGHT}px + env(safe-area-inset-bottom))` }
    : undefined;
```

Replace:
```tsx
      <CalendarHeader
        view={view}
```
With:
```tsx
      <CalendarHeader
        phone={isPhone}
        view={view}
```

Replace:
```tsx
      {isDemoBackend && (
        <p className="shrink-0 border-b border-line bg-accent-tint px-4 py-1.5 text-center text-[13px] text-accent-strong sm:px-6">
          Demo mode — data is stored in this browser. Set Supabase env vars to persist to a real
          account.
        </p>
      )}

      <main className="flex-1 overflow-hidden">
```
With:
```tsx
      {isDemoBackend && (
        <p
          className={`shrink-0 border-b border-line bg-accent-tint px-4 py-1.5 text-center text-[13px] text-accent-strong sm:px-6 ${
            isPhone ? "truncate" : ""
          }`}
        >
          {isPhone
            ? "Demo mode — data stays in this browser."
            : "Demo mode — data is stored in this browser. Set Supabase env vars to persist to a real account."}
        </p>
      )}

      <main className="flex-1 overflow-hidden" style={clearOfTabBar}>
```

Replace:
```tsx
        onDeleteSubtask={data.deleteSubtask}
      />
    </div>
  );
}
```
With:
```tsx
        onDeleteSubtask={data.deleteSubtask}
      />

      {isPhone && (
        <>
          <BottomTabBar
            view={view}
            hasWorkouts={hasWorkouts}
            onChange={setView}
            onMore={() => setMoreOpen(true)}
          />
          <MoreSheet
            open={moreOpen}
            onClose={closeMore}
            view={view}
            onViewChange={setView}
            hasWorkouts={hasWorkouts}
            onManageHabits={() => {
              setMoreOpen(false);
              setManagerOpen(true);
            }}
            email={user.email}
            onSignOut={() => void handleSignOut()}
          />
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 14: Run the checks**

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: the output ends with `✔ No ESLint warnings or errors`.

Run: `npm test`
Expected: `Test Files  14 passed (14)`.

- [ ] **Step 15: Write the Task 2 check**

Create `/tmp/claude-1000/hj-walk/m2.mjs`:

```js
import { open } from "./lib.mjs";
import { IPHONE, PIXEL, openPhone, overflowX } from "./phone.mjs";

// iPhone 14: the bar, the one-row header and the More sheet.
let { browser, page } = await openPhone(IPHONE);
const bar = page.getByRole("navigation", { name: "Views" });
console.log("tabs", JSON.stringify(await bar.getByRole("tab").allInnerTexts()));
console.log("title row shown", await page.getByRole("heading", { name: "Habit Journal" }).isVisible());
console.log("period", await page.locator("header h2").innerText());
console.log("header height", await page.locator("header").evaluate((el) => el.getBoundingClientRect().height));
console.log("main bottom padding", await page.locator("main").evaluate((el) => getComputedStyle(el).paddingBottom));
console.log("banner", await page.getByText(/^Demo mode/).innerText());
await bar.getByRole("tab", { name: "More" }).click();
const more = page.getByRole("dialog", { name: "More" });
console.log("sheet views", JSON.stringify(await more.getByRole("button", { name: /^(Weekly|Consistency|Lifts)$/ }).allInnerTexts()));
const vibration = more.getByRole("switch", { name: "Vibration" });
console.log("switches", await vibration.getAttribute("aria-checked"), await more.getByRole("switch", { name: "Rest timer" }).getAttribute("aria-checked"));
await vibration.click();
console.log("vibration after tap", await vibration.getAttribute("aria-checked"));
await more.getByRole("button", { name: "Dark", exact: true }).click();
console.log("theme-color", await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content));
await more.getByRole("button", { name: "Weekly" }).click();
console.log("sheet closed", !(await more.isVisible()));
console.log("More active", await bar.getByRole("tab", { name: "More" }).getAttribute("aria-selected"));
console.log("period on Weekly", await page.locator("header h2").innerText());
console.log("overflow px", await overflowX(page));
await bar.getByRole("tab", { name: "More" }).click();
await page.getByRole("dialog", { name: "More" }).getByRole("button", { name: "Manage habits" }).click();
console.log("manager open", await page.getByRole("heading", { name: "Manage habits" }).isVisible());
await browser.close();

// Pixel 7, no workout habit: Weekly takes the third slot.
({ browser, page } = await openPhone(PIXEL, { seed: false }));
await page.getByRole("button", { name: "Add your first habit" }).click();
await page.getByLabel("New habit name").fill("Meditation");
await page.getByRole("button", { name: "Add", exact: true }).click();
await page.getByRole("button", { name: "Close habit manager" }).click();
console.log("tabs without workouts", JSON.stringify(await page.getByRole("navigation", { name: "Views" }).getByRole("tab").allInnerTexts()));
console.log("overflow px at 412", await overflowX(page));
await browser.close();

// Desktop at 1280 px: the header as on main.
({ browser, page } = await open(1280, 800));
console.log("desktop bar", await page.getByRole("navigation", { name: "Views" }).count());
console.log("desktop title shown", await page.getByRole("heading", { name: "Habit Journal" }).isVisible());
console.log("desktop tabs", JSON.stringify(await page.getByRole("tablist", { name: "View" }).getByRole("tab").allInnerTexts()));
console.log("desktop Habits button", await page.getByRole("button", { name: "Habits", exact: true }).isVisible());
await page.getByRole("checkbox", { name: "Meditation done" }).click();
const undo = await page.getByRole("button", { name: "Undo" }).boundingBox();
console.log("desktop toast at the bottom", undo.y > 700);
await browser.close();
```

- [ ] **Step 16: Start the demo-mode dev server**

Run in the background (it keeps running):
```bash
cd /home/kirito/habit-journal && NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100 > /tmp/claude-1000/hj-walk/dev.log 2>&1
```

Then wait for it:
```bash
curl -s -o /dev/null --retry 60 --retry-connrefused --retry-delay 1 --max-time 180 -w "%{http_code}\n" http://localhost:3100
```
Expected: `200`

- [ ] **Step 17: Run the phone check**

Run: `cd /tmp/claude-1000/hj-walk && node m2.mjs`
Expected (on Thu 17 Dec 2026):
```
tabs ["Today","Grid","Lifts","Journal","More"]
title row shown false
period Thu, Dec 17
header height 57
main bottom padding 56px
banner Demo mode — data stays in this browser.
sheet views ["Weekly","Consistency"]
switches true true
vibration after tap false
theme-color #17181c
sheet closed true
More active true
period on Weekly Dec 14 — Dec 20, 2026
overflow px 0
manager open true
tabs without workouts ["Today","Grid","Weekly","Journal","More"]
overflow px at 412 0
desktop bar 0
desktop title shown true
desktop tabs ["Today","Grid","Journal","Weekly","Consistency","Lifts"]
desktop Habits button true
desktop toast at the bottom true
```

The header is 57 px: a 56 px row plus its 1 px border. Headless Chrome has no notch, so `pt-safe` adds 0.

- [ ] **Step 18: Stop the dev server**

Run: `pkill -f "next dev -p 3100"`
Expected: no output.

- [ ] **Step 19: Commit**

Run: `git status --short`
Expected: exactly these eleven paths: `src/components/HabitTracker.tsx`, `src/components/calendar/CalendarHeader.tsx`, `src/components/ui/BottomTabBar.tsx`, `src/components/ui/MoreSheet.tsx`, `src/components/ui/SettingsMenu.tsx`, `src/components/ui/SwitchRow.tsx`, `src/components/ui/Toast.tsx`, `src/components/ui/ViewSwitcher.tsx`, `src/components/ui/icons.tsx`, `src/lib/dates.test.ts`, `src/lib/dates.ts`.

```bash
git add src/lib/dates.ts src/lib/dates.test.ts src/components/ui/icons.tsx src/components/ui/ViewSwitcher.tsx src/components/ui/SwitchRow.tsx src/components/ui/SettingsMenu.tsx src/components/ui/BottomTabBar.tsx src/components/ui/MoreSheet.tsx src/components/calendar/CalendarHeader.tsx src/components/ui/Toast.tsx src/components/HabitTracker.tsx
git commit -F - <<'EOF'
Give phones a bottom tab bar, a More sheet and a one-row header

Below 768 px the header is one row (‹ period › and Today) and a fixed
bar holds Today, Grid, Lifts (or Weekly when no habit tracks workouts),
Journal and More. More opens a sheet with the other views, Manage
habits, the theme and typeface, the Vibration and Rest timer switches,
and Sign out. Phone toasts move to the top, clear of the bar.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 3: Swipe between days, and a buzz on quick ticks

**Files:**
- Create: `src/lib/gestures.ts`
- Create: `src/lib/gestures.test.ts`
- Create: `src/lib/hooks/useSwipe.ts`
- Create: `src/lib/haptics.ts`
- Create: `src/lib/haptics.test.ts`
- Modify: `src/components/today/TodayView.tsx:8, 44-61, 92, 229, 242, 326, 395`
- Modify: `src/components/HabitTracker.tsx` (import, `stepDay`, first line of `handleQuick`, `step`, TodayView prop)
- Scratch, not committed: `/tmp/claude-1000/hj-walk/m3.mjs`

**Interfaces:**
- Consumes (Task 1): `useIsPhone()`; `useSettings.getState().vibration`. (Task 2): the bottom bar and the More sheet's `Vibration` switch, used by the phone check; `openPhone`, `swipe`, `recordBuzz`, `buzzes` from `phone.mjs`.
- Produces:
  - `src/lib/gestures.ts`: `export type SwipeInput = { dx: number; dy: number; dt: number }`; `export const SWIPE = { minDx: 60, ratio: 1.5, maxMs: 600 } as const`; `export function classifySwipe(input: SwipeInput): "left" | "right" | null` ("left" = finger moved left = next day or week)
  - `src/lib/hooks/useSwipe.ts`: `export const SWIPE_IGNORE: string`; `export function useSwipe(onSwipe: (direction: "left" | "right") => void, enabled = true, ignore = SWIPE_IGNORE): { onTouchStart: (event: React.TouchEvent) => void; onTouchEnd: (event: React.TouchEvent) => void }`. The third parameter is an addition to the contract: Task 4's week pages need swipes that start on cell buttons.
  - `src/lib/haptics.ts`: `export type HapticKind = "tick" | "set" | "timer"`; `export const HAPTIC_PATTERNS: Record<HapticKind, number | number[]>`; `export function haptic(kind: HapticKind, opts?: { enabled?: boolean; nav?: { vibrate?: (pattern: number | number[]) => boolean } }): void`. Task 6 calls `haptic("set")` and `haptic("timer")`.
  - `TodayView` prop `onStepDay: (delta: -1 | 1) => void`
  - `HabitTracker`: `stepDay(delta: -1 | 1)`; `handleQuick` buzzes `"tick"` for every change except amounts.

One decision: amount changes do not buzz. The spec lists ticks, unticks and split chips. An amount saves 600 ms after the last tap on − / +, so a buzz at that moment would feel random.

- [ ] **Step 1: Write the failing swipe test**

Create `src/lib/gestures.test.ts`:

```ts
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
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/lib/gestures.test.ts`
Expected: FAIL. The suite cannot load because `./gestures` does not exist yet ("Failed to load url ./gestures ... Does the file exist?").

- [ ] **Step 3: Implement `classifySwipe`**

Create `src/lib/gestures.ts`:

```ts
/**
 * Sideways swipes on phones: Today moves a day, the Grid's week pages move a
 * week. Pure, so the thresholds are tested without a touch screen.
 */

export type SwipeInput = { dx: number; dy: number; dt: number };

/** At least 60 px sideways, 1.5× more sideways than up or down, within 600 ms. */
export const SWIPE = { minDx: 60, ratio: 1.5, maxMs: 600 } as const;

/**
 * Names a finished drag by the way the finger went: "left" (dx < 0) shows the
 * next day or week, "right" the previous one. Anything short, slow or mostly
 * vertical is null, so it stays a scroll or a tap.
 */
export function classifySwipe({ dx, dy, dt }: SwipeInput): "left" | "right" | null {
  if (dt > SWIPE.maxMs) return null;
  if (Math.abs(dx) < SWIPE.minDx) return null;
  if (Math.abs(dx) < SWIPE.ratio * Math.abs(dy)) return null;
  return dx < 0 ? "left" : "right";
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run src/lib/gestures.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Write the failing haptics test**

Create `src/lib/haptics.test.ts`:

```ts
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
    expect(HAPTIC_PATTERNS).toEqual({ tick: 12, set: 18, timer: [200, 100, 200, 100, 400] });
  });
});
```

- [ ] **Step 6: Run it to see it fail**

Run: `npx vitest run src/lib/haptics.test.ts`
Expected: FAIL. The suite cannot load because `./haptics` does not exist yet.

- [ ] **Step 7: Implement `haptic`**

Create `src/lib/haptics.ts`:

```ts
import { useSettings } from "@/lib/store/settings";

export type HapticKind = "tick" | "set" | "timer";

/** Vibration patterns in ms: a tap, a firmer tap, and a long double buzz for "rest done". */
export const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  tick: 12,
  set: 18,
  timer: [200, 100, 200, 100, 400],
};

type Vibrator = { vibrate?: (pattern: number | number[]) => boolean };

/**
 * A short buzz for a tick, a confirmed set or the end of a rest. Does nothing
 * when Vibration is off or the browser cannot vibrate (iPhone browsers, most
 * desktops), and never throws: a buzz is never worth breaking a save over.
 * `enabled` and `nav` default to the setting and the real navigator.
 */
export function haptic(kind: HapticKind, opts: { enabled?: boolean; nav?: Vibrator } = {}): void {
  try {
    const enabled = opts.enabled ?? useSettings.getState().vibration;
    const nav: Vibrator | undefined = opts.nav ?? globalThis.navigator;
    if (!enabled || typeof nav?.vibrate !== "function") return;
    nav.vibrate(HAPTIC_PATTERNS[kind]);
  } catch {
    // Some browsers throw when there was no recent user gesture. Stay quiet.
  }
}
```

- [ ] **Step 8: Run it to see it pass**

Run: `npx vitest run src/lib/haptics.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 9: Add the swipe hook**

Create `src/lib/hooks/useSwipe.ts`:

```ts
"use client";

import { useRef } from "react";
import { classifySwipe } from "@/lib/gestures";

/**
 * Where a swipe may not start: text fields, where a sideways drag selects
 * text. Buttons and chips are fine: once a finger travels 60px the browser
 * drops the tap, so a swipe that starts on one never presses it. Mark any
 * other area, such as a sideways-scrolling row, with `data-no-swipe`.
 */
export const SWIPE_IGNORE = "input, textarea, select, [contenteditable], [data-no-swipe]";

/**
 * Touch handlers that call `onSwipe` for a quick, mostly sideways drag (see
 * `classifySwipe`). Spread them on the element that owns the gesture. They
 * never call preventDefault, so vertical drags still scroll. `ignore` lists
 * where a swipe may not start.
 */
export function useSwipe(
  onSwipe: (direction: "left" | "right") => void,
  enabled = true,
  ignore = SWIPE_IGNORE,
): {
  onTouchStart: (event: React.TouchEvent) => void;
  onTouchEnd: (event: React.TouchEvent) => void;
} {
  const start = useRef<{ x: number; y: number; at: number } | null>(null);

  const onTouchStart = (event: React.TouchEvent) => {
    start.current = null;
    // A second finger is a pinch, not a swipe.
    if (!enabled || event.touches.length !== 1) return;
    if ((event.target as Element).closest?.(ignore)) return;
    const touch = event.touches[0];
    start.current = { x: touch.clientX, y: touch.clientY, at: event.timeStamp };
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    const from = start.current;
    start.current = null;
    const touch = event.changedTouches[0];
    if (!enabled || !from || !touch) return;
    const direction = classifySwipe({
      dx: touch.clientX - from.x,
      dy: touch.clientY - from.y,
      dt: event.timeStamp - from.at,
    });
    if (direction) onSwipe(direction);
  };

  return { onTouchStart, onTouchEnd };
}
```

- [ ] **Step 10: Swipe the Today list on phones**

In `src/components/today/TodayView.tsx`:

Replace:
```tsx
import { formatWeekRange, today, weekStart, weekdayShort, type ISODate } from "@/lib/dates";
```
With:
```tsx
import { formatWeekRange, today, weekStart, weekdayShort, type ISODate } from "@/lib/dates";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { useSwipe } from "@/lib/hooks/useSwipe";
```

Replace:
```tsx
  onQuick,
  onOpen,
}: {
  habits: Habit[];
  dateISO: ISODate;
  entryMap: Record<string, Record<ISODate, HabitEntry>>;
  subtasksByHabit: Record<string, Subtask[]>;
  onQuick: QuickHandler;
  onOpen: OpenHandler;
}) {
  const [showOff, setShowOff] = useState(false);
  const isToday = dateISO === today();
```
With:
```tsx
  onQuick,
  onOpen,
  onStepDay,
}: {
  habits: Habit[];
  dateISO: ISODate;
  entryMap: Record<string, Record<ISODate, HabitEntry>>;
  subtasksByHabit: Record<string, Subtask[]>;
  onQuick: QuickHandler;
  onOpen: OpenHandler;
  /** One day back (-1) or forward (1). A sideways swipe on phones calls it. */
  onStepDay: (delta: -1 | 1) => void;
}) {
  const [showOff, setShowOff] = useState(false);
  const isToday = dateISO === today();
  // On phones a quick sideways swipe on the list moves one day: left to the next.
  const isPhone = useIsPhone();
  const swipe = useSwipe((direction) => onStepDay(direction === "left" ? 1 : -1), isPhone);
```

Replace:
```tsx
    <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 sm:py-8">
```
With:
```tsx
    <div
      {...swipe}
      className="mx-auto w-full max-w-2xl px-4 py-6 max-md:min-h-full max-md:[touch-action:pan-y_pinch-zoom] sm:px-6 sm:py-8"
    >
```

`min-h-full` lets a swipe start below the last card. `pan-y pinch-zoom` leaves scrolling and pinch to the browser and keeps sideways drags for the swipe. Both apply only below 768 px.

Mark the control rows, so a swipe that starts between two chips is ignored too.

Replace:
```tsx
        <div className="mt-2.5 pl-14" onClick={keepTap}>
```
With:
```tsx
        <div className="mt-2.5 pl-14" onClick={keepTap} data-no-swipe>
```

Replace:
```tsx
        <div className="mt-2.5 flex flex-wrap gap-1.5 pl-14">
```
With:
```tsx
        <div className="mt-2.5 flex flex-wrap gap-1.5 pl-14" data-no-swipe>
```

Replace:
```tsx
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
```
With:
```tsx
      <div className="mt-3 flex flex-wrap items-center gap-1.5" data-no-swipe>
```

Replace:
```tsx
    <div className="mt-2 flex flex-wrap justify-end gap-x-4 gap-y-1">
```
With:
```tsx
    <div className="mt-2 flex flex-wrap justify-end gap-x-4 gap-y-1" data-no-swipe>
```

- [ ] **Step 11: Step the day and buzz on quick ticks in `HabitTracker`**

In `src/components/HabitTracker.tsx`:

Replace:
```tsx
import { useHabitData } from "@/lib/hooks/useHabitData";
```
With:
```tsx
import { haptic } from "@/lib/haptics";
import { useHabitData } from "@/lib/hooks/useHabitData";
```

Replace:
```tsx
  const [dayISO, setDayISO] = useState<ISODate>(() => today());
```
With:
```tsx
  const [dayISO, setDayISO] = useState<ISODate>(() => today());
  // One day back or forward: the header arrows, and a swipe on the Today list.
  const stepDay = useCallback(
    (delta: -1 | 1) => setDayISO((current) => addDays(current, delta)),
    [],
  );
```

Replace:
```tsx
    async (habit: Habit, date: ISODate, change: QuickChange) => {
      const { ok, previous } = await quickSave(habit, date, change);
```
With:
```tsx
    async (habit: Habit, date: ISODate, change: QuickChange) => {
      // A buzz the moment a finger ticks. An amount saves after a typing pause,
      // when a buzz would feel random, so it stays quiet.
      if (change.kind !== "amount") haptic("tick");
      const { ok, previous } = await quickSave(habit, date, change);
```

Replace:
```tsx
    if (isDayView) {
      setDayISO((current) => addDays(current, delta));
      return;
    }
```
With:
```tsx
    if (isDayView) {
      stepDay(delta);
      return;
    }
```

Replace:
```tsx
              onQuick={handleQuick}
              onOpen={openCell}
            />
```
With:
```tsx
              onQuick={handleQuick}
              onOpen={openCell}
              onStepDay={stepDay}
            />
```

- [ ] **Step 12: Run the checks**

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: the output ends with `✔ No ESLint warnings or errors`.

Run: `npm test`
Expected: `Test Files  16 passed (16)`.

- [ ] **Step 13: Write the Task 3 check**

Create `/tmp/claude-1000/hj-walk/m3.mjs`:

```js
import { IPHONE, buzzes, openPhone, recordBuzz, swipe } from "./phone.mjs";

const { browser, page } = await openPhone(IPHONE);
await recordBuzz(page);
const period = () => page.locator("header h2").innerText();
// The "Due today" row is text, not a control, so a swipe may start on it.
const rowY = async () => {
  const box = await page.getByRole("heading", { name: /^Due / }).boundingBox();
  return box.y + box.height / 2;
};

console.log("start", await period());
let y = await rowY();
await swipe(page, { x: 330, y }, { x: 130, y: y + 8 });
console.log("after left swipe", await period());
y = await rowY();
await swipe(page, { x: 60, y }, { x: 280, y: y + 8 });
await swipe(page, { x: 60, y }, { x: 280, y: y + 8 });
console.log("after two right swipes", await period());
y = await rowY();
await swipe(page, { x: 370, y: y + 300 }, { x: 375, y: y + 20 }, 300);
console.log("after vertical drag", await period());
await page.locator("main > div").evaluate((el) => el.scrollTo(0, 0));
y = await rowY();
await swipe(page, { x: 330, y }, { x: 130, y }, 900);
console.log("after slow drag", await period());
const chip = page.getByRole("checkbox", { name: "Morning bottle" });
const before = await chip.getAttribute("aria-checked");
const c = await chip.boundingBox();
await swipe(page, { x: c.x + c.width / 2, y: c.y + c.height / 2 }, { x: c.x + c.width / 2 + 150, y: c.y + c.height / 2 + 4 });
console.log("after swipe from a chip", await period(), "chip unchanged", (await chip.getAttribute("aria-checked")) === before);

await page.getByRole("button", { name: "Today", exact: true }).click();
console.log("back to", await period());
await page.getByRole("checkbox", { name: "Meditation done" }).click();
const undo = page.getByRole("button", { name: "Undo" });
await undo.waitFor();
console.log("buzz after tick", await buzzes(page));
console.log("toast at the top", (await undo.boundingBox()).y < 80);
await undo.click();
await page.getByRole("button", { name: "Increase Read amount" }).click();
await page.waitForTimeout(1000);
console.log("buzz after amount", await buzzes(page));

await page.getByRole("navigation", { name: "Views" }).getByRole("tab", { name: "More" }).click();
await page.getByRole("switch", { name: "Vibration" }).click();
await page.getByRole("dialog", { name: "More" }).getByRole("button", { name: "Close" }).click();
await page.getByRole("checkbox", { name: "Meditation done" }).click();
await page.waitForTimeout(300);
console.log("buzz with Vibration off", await buzzes(page));
await browser.close();
```

- [ ] **Step 14: Start the demo-mode dev server**

Run in the background (it keeps running):
```bash
cd /home/kirito/habit-journal && NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100 > /tmp/claude-1000/hj-walk/dev.log 2>&1
```

Then wait for it:
```bash
curl -s -o /dev/null --retry 60 --retry-connrefused --retry-delay 1 --max-time 180 -w "%{http_code}\n" http://localhost:3100
```
Expected: `200`

- [ ] **Step 15: Run the phone check**

Run: `cd /tmp/claude-1000/hj-walk && node m3.mjs`
Expected (on Thu 17 Dec 2026):
```
start Thu, Dec 17
after left swipe Fri, Dec 18
after two right swipes Wed, Dec 16
after vertical drag Wed, Dec 16
after slow drag Wed, Dec 16
after swipe from a chip Wed, Dec 16 chip unchanged true
back to Thu, Dec 17
buzz after tick [12]
toast at the top true
buzz after amount [12]
buzz with Vibration off [12]
```

- [ ] **Step 16: Stop the dev server**

Run: `pkill -f "next dev -p 3100"`
Expected: no output.

- [ ] **Step 17: Commit**

Run: `git status --short`
Expected: exactly these seven paths: `src/components/HabitTracker.tsx`, `src/components/today/TodayView.tsx`, `src/lib/gestures.test.ts`, `src/lib/gestures.ts`, `src/lib/haptics.test.ts`, `src/lib/haptics.ts`, `src/lib/hooks/useSwipe.ts`.

```bash
git add src/lib/gestures.ts src/lib/gestures.test.ts src/lib/hooks/useSwipe.ts src/lib/haptics.ts src/lib/haptics.test.ts src/components/today/TodayView.tsx src/components/HabitTracker.tsx
git commit -F - <<'EOF'
Swipe between days on phones, and buzz on quick ticks

A quick sideways swipe on the Today list moves one day (left to the
next); short, slow or mostly vertical drags stay scrolls, and swipes
that start in a field, a chip row or an amount control are ignored. Every quick tick, untick and split
chip buzzes for 12 ms when Vibration is on and the browser can vibrate.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 4: Grid week pages and the quick sheet

**Files:**
- Modify: `src/lib/dates.ts` (insert `weekPage`, `shiftWeek` after `weekDays` at line 74; append `formatWeekShort`)
- Modify: `src/lib/dates.test.ts` (import line; three new `describe` blocks)
- Modify: `src/components/calendar/HabitCell.tsx:36-39, 71-73, 310` (prop `showCorner`)
- Modify: `src/components/entries/QuickControls.tsx:226` (44 px chips on phones)
- Create: `src/components/calendar/QuickSheet.tsx`
- Create: `src/components/calendar/WeekGrid.tsx`
- Modify: `src/components/HabitTracker.tsx` (imports, `stepWeek`, `weekPaged`, label, `step`, `goToToday`, arrow labels, initial-scroll effect, phone Grid branch)
- Scratch, not committed: `/tmp/claude-1000/hj-walk/m4.mjs`

**Interfaces:**
- Consumes (Task 1): `useIsPhone()`. (Task 2): `formatDayShort` and the private `monthAbbr` in `src/lib/dates.ts`; `isPhone` in `HabitTracker`; the `Modal`-based sheet pattern and `pb-safe`. (Task 3): `useSwipe(onSwipe, enabled, ignore)`; `stepDay`; `handleQuick` (which buzzes); `openPhone`, `swipe`, `longPress`, `overflowX`, `recordBuzz`, `buzzes` from `phone.mjs`.
- Produces:
  - `src/lib/dates.ts`: `export function weekPage(dateISO: ISODate): { start: ISODate; days: ISODate[] }`; `export function shiftWeek(startISO: ISODate, delta: number): ISODate` (always a Monday); `export function formatWeekShort(startISO: ISODate): string` ("Dec 14 – 20", "Dec 28 – Jan 3")
  - `src/components/calendar/WeekGrid.tsx`: `export function WeekGrid(props: { habits: Habit[]; weekStartISO: ISODate; entryMap: EntryMap; subtasksByHabit: Record<string, Subtask[]>; onOpenCell: (habitId: string, date: ISODate) => void; onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void; onStepWeek: (delta: -1 | 1) => void }): JSX.Element` (`role="grid"`, `aria-label="Habit week"`)
  - `src/components/calendar/QuickSheet.tsx`: `export function QuickSheet(props: { habit: Habit; date: ISODate; entry: HabitEntry | undefined; subtasks: Subtask[]; onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void; onOpen: (habitId: string, date: ISODate) => void; onClose: () => void }): JSX.Element` (a `Modal` titled with the habit name; close button `aria-label="Close"`)
  - `HabitCell` prop `showCorner?: boolean` (default `true`)
  - `QuickChip` is at least 44 px tall below 768 px
  - `HabitTracker`: `stepWeek(delta: -1 | 1)`; on phones the Grid and Weekly headers read `formatWeekShort(weekStartISO)`, and ‹ › and swipes step the shared `weekStartISO`.

- [ ] **Step 1: Write the failing week tests**

In `src/lib/dates.test.ts`:

Replace:
```ts
import { formatDayShort } from "./dates";
```
With:
```ts
import { formatDayShort, formatWeekShort, shiftWeek, weekPage } from "./dates";
```

Then append to the end of the file:

```ts

describe("weekPage", () => {
  it("starts on the Monday of the week holding the date", () => {
    expect(weekPage("2026-12-17")).toEqual({
      start: "2026-12-14",
      days: ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"],
    });
  });

  it("keeps a Monday and a Sunday in their own week", () => {
    expect(weekPage("2026-12-14").start).toBe("2026-12-14");
    expect(weekPage("2026-12-20").start).toBe("2026-12-14");
  });

  it("runs across a month end", () => {
    expect(weekPage("2026-12-01").days).toEqual([
      "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06",
    ]);
  });

  it("runs across 31 Dec into 2027", () => {
    expect(weekPage("2027-01-01")).toEqual({
      start: "2026-12-28",
      days: ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"],
    });
  });
});

describe("shiftWeek", () => {
  it("moves whole weeks either way", () => {
    expect(shiftWeek("2026-12-14", 1)).toBe("2026-12-21");
    expect(shiftWeek("2026-12-14", -1)).toBe("2026-12-07");
    expect(shiftWeek("2026-12-14", 3)).toBe("2027-01-04");
  });

  it("crosses the year end both ways", () => {
    expect(shiftWeek("2026-12-28", 1)).toBe("2027-01-04");
    expect(shiftWeek("2027-01-04", -1)).toBe("2026-12-28");
  });

  it("lands on a Monday even from a mid-week date", () => {
    expect(shiftWeek("2026-12-17", 0)).toBe("2026-12-14");
    expect(shiftWeek("2026-12-17", 1)).toBe("2026-12-21");
  });
});

describe("formatWeekShort", () => {
  it("names the month once for a week inside one month", () => {
    expect(formatWeekShort("2026-12-14")).toBe("Dec 14 – 20");
  });

  it("names both months when the week crosses one", () => {
    expect(formatWeekShort("2026-11-30")).toBe("Nov 30 – Dec 6");
    expect(formatWeekShort("2026-12-28")).toBe("Dec 28 – Jan 3");
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/dates.test.ts`
Expected: FAIL. The two `formatDayShort` tests pass. The new tests fail with `weekPage is not a function`, `shiftWeek is not a function` and `formatWeekShort is not a function`.

- [ ] **Step 3: Implement the week maths**

In `src/lib/dates.ts`:

Replace:
```ts
export function weekDays(startISO: ISODate): ISODate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(startISO, i));
}
```
With:
```ts
export function weekDays(startISO: ISODate): ISODate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(startISO, i));
}

/** The Monday–Sunday page that holds `dateISO`: its Monday and its seven days. */
export function weekPage(dateISO: ISODate): { start: ISODate; days: ISODate[] } {
  const start = weekStart(dateISO);
  return { start, days: weekDays(start) };
}

/** The Monday `delta` weeks from the week holding `startISO`. */
export function shiftWeek(startISO: ISODate, delta: number): ISODate {
  return addDays(weekStart(startISO), delta * 7);
}
```

Then append to the end of the file, after `formatDayShort`:

```ts

/** "Dec 14 – 20", or "Dec 28 – Jan 3" when the week crosses a month. */
export function formatWeekShort(startISO: ISODate): string {
  const endISO = addDays(startISO, 6);
  const end =
    monthKey(endISO) === monthKey(startISO)
      ? `${dayOfMonth(endISO)}`
      : `${monthAbbr(endISO)} ${dayOfMonth(endISO)}`;
  return `${monthAbbr(startISO)} ${dayOfMonth(startISO)} – ${end}`;
}
```

- [ ] **Step 4: Run them to see them pass**

Run: `npx vitest run src/lib/dates.test.ts`
Expected: PASS, 11 tests.

- [ ] **Step 5: Let a week page leave out the ⤢ corner**

In `src/components/calendar/HabitCell.tsx`:

Replace:
```tsx
  /** A tap on a past or today cell: tick it, or open the quick popover at `anchor`. */
  onActivate: (habit: Habit, date: ISODate, anchor: DOMRect) => void;
};
```
With:
```tsx
  /** A tap on a past or today cell: tick it, or open the quick popover at `anchor`. */
  onActivate: (habit: Habit, date: ISODate, anchor: DOMRect) => void;
  /** The ⤢ corner button. Phone week pages leave it out: a long-press opens the entry there. */
  showCorner?: boolean;
};
```

Replace:
```tsx
  onOpen,
  onActivate,
}: Props) {
```
With:
```tsx
  onOpen,
  onActivate,
  showCorner = true,
}: Props) {
```

Replace:
```tsx
      {!isFuture && (
```
With:
```tsx
      {!isFuture && showCorner && (
```

- [ ] **Step 6: Make quick chips 44 px tall on phones**

In `src/components/entries/QuickControls.tsx`:

Replace:
```tsx
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-[13.5px] font-medium transition-colors duration-150"
```
With:
```tsx
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-[13.5px] font-medium transition-colors duration-150 max-md:min-h-11"
```

This also lifts the Today view's chips to 44 px on phones. Desktop keeps 36 px.

- [ ] **Step 7: Create the quick sheet**

Create `src/components/calendar/QuickSheet.tsx`:

```tsx
"use client";

import { useId, useRef } from "react";
import { QuickAmount, QuickChip, amountUnit } from "@/components/entries/QuickControls";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { ChevronRightIcon, CloseIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/Modal";
import type { Habit, HabitEntry, Subtask } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { formatLongDate, type ISODate } from "@/lib/dates";
import type { QuickChange } from "@/lib/quick";

/**
 * The week page's one-tap for habits that need more than a tick: the same
 * split chips, amount or "Done" as the desktop popover, in a short bottom
 * sheet. Changes save as they happen; the full entry is one link away.
 */
export function QuickSheet({
  habit,
  date,
  entry,
  subtasks,
  onQuick,
  onOpen,
  onClose,
}: {
  habit: Habit;
  date: ISODate;
  entry: HabitEntry | undefined;
  subtasks: Subtask[];
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  onOpen: (habitId: string, date: ISODate) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const flushAmount = useRef<(() => void) | null>(null);
  const color = habitColor(habit.color);

  const openEntry = () => {
    // Save a pending amount first, so the entry opens with it.
    flushAmount.current?.();
    onClose();
    onOpen(habit.id, date);
  };

  return (
    <Modal open onClose={onClose} labelledBy={titleId}>
      <div className="pb-safe">
        <div className="px-5 pb-5 pt-3">
          <div className="flex items-center gap-3 pb-3">
            <HabitBadge imagePath={habit.image_path} color={habit.color} size={28} label={habit.name} />
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="truncate text-[16px] font-semibold tracking-[-0.01em] text-ink">
                {habit.name}
              </h2>
              <p className="text-[13.5px] text-muted">{formatLongDate(date)}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>

          {habit.tracking === "amount" ? (
            <QuickAmount
              habit={habit}
              date={date}
              entry={entry}
              unit={amountUnit(habit)}
              onQuick={onQuick}
              flushRef={flushAmount}
            />
          ) : subtasks.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {subtasks.map((subtask) => (
                <QuickChip
                  key={subtask.id}
                  label={subtask.name}
                  done={entry?.completed_subtasks.includes(subtask.id) ?? false}
                  color={color}
                  onToggle={() => onQuick(habit, date, { kind: "subtask", id: subtask.id })}
                />
              ))}
            </div>
          ) : (
            <QuickChip
              label="Done"
              done={entry?.completed ?? false}
              color={color}
              onToggle={() => onQuick(habit, date, { kind: "toggle" })}
            />
          )}

          <button
            type="button"
            onClick={openEntry}
            className="mt-4 inline-flex min-h-11 items-center gap-0.5 text-[14.5px] font-medium text-accent-strong hover:underline"
          >
            Open entry
            <ChevronRightIcon className="h-[15px] w-[15px]" />
          </button>
        </div>
      </div>
    </Modal>
  );
}
```

Closing the sheet unmounts `QuickAmount`, and its unmount flush saves a pending amount to the right day. `Modal` focuses the first control, which is the Close button, so the keyboard does not pop up for amount habits.

- [ ] **Step 8: Create the week grid**

Create `src/components/calendar/WeekGrid.tsx`:

```tsx
"use client";

import { useCallback, useMemo, useState } from "react";
import { HabitBadge } from "@/components/habits/HabitBadge";
import type { Habit, Subtask } from "@/lib/data";
import { dayOfMonth, isWeekend, today, weekPage, weekdayShort, type ISODate } from "@/lib/dates";
import type { EntryMap } from "@/lib/hooks/useHabitData";
import { useSwipe } from "@/lib/hooks/useSwipe";
import type { QuickChange } from "@/lib/quick";
import {
  dayTotal,
  formatAmount,
  habitSubtitle,
  isOffDay,
  isWeekly,
  weekProgress,
  type DayTotal,
} from "@/lib/schedule";
import { DayTotalChart } from "./DayTotalChart";
import { HabitCell } from "./HabitCell";
import { QuickSheet } from "./QuickSheet";

/** A narrow habit column, then seven day columns sharing the rest of the screen. */
const COLUMNS = "100px repeat(7, minmax(0, 1fr))";
const CHART_HEIGHT = 120;

// The cells are buttons and fill the page, so a week swipe may start on one.
// A drag never ticks a cell: the browser sends no click once a finger moves,
// and HabitCell drops its long-press timer.
const SWIPE_FROM_CELLS = "input, textarea, select, [data-no-swipe]";

/**
 * The phone's Grid: one Monday–Sunday week that fills the screen. Swipe, or
 * use the header arrows, for another week. A tap ticks a plain habit or opens
 * the quick sheet for one with splits or an amount; a long-press opens the
 * full entry.
 */
export function WeekGrid({
  habits,
  weekStartISO,
  entryMap,
  subtasksByHabit,
  onOpenCell,
  onQuick,
  onStepWeek,
}: {
  habits: Habit[];
  weekStartISO: ISODate;
  entryMap: EntryMap;
  subtasksByHabit: Record<string, Subtask[]>;
  onOpenCell: (habitId: string, date: ISODate) => void;
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  /** Swipe left for the next week (1), right for the previous one (-1). */
  onStepWeek: (delta: -1 | 1) => void;
}) {
  const todayISO = today();
  const { start, days } = useMemo(() => weekPage(weekStartISO), [weekStartISO]);

  const [quick, setQuick] = useState<{ habitId: string; date: ISODate } | null>(null);
  const closeQuick = useCallback(() => setQuick(null), []);
  // Left shows the next week, as on the Today list. Off while the sheet is up.
  const swipe = useSwipe(
    (direction) => onStepWeek(direction === "left" ? 1 : -1),
    quick === null,
    SWIPE_FROM_CELLS,
  );

  // A plain tick habit toggles in place; anything with more to say opens the sheet.
  const onActivate = useCallback(
    (habit: Habit, date: ISODate) => {
      const plain = habit.tracking === "check" && (subtasksByHabit[habit.id] ?? []).length === 0;
      if (plain) onQuick(habit, date, { kind: "toggle" });
      else setQuick({ habitId: habit.id, date });
    },
    [onQuick, subtasksByHabit],
  );

  // A weekly habit shows this week's tally ("2/4", "9/15"); the rest keep their usual line.
  const subtitles = useMemo(() => {
    const lines: Record<string, string | null> = {};
    for (const habit of habits) {
      if (!isWeekly(habit)) {
        lines[habit.id] = habitSubtitle(habit, null);
        continue;
      }
      const lookup = (date: ISODate) => entryMap[habit.id]?.[date];
      const week = weekProgress(habit, start, lookup, subtasksByHabit[habit.id] ?? []);
      lines[habit.id] = `${formatAmount(week.done)}/${formatAmount(week.total)}`;
    }
    return lines;
  }, [habits, start, entryMap, subtasksByHabit]);

  const totals = useMemo(() => {
    const byDate: Record<ISODate, DayTotal> = {};
    for (const date of days) byDate[date] = dayTotal(habits, date, entryMap, subtasksByHabit);
    return byDate;
  }, [days, habits, entryMap, subtasksByHabit]);

  const quickHabit = quick ? habits.find((h) => h.id === quick.habitId) : undefined;

  return (
    <>
      <div
        {...swipe}
        className="h-full overflow-y-auto overflow-x-hidden quiet-scroll [touch-action:pan-y_pinch-zoom]"
      >
        <div
          role="grid"
          aria-label="Habit week"
          className="grid"
          style={{ gridTemplateColumns: COLUMNS }}
        >
          {/* day header row */}
          <div className="sticky top-0 z-20 border-b border-r border-line bg-page" />
          {days.map((date) => {
            const isToday = date === todayISO;
            return (
              <div
                key={date}
                role="columnheader"
                className={`sticky top-0 z-10 flex flex-col items-center justify-center border-b border-r border-line py-1.5 ${
                  isToday ? "bg-accent text-white" : "bg-page"
                }`}
              >
                <span
                  className={`text-[10.5px] uppercase tracking-[0.06em] ${
                    isToday ? "text-white/85" : "text-muted"
                  }`}
                >
                  {weekdayShort(date)}
                </span>
                <span
                  className={`tabular text-[13.5px] ${
                    isToday ? "font-bold text-white" : "font-medium text-ink-soft"
                  }`}
                >
                  {dayOfMonth(date)}
                </span>
              </div>
            );
          })}

          {/* habit rows */}
          {habits.map((habit) => (
            <div key={habit.id} className="contents">
              <div className="flex min-w-0 items-center gap-1.5 border-b border-r border-line bg-surface px-2">
                <HabitBadge imagePath={habit.image_path} color={habit.color} size={28} />
                <span className="min-w-0">
                  <span
                    className="block truncate text-[13px] font-medium leading-tight text-ink"
                    title={habit.name}
                  >
                    {habit.name}
                  </span>
                  {subtitles[habit.id] && (
                    <span className="tabular block truncate text-[11.5px] leading-tight text-muted">
                      {subtitles[habit.id]}
                    </span>
                  )}
                </span>
              </div>
              {days.map((date) => (
                <HabitCell
                  key={date}
                  habit={habit}
                  subtasks={subtasksByHabit[habit.id] ?? []}
                  date={date}
                  entry={entryMap[habit.id]?.[date]}
                  mode="compact"
                  isToday={date === todayISO}
                  isFuture={date > todayISO}
                  isWeekend={isWeekend(date)}
                  offDay={isOffDay(habit, date)}
                  weekResult={null}
                  onOpen={onOpenCell}
                  onActivate={onActivate}
                  showCorner={false}
                />
              ))}
            </div>
          ))}

          {/* daily total for the seven days, at a fixed height */}
          <div
            className="flex items-end border-r border-line bg-surface px-2 pb-2.5"
            style={{ height: CHART_HEIGHT }}
          >
            <p className="text-[11px] font-semibold uppercase leading-tight tracking-[0.08em] text-muted">
              Day total
            </p>
          </div>
          <div className="overflow-hidden bg-surface" style={{ gridColumn: "span 7" }}>
            <DayTotalChart days={days} totals={totals} todayISO={todayISO} height={CHART_HEIGHT} />
          </div>
        </div>
      </div>

      {/* Outside the swipe area, so a drag inside the sheet never turns the page. */}
      {quick && quickHabit && (
        <QuickSheet
          key={`${quick.habitId}|${quick.date}`}
          habit={quickHabit}
          date={quick.date}
          entry={entryMap[quick.habitId]?.[quick.date]}
          subtasks={subtasksByHabit[quick.habitId] ?? []}
          onQuick={onQuick}
          onOpen={onOpenCell}
          onClose={closeQuick}
        />
      )}
    </>
  );
}
```

At 390 px each day column is (390 − 100) / 7 ≈ 41 px; at 412 px it is ≈ 45 px. The Sunday week pill is not passed (`weekResult={null}`), and there is no chart resize handle.

- [ ] **Step 9: Put the week pages into `HabitTracker`**

In `src/components/HabitTracker.tsx`:

Replace:
```tsx
import { CalendarHeader } from "@/components/calendar/CalendarHeader";
```
With:
```tsx
import { CalendarHeader } from "@/components/calendar/CalendarHeader";
import { WeekGrid } from "@/components/calendar/WeekGrid";
```

Replace:
```tsx
  formatWeekRange,
  monthDays,
  monthStart,
  startOfMonth,
```
With:
```tsx
  formatWeekRange,
  formatWeekShort,
  monthDays,
  monthStart,
  shiftWeek,
  startOfMonth,
```

Replace:
```tsx
  const stepDay = useCallback(
    (delta: -1 | 1) => setDayISO((current) => addDays(current, delta)),
    [],
  );
```
With:
```tsx
  const stepDay = useCallback(
    (delta: -1 | 1) => setDayISO((current) => addDays(current, delta)),
    [],
  );
  // One week back or forward: Weekly's arrows, and the phone's week pages.
  const stepWeek = useCallback(
    (delta: -1 | 1) => setWeekStartISO((current) => shiftWeek(current, delta)),
    [],
  );
```

Replace:
```tsx
  const isWeekly = view === "weekly";
```
With:
```tsx
  const isWeekly = view === "weekly";
  // Weekly, and the Grid's week pages on phones, step a week at a time.
  const weekPaged = isWeekly || (isPhone && view === "grid");
```

Replace:
```tsx
        : isWeekly
          ? formatWeekRange(weekStartISO)
          : formatMonth(anchorYear, anchorMonth);
```
With:
```tsx
        : weekPaged
          ? (isPhone ? formatWeekShort : formatWeekRange)(weekStartISO)
          : formatMonth(anchorYear, anchorMonth);
```

Replace:
```tsx
    if (isWeekly) {
      setWeekStartISO((current) => addDays(current, delta * 7));
      return;
    }
```
With:
```tsx
    if (weekPaged) {
      stepWeek(delta);
      return;
    }
```

Replace:
```tsx
    if (view === "grid") goToDate(now, "center");
    else setAnchor(startOfMonth(now));
```
With:
```tsx
    if (view === "grid" && !isPhone) goToDate(now, "center");
    else setAnchor(startOfMonth(now));
```

`goToToday` already sets `weekStartISO` to `weekStart(now)`, so **Today** on a week page returns to the week holding today.

Replace:
```tsx
        prevLabel={isDayView ? "Previous day" : isWeekly ? "Previous week" : "Previous month"}
        nextLabel={isDayView ? "Next day" : isWeekly ? "Next week" : "Next month"}
```
With:
```tsx
        prevLabel={isDayView ? "Previous day" : weekPaged ? "Previous week" : "Previous month"}
        nextLabel={isDayView ? "Next day" : weekPaged ? "Next week" : "Next month"}
```

Replace:
```tsx
  // Land on today each time the grid opens with something to show. It remounts
  // at scrollLeft 0 whenever you come back to it from another tab.
  const didInitialScroll = useRef(false);
  useEffect(() => {
    if (view !== "grid") {
      didInitialScroll.current = false;
      return;
    }
    if (didInitialScroll.current || data.loading || data.habits.length === 0) return;
    didInitialScroll.current = true;
    requestAnimationFrame(() => gridApi.current?.scrollToDate(today(), "auto", "center"));
  }, [view, data.loading, data.habits.length]);
```
With:
```tsx
  // Land on today each time the grid opens with something to show. It remounts
  // at scrollLeft 0 whenever you come back to it from another tab, or from the
  // phone's week pages when the window widens.
  const didInitialScroll = useRef(false);
  useEffect(() => {
    if (view !== "grid" || isPhone) {
      didInitialScroll.current = false;
      return;
    }
    if (didInitialScroll.current || data.loading || data.habits.length === 0) return;
    didInitialScroll.current = true;
    requestAnimationFrame(() => gridApi.current?.scrollToDate(today(), "auto", "center"));
  }, [view, isPhone, data.loading, data.habits.length]);
```

Replace:
```tsx
        ) : view === "grid" ? (
          <CalendarGrid
```
With:
```tsx
        ) : view === "grid" && isPhone ? (
          <WeekGrid
            habits={data.habits}
            weekStartISO={weekStartISO}
            entryMap={data.entryMap}
            subtasksByHabit={data.subtasksByHabit}
            onOpenCell={openCell}
            onQuick={handleQuick}
            onStepWeek={stepWeek}
          />
        ) : view === "grid" ? (
          <CalendarGrid
```

The week pages need no range loading: `useHabitData` loads every entry at start, and `loadRange` only refreshes.

- [ ] **Step 10: Run the checks**

Run: `npx tsc --noEmit`
Expected: no output, exit code 0.

Run: `npm run lint`
Expected: the output ends with `✔ No ESLint warnings or errors`.

Run: `npm test`
Expected: `Test Files  16 passed (16)`.

- [ ] **Step 11: Write the Task 4 check**

Create `/tmp/claude-1000/hj-walk/m4.mjs`:

```js
import { open } from "./lib.mjs";
import { IPHONE, PIXEL, buzzes, longPress, openPhone, overflowX, recordBuzz, swipe } from "./phone.mjs";

let { browser, page } = await openPhone(IPHONE);
await recordBuzz(page);
await page.getByRole("navigation", { name: "Views" }).getByRole("tab", { name: "Grid" }).click();
const week = page.getByRole("grid", { name: "Habit week" });
await week.waitFor();
const period = () => page.locator("header h2").innerText();
// The cells name their day the way the app does: "Thursday, December 17".
const todayLong = await page.evaluate(() =>
  new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }),
);
const cell = (habit) => page.getByRole("button", { name: new RegExp(`^${habit}, ${todayLong}\\.`) });

console.log("week", await period());
console.log("columns", JSON.stringify((await week.getByRole("columnheader").allInnerTexts()).map((t) => t.replace(/\s+/g, " "))));
console.log("overflow px", await overflowX(page));
console.log("corner buttons", await page.locator('button[title="Open entry"]').count());
console.log("resize handles", await page.getByRole("separator", { name: "Drag to resize the chart" }).count());

// Swipes that start on the cells themselves.
const box = await week.boundingBox();
const y = box.y + 140;
await swipe(page, { x: box.x + box.width - 20, y }, { x: box.x + 140, y: y + 6 });
console.log("after left swipe", await period());
await swipe(page, { x: box.x + box.width - 20, y }, { x: box.x + 140, y: y + 6 });
console.log("after second left swipe", await period());
await page.getByRole("button", { name: "Today", exact: true }).click();
console.log("after Today", await period());
await swipe(page, { x: box.x + 140, y }, { x: box.x + box.width - 20, y: y + 6 });
console.log("after right swipe", await period());
await page.getByRole("button", { name: "Next week" }).click();
console.log("after ›", await period());
console.log("toasts after swipes", await page.getByRole("button", { name: "Undo" }).count());

// One tap ticks a plain habit; Undo puts it back.
const before = await cell("Meditation").getAttribute("aria-pressed");
await cell("Meditation").click();
const undo = page.getByRole("button", { name: "Undo" });
await undo.waitFor();
console.log("tick flipped", (await cell("Meditation").getAttribute("aria-pressed")) !== before);
await undo.click();
await page.waitForTimeout(300);
console.log("Undo restored", (await cell("Meditation").getAttribute("aria-pressed")) === before);

// Gym (splits) and DSA (an amount) open the quick sheet.
await cell("Gym").click();
const gym = page.getByRole("dialog", { name: "Gym" });
console.log("Gym chips", JSON.stringify(await gym.getByRole("checkbox").allInnerTexts()));
console.log("chip height", (await gym.getByRole("checkbox", { name: "Legs" }).boundingBox()).height);
await gym.getByRole("checkbox", { name: "Legs" }).click();
await page.getByRole("button", { name: "Undo" }).last().click();
await gym.getByRole("button", { name: "Close" }).click();
await cell("DSA").click();
const dsa = page.getByRole("dialog", { name: "DSA" });
console.log("DSA field font", await dsa.getByLabel("DSA amount").evaluate((el) => getComputedStyle(el).fontSize));
await dsa.getByRole("button", { name: "Open entry" }).click();
console.log("entry from sheet", await page.getByRole("button", { name: "Close entry" }).isVisible());
await page.getByRole("button", { name: "Close entry" }).click();
console.log("buzz", await buzzes(page));

// A long-press on Read (an amount, so a tap would open the sheet) opens the full entry.
const read = await cell("Read").boundingBox();
await longPress(page, { x: read.x + read.width / 2, y: read.y + read.height / 2 });
console.log("long-press opens the entry", await page.getByRole("button", { name: "Close entry" }).isVisible());
await browser.close();

// Pixel 7 width.
({ browser, page } = await openPhone(PIXEL));
await page.getByRole("navigation", { name: "Views" }).getByRole("tab", { name: "Grid" }).click();
await page.getByRole("grid", { name: "Habit week" }).waitFor();
console.log("overflow px at 412", await overflowX(page));
await browser.close();

// Desktop at 1280 px: the month grid as on main.
({ browser, page } = await open(1280, 800));
await page.getByRole("tab", { name: "Grid" }).click();
console.log("desktop month grid", await page.getByRole("grid", { name: "Habit calendar" }).isVisible());
console.log("desktop week grid", await page.getByRole("grid", { name: "Habit week" }).count());
console.log("desktop corner buttons", (await page.locator('button[title="Open entry"]').count()) > 0);
console.log("desktop resize handles", await page.getByRole("separator", { name: "Drag to resize the chart" }).count());
await browser.close();
```

- [ ] **Step 12: Start the demo-mode dev server**

Run in the background (it keeps running):
```bash
cd /home/kirito/habit-journal && NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100 > /tmp/claude-1000/hj-walk/dev.log 2>&1
```

Then wait for it:
```bash
curl -s -o /dev/null --retry 60 --retry-connrefused --retry-delay 1 --max-time 180 -w "%{http_code}\n" http://localhost:3100
```
Expected: `200`

- [ ] **Step 13: Run the phone check**

Run: `cd /tmp/claude-1000/hj-walk && node m4.mjs`
Expected (on Thu 17 Dec 2026):
```
week Dec 14 – 20
columns ["MON 14","TUE 15","WED 16","THU 17","FRI 18","SAT 19","SUN 20"]
overflow px 0
corner buttons 0
resize handles 0
after left swipe Dec 21 – 27
after second left swipe Dec 28 – Jan 3
after Today Dec 14 – 20
after right swipe Dec 7 – 13
after › Dec 14 – 20
toasts after swipes 0
tick flipped true
Undo restored true
Gym chips ["Chest","Back","Legs","Shoulders"]
chip height 44
DSA field font 16px
entry from sheet true
buzz [12,12]
long-press opens the entry true
overflow px at 412 0
desktop month grid true
desktop week grid 0
desktop corner buttons true
desktop resize handles 2
```

`buzz` is `[12,12]`: one for the Meditation tick and one for the Legs chip. Swipes, Undo and opening sheets do not buzz.

- [ ] **Step 14: Stop the dev server**

Run: `pkill -f "next dev -p 3100"`
Expected: no output.

- [ ] **Step 15: Commit**

Run: `git status --short`
Expected: exactly these seven paths: `src/components/HabitTracker.tsx`, `src/components/calendar/HabitCell.tsx`, `src/components/calendar/QuickSheet.tsx`, `src/components/calendar/WeekGrid.tsx`, `src/components/entries/QuickControls.tsx`, `src/lib/dates.test.ts`, `src/lib/dates.ts`.

```bash
git add src/lib/dates.ts src/lib/dates.test.ts src/components/calendar/HabitCell.tsx src/components/entries/QuickControls.tsx src/components/calendar/QuickSheet.tsx src/components/calendar/WeekGrid.tsx src/components/HabitTracker.tsx
git commit -F - <<'EOF'
Show the Grid as week pages on phones, with a quick sheet

Below 768 px the Grid is one Monday–Sunday week: seven day columns fill
the screen beside a 100 px habit column, and a swipe or the header
arrows turn the page. A tap ticks a plain habit; Gym, DSA and other
habits with splits or an amount open a short bottom sheet with the same
chips and amount as the desktop popover; a long-press opens the entry.
The day-total chart sits below at 120 px.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
EOF
```

---

## Part b: Entry sheet, rest timer, Lifts, polish + walkthrough

Tasks 5–8 build on the phone shell from Tasks 1–4. Task 5 turns the entry dialog into a full-height sheet on phones and makes set rows thumb-sized. Task 6 adds the rest timer: pure maths with tests, a persisted store, a pill that floats above the tab bar, and auto-start on ✓. Task 7 gives Lifts a phone layout with an exercise sheet and stacked rows. Task 8 fits Weekly, Journal, Consistency and Manage habits on a 390 px screen, adds the README "Phone" section, and runs the full phone and desktop walkthrough. Every task keeps the desktop (≥ 768 px) rendering identical to `main`: phone-only classes sit behind `isPhone` or behind a `md:` reset to the old value.

Browser checks use one shared helper file, `/tmp/claude-1000/hj-walk/mobile-lib.mjs`, created in Task 5 and imported by the checks in Tasks 6–8. It lives outside the repo and is never committed.

---

### Task 5: Full-height entry sheet and bigger set controls

**Files:**
- Modify: `src/components/ui/Modal.tsx` (docstring + signature at lines 8–22, the JSX at lines 69–88)
- Modify: `src/components/ui/Button.tsx:6` and `:19-22` (new size `lg`)
- Modify: `src/components/entries/EntryDialog.tsx` (imports, line 65, lines 281–544)
- Modify: `src/components/entries/WorkoutLog.tsx` (imports, `fieldClass`, `WorkoutLog`, `ExerciseCard`, `SetRow`, `StepButton`)
- Create (outside the repo): `/tmp/claude-1000/hj-walk/mobile-lib.mjs`, `/tmp/claude-1000/hj-walk/check-t5.mjs`

**Interfaces:**
- Consumes:
  - `useIsPhone(): boolean` from `@/lib/hooks/useIsPhone` (Task 1).
  - The `pt-safe` / `pb-safe` utilities and the phone rule `@media (max-width: 767px) { input, select, textarea { font-size: 16px; } }` in `src/app/globals.css` (Task 1).
- Produces:
  - `export type ModalVariant = "drawer" | "full";` and `Modal({ open, onClose, labelledBy, variant = "drawer", children }: { open: boolean; onClose: () => void; labelledBy: string; variant?: ModalVariant; children: React.ReactNode })`. `"full"` is a full-height sheet below 768 px whose children own the scrolling; from 768 px it renders exactly like `"drawer"`.
  - `Button` gains `size="lg"` = `h-11 px-4 text-[15px]` (the 44 px phone size). Task 8 uses `variant="full"` and `size="lg"` in `HabitManager`.
  - On phones the entry sheet footer is exactly 56 px tall (`h-14`, border included), above `pb-safe`. Task 6 places the rest-timer pill at `TAB_BAR_HEIGHT + 8` px above the safe area, which clears this footer by 8 px.
  - `WorkoutLog` reads `useIsPhone()` once and passes `phone: boolean` to `ExerciseCard`, `SetRow` and `StepButton`. Task 6 edits the ✓ `onClick` inside `SetRow`.
  - `mobile-lib.mjs` exports `BASE, failures, pause, rec, finish, shot, open, goTab, headerText, openGymEntry, swipe, longPress, swipeSpot, noSideScroll, inputsAtLeast16` (signatures in Step 7).

- [ ] **Step 1: Give `Modal` a `variant` prop**

In `src/components/ui/Modal.tsx`, replace:

```tsx
/**
 * A side drawer on desktop, a bottom sheet on mobile. Traps focus, restores it
 * on close, and closes on Escape or backdrop click.
 */
export function Modal({
  open,
  onClose,
  labelledBy,
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  children: React.ReactNode;
}) {
```

with:

```tsx
export type ModalVariant = "drawer" | "full";

// "drawer" is a bottom sheet below 640 px and a side drawer from 640 px.
// "full" is a full-height sheet below 768 px (a phone) and the same side
// drawer from 768 px. Its children own the scrolling: a header and a footer
// that stay put around a body that scrolls.
const LAYOUT: Record<ModalVariant, { frame: string; panel: string }> = {
  drawer: {
    frame: "fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end",
    panel:
      "anim-rise relative flex max-h-[92vh] w-full flex-col overflow-y-auto rounded-t-md border border-line bg-surface shadow-[0_-4px_24px_rgba(38,35,31,0.1)] sm:anim-slide sm:max-h-none sm:h-full sm:w-[460px] sm:rounded-none sm:border-y-0 sm:border-r-0 sm:shadow-[-4px_0_24px_rgba(38,35,31,0.08)] quiet-scroll",
  },
  full: {
    frame: "fixed inset-0 z-50 flex items-stretch justify-center md:justify-end",
    panel:
      "anim-rise relative flex h-[100dvh] w-full flex-col overflow-hidden bg-surface md:anim-slide md:h-full md:w-[460px] md:overflow-y-auto md:border-l md:border-line md:shadow-[-4px_0_24px_rgba(38,35,31,0.08)] quiet-scroll",
  },
};

/**
 * A side drawer on desktop and a bottom sheet on a narrow screen; with
 * `variant="full"`, a full-height sheet on a phone. Traps focus, restores it
 * on close, and closes on Escape or backdrop click.
 */
export function Modal({
  open,
  onClose,
  labelledBy,
  variant = "drawer",
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  variant?: ModalVariant;
  children: React.ReactNode;
}) {
```

Then replace:

```tsx
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end">
```

with:

```tsx
  if (!open) return null;

  const layout = LAYOUT[variant];
  return (
    <div className={layout.frame}>
```

Then replace:

```tsx
        aria-labelledby={labelledBy}
        className="anim-rise relative flex max-h-[92vh] w-full flex-col overflow-y-auto rounded-t-md border border-line bg-surface shadow-[0_-4px_24px_rgba(38,35,31,0.1)] sm:anim-slide sm:max-h-none sm:h-full sm:w-[460px] sm:rounded-none sm:border-y-0 sm:border-r-0 sm:shadow-[-4px_0_24px_rgba(38,35,31,0.08)] quiet-scroll"
```

with:

```tsx
        aria-labelledby={labelledBy}
        className={layout.panel}
```

The `drawer` strings are the old ones, character for character, so every existing caller renders as before.

- [ ] **Step 2: Add the 44 px `lg` button size**

In `src/components/ui/Button.tsx`, replace:

```tsx
type Size = "sm" | "md";
```

with:

```tsx
type Size = "sm" | "md" | "lg";
```

and replace:

```tsx
  md: "h-9 px-3.5 text-[14.5px]",
};
```

with:

```tsx
  md: "h-9 px-3.5 text-[14.5px]",
  // A phone's 44 px touch target.
  lg: "h-11 px-4 text-[15px]",
};
```

- [ ] **Step 3: Lay the entry dialog out as a phone sheet**

In `src/components/entries/EntryDialog.tsx`:

Replace:

```tsx
import { formatLongDate, type ISODate } from "@/lib/dates";
```

with:

```tsx
import { formatLongDate, type ISODate } from "@/lib/dates";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
```

Replace:

```tsx
  const { notify } = useToast();
  const titleId = useId();
```

with:

```tsx
  const { notify } = useToast();
  const isPhone = useIsPhone();
  const titleId = useId();
```

Replace:

```tsx
    <Modal open onClose={close} labelledBy={titleId}>
      <div
        className="flex min-h-full flex-col"
```

with:

```tsx
    <Modal open onClose={close} labelledBy={titleId} variant={isPhone ? "full" : "drawer"}>
      {/* On a phone the sheet is the screen: the header and the footer stay put
          inside the safe areas, and only the body scrolls. */}
      <div
        className={isPhone ? "flex min-h-0 flex-1 flex-col pt-safe pb-safe" : "flex min-h-full flex-col"}
```

Replace:

```tsx
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2
```

with:

```tsx
        <div
          className={`flex shrink-0 items-start justify-between gap-3 border-b border-line py-4 ${
            isPhone ? "px-4" : "px-5"
          }`}
        >
          <div>
            <h2
```

Replace:

```tsx
            aria-label="Close entry"
            className="-mr-1.5 flex h-8 w-8 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
```

with:

```tsx
            aria-label="Close entry"
            className={`flex items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink ${
              isPhone ? "-mr-3 h-11 w-11" : "-mr-1.5 h-8 w-8"
            }`}
```

Replace:

```tsx
        <div className="flex-1 space-y-6 px-5 py-5">
```

with:

```tsx
        <div
          className={
            isPhone
              ? "quiet-scroll min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 py-5"
              : "flex-1 space-y-6 px-5 py-5"
          }
        >
```

Replace the footer:

```tsx
        <div className="sticky bottom-0 flex items-center gap-2 border-t border-line bg-surface px-5 py-3.5">
          <Button
            variant="primary"
            onClick={() => void handleSave()}
            disabled={busy}
            style={{ backgroundColor: color }}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
          <Button variant="secondary" onClick={close} disabled={saving}>
            Close
          </Button>
          {entry && (
            <Button
              variant="danger"
              className="ml-auto"
              onClick={() => void handleDelete()}
              disabled={busy}
            >
              Delete entry
            </Button>
          )}
        </div>
```

with:

```tsx
        {/* 56 px on a phone, so the rest-timer pill clears it. */}
        <div
          className={
            isPhone
              ? "flex h-14 shrink-0 items-center gap-2 border-t border-line bg-surface px-4"
              : "sticky bottom-0 flex items-center gap-2 border-t border-line bg-surface px-5 py-3.5"
          }
        >
          <Button
            variant="primary"
            size={isPhone ? "lg" : "md"}
            onClick={() => void handleSave()}
            disabled={busy}
            style={{ backgroundColor: color }}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
          <Button variant="secondary" size={isPhone ? "lg" : "md"} onClick={close} disabled={saving}>
            Close
          </Button>
          {entry && (
            <Button
              variant="danger"
              size={isPhone ? "lg" : "md"}
              className="ml-auto"
              onClick={() => void handleDelete()}
              disabled={busy}
            >
              Delete entry
            </Button>
          )}
        </div>
```

Why the phone footer is not `sticky`: the panel no longer scrolls on a phone (`overflow-hidden`), the body does. A plain flex child at the bottom of a `100dvh` column stays put. The "Log exercises ›" focus scroll keeps working, because `scrollIntoView` scrolls the nearest scrolling ancestor, which is now the body.

- [ ] **Step 4: Make the set rows thumb-sized on phones**

In `src/components/entries/WorkoutLog.tsx`:

Replace:

```tsx
import { formatShortDate, type ISODate } from "@/lib/dates";
```

with:

```tsx
import { formatShortDate, type ISODate } from "@/lib/dates";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
```

Replace:

```tsx
const fieldClass =
  "tabular h-8 min-w-0 shrink-0 rounded-xs border bg-surface px-1 text-center text-[14.5px] text-ink placeholder:text-muted/60 transition-colors duration-150 focus:border-accent";
```

with:

```tsx
const fieldClass =
  "tabular h-8 min-w-0 shrink-0 rounded-xs border bg-surface px-1 text-center text-[14.5px] text-ink placeholder:text-muted/60 transition-colors duration-150 focus:border-accent";

/** Phone set fields: 44 px tall, 16 px text, sharing the row's spare width. */
const phoneFieldClass =
  "tabular h-11 min-w-0 rounded-xs border bg-surface px-1 text-center text-[16px] text-ink placeholder:text-muted/60 transition-colors duration-150 focus:border-accent";
```

In `WorkoutLog`, replace:

```tsx
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises]);
```

with:

```tsx
  const phone = useIsPhone();
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises]);
```

Replace:

```tsx
                color={color}
                onChange={(next) => replaceBlock(block.key, next)}
```

with:

```tsx
                color={color}
                phone={phone}
                onChange={(next) => replaceBlock(block.key, next)}
```

In `ExerciseCard`, replace:

```tsx
function ExerciseCard({
  block,
  name,
  date,
  history,
  color,
  onChange,
}: {
  block: DraftBlock;
  name: string;
  date: ISODate;
  history: HabitEntry[];
  color: string;
```

with:

```tsx
function ExerciseCard({
  block,
  name,
  date,
  history,
  color,
  phone,
  onChange,
}: {
  block: DraftBlock;
  name: string;
  date: ISODate;
  history: HabitEntry[];
  color: string;
  phone: boolean;
```

Replace:

```tsx
            color={color}
            onChange={(next) => updateSet(index, next)}
```

with:

```tsx
            color={color}
            phone={phone}
            onChange={(next) => updateSet(index, next)}
```

Replace:

```tsx
      <Button
        variant="ghost"
        size="sm"
        className="mt-1.5 -ml-1"
```

with:

```tsx
      <Button
        variant="ghost"
        size={phone ? "lg" : "sm"}
        className="mt-1.5 -ml-1"
```

Replace the two functions `SetRow` and `StepButton` (from `function SetRow({` down to the closing `}` of `StepButton`, just above the `AddExercise` docstring) with:

```tsx
function SetRow({
  index,
  set,
  record,
  color,
  phone,
  onChange,
  onRemove,
}: {
  index: number;
  set: DraftSet;
  record: boolean;
  color: string;
  /** 44 px controls and fields that share the spare width, so a row fits 390 px. */
  phone: boolean;
  onChange: (next: DraftSet) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  // Logged, but out of range: the save would drop it, so say so.
  const invalid = set.confirmed && draftSetValue(set) === null;
  const border = invalid ? "border-danger" : "border-line-strong";
  const weightHint = set.hint ? (set.hint.weight === null ? "BW" : formatKg(set.hint.weight)) : "kg";

  return (
    <li
      className="flex items-center gap-1"
      title={invalid ? "Not saved: reps must be 1–999 and weight 0–1000 kg." : undefined}
    >
      <span className="tabular w-4 shrink-0 text-right text-[12.5px] text-muted">{n}</span>
      <StepButton
        label={`Set ${n}: ${WEIGHT_STEP} kg less`}
        phone={phone}
        onClick={() => onChange(stepWeight(set, -WEIGHT_STEP))}
      >
        <MinusIcon className="h-[14px] w-[14px]" />
      </StepButton>
      <input
        value={set.weight}
        inputMode="decimal"
        placeholder={weightHint}
        aria-label={`Set ${n} weight in kg`}
        onChange={(event) => onChange(editSet(set, "weight", event.target.value))}
        className={phone ? `${phoneFieldClass} ${border} flex-[3]` : `${fieldClass} ${border} w-14`}
      />
      <StepButton
        label={`Set ${n}: ${WEIGHT_STEP} kg more`}
        phone={phone}
        onClick={() => onChange(stepWeight(set, WEIGHT_STEP))}
      >
        <PlusIcon className="h-[14px] w-[14px]" />
      </StepButton>
      <span className="text-[13px] text-muted" aria-hidden="true">
        ×
      </span>
      <input
        value={set.reps}
        inputMode="numeric"
        placeholder={set.hint ? String(set.hint.reps) : "reps"}
        aria-label={`Set ${n} reps`}
        onChange={(event) => onChange(editSet(set, "reps", event.target.value))}
        className={phone ? `${phoneFieldClass} ${border} flex-[2]` : `${fieldClass} ${border} w-12`}
      />
      <button
        type="button"
        aria-pressed={set.confirmed}
        aria-label={set.confirmed ? `Set ${n} logged` : `Log set ${n}`}
        title={set.confirmed ? "Logged. Tap to leave it out." : "Log this set"}
        onClick={() => onChange(set.confirmed ? { ...set, confirmed: false } : confirmSet(set))}
        className={`flex shrink-0 items-center justify-center rounded-xs border transition-colors duration-150 ${
          phone ? "h-11 w-11" : "h-8 w-8"
        }`}
        style={
          set.confirmed
            ? { borderColor: color, backgroundColor: color, color: "#fff" }
            : { borderColor: "var(--color-line-strong)", color: "var(--color-muted)" }
        }
      >
        <CheckIcon className="h-[15px] w-[15px]" />
      </button>
      <span
        className={`flex shrink-0 items-center gap-0.5 text-[12px] font-semibold ${
          phone ? "w-4" : "w-9"
        }`}
        style={{ color }}
      >
        {record && (
          <>
            <StarIcon className="h-[13px] w-[13px]" />
            {/* A phone row has room for the star only. */}
            <span className={phone ? "sr-only" : undefined}>PR</span>
          </>
        )}
      </span>
      <button
        type="button"
        aria-label={`Remove set ${n}`}
        title={`Remove set ${n}`}
        onClick={onRemove}
        className={`flex w-7 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-danger ${
          phone ? "h-11" : "h-8"
        }`}
      >
        <CloseIcon className="h-[15px] w-[15px]" />
      </button>
    </li>
  );
}

function StepButton({
  label,
  phone,
  onClick,
  children,
}: {
  label: string;
  phone: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`flex shrink-0 items-center justify-center rounded-xs border border-line-strong text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink ${
        phone ? "h-11 w-11" : "h-8 w-7"
      }`}
    >
      {children}
    </button>
  );
}
```

Dry run of the row width at 390 px. The body has `px-4` (16 px each side), so it is 358 px wide. The card has a 1 px border and `px-3`, so a row gets 358 − 2 − 24 = 332 px.

| Part | Width (px) |
|---|---|
| set number `w-4` | 16 |
| − and + (`w-11` each) | 88 |
| × | 7 |
| ✓ `w-11` | 44 |
| ★ `w-4` | 16 |
| remove `w-7` | 28 |
| 8 gaps of `gap-1` | 32 |
| **fixed total** | **231** |

That leaves 332 − 231 = 101 px. `flex-[3]` and `flex-[2]` split it into a 60 px weight field ("122.5" fits at 16 px) and a 40 px reps field ("15" fits). At 412 px the fields get 74 px and 49 px. On desktop every class string is the old one, in a different order, so the CSS is the same.

- [ ] **Step 5: Run the checks**

Run: `npx tsc --noEmit && npm run lint && npm test`
Expected: no type errors, `✔ No ESLint warnings or errors`, and every Vitest file passes (Task 5 adds no tests).

- [ ] **Step 6: Start the dev server in demo mode**

Run this in the background (skip it if a demo-mode server from an earlier task still listens on 3100):

```bash
cd /home/kirito/habit-journal && NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100 > /tmp/claude-1000/hj-walk/dev.log 2>&1
```

Then wait for it:

```bash
curl --retry 60 --retry-connrefused --retry-delay 1 -s -o /dev/null -w "%{http_code}\n" http://localhost:3100
```

Expected: `200`.

- [ ] **Step 7: Write the shared browser helpers**

Create `/tmp/claude-1000/hj-walk/mobile-lib.mjs` (playwright-core 1.57.0 is already installed in that folder):

```js
// Shared helpers for the mobile-website browser checks. Demo mode only:
// the dev server must run with empty Supabase variables.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

export const BASE = "http://localhost:3100";
export const failures = [];
export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function rec(id, ok, note = "") {
  if (!ok) failures.push(id);
  console.log(`${ok ? "PASS" : "FAIL"} ${id}${note ? ` :: ${note}` : ""}`);
}

/** Closes the browser, prints the verdict, exits 1 when any check failed. */
export async function finish(browser) {
  await browser.close();
  console.log(failures.length === 0 ? "ALL PASS" : `FAILED: ${failures.join(" | ")}`);
  process.exit(failures.length === 0 ? 0 : 1);
}

const SHOTS = "/tmp/claude-1000/hj-walk/shots";
export async function shot(page, name) {
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/**
 * A signed-in page with the demo data loaded. `phone: true` emulates a touch
 * phone. Every navigator.vibrate call is recorded in window.__buzz.
 */
export async function open({ width = 390, height = 844, phone = true } = {}) {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width, height },
    ...(phone ? { hasTouch: true, isMobile: true, deviceScaleFactor: width === 412 ? 2.625 : 3 } : {}),
  });
  await context.addInitScript(() => {
    window.__buzz = [];
    navigator.vibrate = (pattern) => {
      window.__buzz.push(pattern);
      return true;
    };
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => rec("no page errors", false, error.message));
  await page.goto(BASE);
  await page.getByLabel("Email").waitFor({ timeout: 30000 });
  // A walkthrough account must never reach the real Supabase project.
  if (!(await page.getByText(/Supabase isn.t configured/).isVisible())) {
    console.log("ABORT: the dev server is not in demo mode.");
    await browser.close();
    process.exit(2);
  }
  await page.getByRole("button", { name: "Create one" }).click();
  await page.getByLabel("Email").fill("walk@example.com");
  await page.getByLabel("Password").fill("walkpass1");
  await page.getByRole("button", { name: "Create account" }).click();
  const seed = page.getByRole("button", { name: "Load demo data" });
  await seed.click({ timeout: 20000 });
  await seed.waitFor({ state: "detached", timeout: 30000 });
  await pause(800);
  const cdp = await context.newCDPSession(page);
  return { browser, context, page, cdp };
}

/** Clicks a view in the tab bar (phone) or the view tabs (desktop) by its text. */
export async function goTab(page, name) {
  await page.getByRole("tablist").last().getByText(name, { exact: true }).click();
  await pause(500);
}

export const headerText = async (page) =>
  (await page.locator("header").first().innerText()).replace(/\s+/g, " ");

/** Today → the Gym entry, with a "Log set 1" button ready to tap. Returns the dialog. */
export async function openGymEntry(page) {
  await goTab(page, "Today");
  await page.getByRole("button", { name: "Gym", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await sheet.waitFor();
  const log = sheet.getByRole("button", { name: "Log set 1", exact: true });
  if ((await log.count()) === 0) {
    // Tick a split so its last session is copied in, or reopen a logged set.
    const unticked = sheet.getByRole("checkbox", { checked: false });
    if ((await unticked.count()) > 0) await unticked.first().click();
    else await sheet.getByRole("button", { name: "Set 1 logged", exact: true }).first().click();
    await pause(300);
  }
  return sheet;
}

const touchAt = (cdp, type, point) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [point] : [] });

/** One finger from (x, y) to (x + dx, y + dy) in `ms`, then lift. */
export async function swipe(cdp, { x, y, dx, dy = 0, ms = 240 }) {
  const steps = 8;
  await touchAt(cdp, "touchStart", { x, y });
  for (let i = 1; i <= steps; i += 1) {
    await pause(ms / steps);
    await touchAt(cdp, "touchMove", { x: x + (dx * i) / steps, y: y + (dy * i) / steps });
  }
  await touchAt(cdp, "touchEnd");
  await pause(350);
}

/** Press the middle of `locator` for 700 ms, then lift. */
export async function longPress(cdp, locator) {
  const box = await locator.boundingBox();
  await touchAt(cdp, "touchStart", { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await pause(700);
  await touchAt(cdp, "touchEnd");
  await pause(400);
}

/** A point inside <main>, 120 px clear of each side, that is not on a control. */
export function swipeSpot(page) {
  return page.evaluate(() => {
    const main = document.querySelector("main").getBoundingClientRect();
    const controls = "button, a, input, textarea, select, [role=checkbox], [role=switch], [data-no-swipe]";
    for (let y = main.top + 8; y < main.bottom - 8; y += 10) {
      for (let x = main.left + 120; x <= main.right - 120; x += 10) {
        const el = document.elementFromPoint(x, y);
        if (el && el.closest("main") && !el.closest(controls)) return { x, y };
      }
    }
    return null;
  });
}

/** The page, and every sideways-scrollable box in <main>, fits the viewport. */
export async function noSideScroll(page, where) {
  const wide = await page.evaluate(() => {
    const out = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > window.innerWidth) out.push(`page ${doc.scrollWidth}>${window.innerWidth}`);
    for (const el of document.querySelectorAll("main *")) {
      const { overflowX } = getComputedStyle(el);
      if ((overflowX === "auto" || overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1) {
        out.push(`${el.tagName.toLowerCase()} ${el.scrollWidth}>${el.clientWidth}`);
      }
    }
    return out;
  });
  rec(`${where}: no sideways scroll`, wide.length === 0, wide.join("; "));
}

/** Every visible input, select and textarea renders at 16 px or more. */
export async function inputsAtLeast16(page, where) {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("input, select, textarea")]
      .filter((el) => el.type !== "file" && el.type !== "hidden" && el.offsetParent !== null)
      .filter((el) => !el.classList.contains("sr-only"))
      .map((el) => [el.getAttribute("aria-label") || el.placeholder || el.tagName, getComputedStyle(el).fontSize])
      .filter(([, size]) => parseFloat(size) < 16),
  );
  rec(`${where}: inputs ≥ 16 px`, small.length === 0, JSON.stringify(small));
}
```

- [ ] **Step 8: Phone check for the entry sheet**

Create `/tmp/claude-1000/hj-walk/check-t5.mjs`:

```js
// Task 5: the full-height entry sheet on a 390 × 844 phone.
import { finish, inputsAtLeast16, open, openGymEntry, pause, rec, shot } from "./mobile-lib.mjs";

const { browser, page } = await open({ width: 390, height: 844 });
const sheet = await openGymEntry(page);
const box = await sheet.boundingBox();
rec("T5.1 the sheet is 390 × 844 at 0,0", box.x === 0 && box.y === 0 && box.width === 390 && box.height === 844, JSON.stringify(box));

const save = sheet.getByRole("button", { name: "Save" });
const title = sheet.getByRole("heading", { name: /Gym/ });
const before = [(await save.boundingBox()).y, (await title.boundingBox()).y];
const scrolled = await sheet.evaluate((el) => {
  const body = [...el.querySelectorAll("div")].find(
    (d) => getComputedStyle(d).overflowY === "auto" && d.scrollHeight > d.clientHeight,
  );
  if (!body) return 0;
  body.scrollTop = 600;
  return body.scrollTop;
});
await pause(200);
const after = [(await save.boundingBox()).y, (await title.boundingBox()).y];
rec("T5.2 the body scrolls while the header and Save stay put", scrolled > 0 && before.join() === after.join(), `${scrolled} ${before} ${after}`);
rec("T5.3 Save sits in the bottom 56 px", after[0] >= 844 - 56, String(after[0]));

const log = sheet.getByRole("button", { name: "Log set 1", exact: true }).first();
await log.scrollIntoViewIfNeeded();
for (const [name, control] of [
  ["✓", log],
  ["−", sheet.getByRole("button", { name: "Set 1: 2.5 kg less" }).first()],
  ["+", sheet.getByRole("button", { name: "Set 1: 2.5 kg more" }).first()],
]) {
  const b = await control.boundingBox();
  rec(`T5.4 ${name} is 44 × 44`, Math.round(b.width) === 44 && Math.round(b.height) === 44, JSON.stringify(b));
}
rec(
  "T5.5 weight opens the decimal keypad, reps the numeric one",
  (await sheet.getByLabel("Set 1 weight in kg").first().getAttribute("inputmode")) === "decimal" &&
    (await sheet.getByLabel("Set 1 reps").first().getAttribute("inputmode")) === "numeric",
);
const fits = await sheet.evaluate((el) => {
  const right = el.getBoundingClientRect().right;
  return [...el.querySelectorAll("li")]
    .filter((li) => li.querySelector('[aria-label^="Remove set"]'))
    .every((li) => li.lastElementChild.getBoundingClientRect().right <= right);
});
rec("T5.6 every set row fits the sheet", fits);
await inputsAtLeast16(page, "T5.7 entry sheet");
await shot(page, "t5-entry-390");
await finish(browser);
```

Run: `cd /tmp/claude-1000/hj-walk && node check-t5.mjs`
Expected: seven or more `PASS` lines (T5.4 prints three), then `ALL PASS`, exit code 0.

- [ ] **Step 9: Desktop check: the drawer is unchanged**

Create `/tmp/claude-1000/hj-walk/check-t5-desktop.mjs`:

```js
// Task 5: at 1280 × 900 the entry is still the 460 px side drawer.
import { finish, open, openGymEntry, rec } from "./mobile-lib.mjs";

const { browser, page } = await open({ width: 1280, height: 900, phone: false });
const sheet = await openGymEntry(page);
const box = await sheet.boundingBox();
rec("T5.8 drawer: 460 px wide on the right, full height", box.x === 820 && box.width === 460 && box.height === 900, JSON.stringify(box));
const b = await sheet.getByRole("button", { name: "Log set 1", exact: true }).first().boundingBox();
rec("T5.9 desktop ✓ stays 32 × 32", Math.round(b.width) === 32 && Math.round(b.height) === 32, JSON.stringify(b));
await finish(browser);
```

Run: `cd /tmp/claude-1000/hj-walk && node check-t5-desktop.mjs`
Expected: `PASS T5.8 …`, `PASS T5.9 …`, `ALL PASS`.

Stop the server if no further task runs now: `pkill -f "next dev -p 3100"`.

- [ ] **Step 10: Commit**

```bash
cd /home/kirito/habit-journal
git add src/components/ui/Modal.tsx src/components/ui/Button.tsx src/components/entries/EntryDialog.tsx src/components/entries/WorkoutLog.tsx
git commit -m "$(cat <<'EOF'
Open the entry as a full-height sheet on phones

On a phone the entry fills the screen. The header and the Save row stay put
inside the safe areas, and only the body scrolls. Set rows get 44 px − / +
and ✓ buttons and 16 px fields that share the row, so a row fits 390 px.
Modal gains a "full" variant and Button an "lg" size; at 768 px and wider
the entry is the same side drawer as before.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Rest timer

**Files:**
- Create: `src/lib/restTimer.ts`, test `src/lib/restTimer.test.ts`
- Create: `src/lib/store/restTimer.ts`, test `src/lib/store/restTimer.test.ts`
- Create: `src/components/entries/RestTimerPill.tsx`
- Create: `src/components/ui/RestTimerSetting.tsx`
- Modify: `src/components/entries/WorkoutLog.tsx` (imports, the ✓ `onClick` in `SetRow`)
- Modify: `src/components/HabitTracker.tsx` (import, mount the pill)
- Modify: `src/components/ui/SettingsMenu.tsx` (import, render the switch)
- Create (outside the repo): `/tmp/claude-1000/hj-walk/check-t6.mjs`

**Interfaces:**
- Consumes:
  - `haptic(kind: "tick" | "set" | "timer", opts?): void` from `@/lib/haptics` (Task 3). Its `enabled` defaults to `useSettings.getState().vibration`.
  - `useSettings` fields `restTimer: boolean`, `setRestTimer: (on: boolean) => void` (Task 1).
  - `TAB_BAR_HEIGHT = 56` from `@/components/ui/BottomTabBar` (Task 2).
  - `useIsPhone()` (Task 1). `WorkoutLog.tsx` as Task 5 left it (it already imports `useIsPhone`).
  - `mobile-lib.mjs` (Task 5).
- Produces:
  - `src/lib/restTimer.ts`: `REST_CHOICES = [60, 90, 120, 180] as const`; `type RestSeconds`; `remaining(endsAt: number | null, now: number): number`; `isDone(endsAt: number | null, now: number): boolean`; `formatClock(seconds: number): string`; `extend(endsAt: number | null, now: number, by = 30): number`. **Additions to the contract:** `DONE_MS = 5000`, `type RestPhase = "idle" | "running" | "done" | "expired"`, `restPhase(endsAt: number | null, now: number): RestPhase`.
  - `useRestTimer` (zustand `persist`, name `"habit-journal/rest-timer"`) with state `{ endsAt: number | null; seconds: RestSeconds }` and actions `start(now?)`, `addThirty(now?)`, `stop()`, `setSeconds(s)`.
  - `RestTimerPill(): JSX.Element | null`, mounted once in `HabitTracker`. Its root holds `role="timer" aria-label="Rest timer"`. The chip row is `role="group" aria-label="Rest length"`. z-index `z-[55]`: above sheets (`z-50`), under toasts (`z-[60]`) and the Lightbox (`z-[70]`).
  - **Addition:** `RestTimerSetting(): JSX.Element` in `src/components/ui/RestTimerSetting.tsx`. It renders a "Gym" section title and a `role="switch"` named "Rest timer". `SettingsMenu` renders it on desktop.

- [ ] **Step 1: Write the failing tests for the rest-timer maths**

Create `src/lib/restTimer.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  DONE_MS,
  REST_CHOICES,
  extend,
  formatClock,
  isDone,
  remaining,
  restPhase,
} from "./restTimer";

// Thu 17 Dec 2026, 18:30 IST. Any fixed reading works: the maths only adds and subtracts.
const NOW = 1_797_512_400_000;

describe("remaining", () => {
  it("is 0 with no timer", () => {
    expect(remaining(null, NOW)).toBe(0);
  });

  it("reads 90 at the start of a 90 s rest", () => {
    expect(remaining(NOW + 90_000, NOW)).toBe(90);
  });

  it("rounds up, so 71.2 s left reads 72", () => {
    expect(remaining(NOW + 71_200, NOW)).toBe(72);
  });

  it("never goes below 0", () => {
    expect(remaining(NOW - 4_000, NOW)).toBe(0);
  });
});

describe("isDone", () => {
  it("is false with no timer", () => {
    expect(isDone(null, NOW)).toBe(false);
  });

  it("is false 1 ms before the end", () => {
    expect(isDone(NOW + 1, NOW)).toBe(false);
  });

  it("is true at the end and after it", () => {
    expect(isDone(NOW, NOW)).toBe(true);
    expect(isDone(NOW - 1, NOW)).toBe(true);
  });
});

describe("formatClock", () => {
  it.each([
    [72, "1:12"],
    [5, "0:05"],
    [0, "0:00"],
    [90, "1:30"],
    [180, "3:00"],
    [600, "10:00"],
  ])("%i s reads %s", (seconds, text) => {
    expect(formatClock(seconds)).toBe(text);
  });
});

describe("extend", () => {
  it("adds 30 s to a running rest", () => {
    expect(extend(NOW + 40_000, NOW)).toBe(NOW + 70_000);
  });

  it("starts 30 s from now when no rest runs", () => {
    expect(extend(null, NOW)).toBe(NOW + 30_000);
  });

  it("starts 30 s from now once the rest is over", () => {
    expect(extend(NOW - 2_000, NOW)).toBe(NOW + 30_000);
  });

  it("takes another step size", () => {
    expect(extend(NOW + 10_000, NOW, 60)).toBe(NOW + 70_000);
  });
});

describe("restPhase", () => {
  it("is idle with no timer", () => {
    expect(restPhase(null, NOW)).toBe("idle");
  });

  it("runs until the end", () => {
    expect(restPhase(NOW + 1, NOW)).toBe("running");
  });

  it("is done from the end for 5 s", () => {
    expect(restPhase(NOW, NOW)).toBe("done");
    expect(restPhase(NOW - (DONE_MS - 1), NOW)).toBe("done");
  });

  it("expires 5 s after the end", () => {
    expect(restPhase(NOW - DONE_MS, NOW)).toBe("expired");
  });
});

describe("REST_CHOICES", () => {
  it("offers 60, 90, 120 and 180 s", () => {
    expect(REST_CHOICES).toEqual([60, 90, 120, 180]);
  });
});
```

- [ ] **Step 2: Run the test to see it fail**

Run: `npx vitest run src/lib/restTimer.test.ts`
Expected: FAIL. Vitest reports `Failed to load url ./restTimer (resolved id: ./restTimer) in …/src/lib/restTimer.test.ts. Does the file exist?` and runs no tests.

- [ ] **Step 3: Write the rest-timer maths**

Create `src/lib/restTimer.ts`:

```ts
/**
 * Rest-timer maths. The timer is stored as the time it ends (epoch ms), never
 * as a running count, so every reading is worked out from the clock: a page
 * that slept in the background is right again on its first tick.
 */

export const REST_CHOICES = [60, 90, 120, 180] as const;
export type RestSeconds = (typeof REST_CHOICES)[number];

/** How long "Rest done" stays up once the count reaches 0. */
export const DONE_MS = 5000;

export type RestPhase = "idle" | "running" | "done" | "expired";

/** Whole seconds left, rounded up so the count reads 0 only at the end. */
export function remaining(endsAt: number | null, now: number): number {
  if (endsAt === null) return 0;
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

export function isDone(endsAt: number | null, now: number): boolean {
  return endsAt !== null && now >= endsAt;
}

/** 72 → "1:12", 5 → "0:05". */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** +30 s: pushes a running rest back, or starts a fresh one from now. */
export function extend(endsAt: number | null, now: number, by = 30): number {
  return endsAt === null || now >= endsAt ? now + by * 1000 : endsAt + by * 1000;
}

/**
 * Where the timer stands: nothing set, counting, showing "Rest done" for
 * DONE_MS after the end, or past that and due to be cleared.
 */
export function restPhase(endsAt: number | null, now: number): RestPhase {
  if (endsAt === null) return "idle";
  if (now < endsAt) return "running";
  return now < endsAt + DONE_MS ? "done" : "expired";
}
```

- [ ] **Step 4: Run the test to see it pass**

Run: `npx vitest run src/lib/restTimer.test.ts`
Expected: PASS, `Tests  22 passed (22)`.

- [ ] **Step 5: Write the failing store test**

Create `src/lib/store/restTimer.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

// The store persists to localStorage, which Node does not have. A Map stands
// in; it has to exist before the store module is first imported.
const memory = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
});
const { useRestTimer } = await import("./restTimer");

// Thu 17 Dec 2026, 18:30 IST. Any fixed reading works: the store only adds to it.
const NOW = 1_797_512_400_000;

describe("useRestTimer", () => {
  beforeEach(() => {
    useRestTimer.setState({ endsAt: null, seconds: 90 });
    memory.clear();
  });

  it("starts a 90 s rest by default", () => {
    useRestTimer.getState().start(NOW);
    expect(useRestTimer.getState().endsAt).toBe(NOW + 90_000);
  });

  it("starts at the length picked last", () => {
    useRestTimer.getState().setSeconds(120);
    useRestTimer.getState().start(NOW);
    expect(useRestTimer.getState().endsAt).toBe(NOW + 120_000);
  });

  it("+30 s pushes a running rest back", () => {
    useRestTimer.getState().start(NOW); // ends at NOW + 90 s
    useRestTimer.getState().addThirty(NOW + 20_000);
    expect(useRestTimer.getState().endsAt).toBe(NOW + 120_000);
  });

  it("+30 s after the end starts 30 s from then", () => {
    useRestTimer.getState().start(NOW);
    useRestTimer.getState().addThirty(NOW + 95_000);
    expect(useRestTimer.getState().endsAt).toBe(NOW + 125_000);
  });

  it("stop clears the end time and keeps the length", () => {
    useRestTimer.getState().setSeconds(60);
    useRestTimer.getState().start(NOW);
    useRestTimer.getState().stop();
    expect(useRestTimer.getState()).toMatchObject({ endsAt: null, seconds: 60 });
  });

  it("persists the end time and the length, never a running count", () => {
    useRestTimer.getState().setSeconds(180);
    useRestTimer.getState().start(NOW);
    const saved = JSON.parse(memory.get("habit-journal/rest-timer") ?? "{}");
    expect(saved.state).toEqual({ endsAt: NOW + 180_000, seconds: 180 });
  });
});
```

- [ ] **Step 6: Run the store test to see it fail**

Run: `npx vitest run src/lib/store/restTimer.test.ts`
Expected: FAIL with `Failed to load url ./restTimer … Does the file exist?`.

- [ ] **Step 7: Write the store**

Create `src/lib/store/restTimer.ts`:

```ts
"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { extend, type RestSeconds } from "@/lib/restTimer";

type RestTimerState = {
  /** When the rest ends, in epoch ms; null while no rest runs. */
  endsAt: number | null;
  /** The length of the next rest. */
  seconds: RestSeconds;
  start: (now?: number) => void;
  addThirty: (now?: number) => void;
  stop: () => void;
  setSeconds: (seconds: RestSeconds) => void;
};

/**
 * The rest between sets. It keeps the end time, never a running count, so a
 * reload or a phone that slept still shows the right time.
 */
export const useRestTimer = create<RestTimerState>()(
  persist(
    (set, get) => ({
      endsAt: null,
      seconds: 90,
      start: (now = Date.now()) => set({ endsAt: now + get().seconds * 1000 }),
      addThirty: (now = Date.now()) => set({ endsAt: extend(get().endsAt, now) }),
      stop: () => set({ endsAt: null }),
      setSeconds: (seconds) => set({ seconds }),
    }),
    { name: "habit-journal/rest-timer" },
  ),
);
```

- [ ] **Step 8: Run both tests to see them pass**

Run: `npx vitest run src/lib/restTimer.test.ts src/lib/store/restTimer.test.ts`
Expected: PASS, `Test Files  2 passed (2)`, `Tests  28 passed (28)`.

- [ ] **Step 9: Write the pill**

Create `src/components/entries/RestTimerPill.tsx`:

```tsx
"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { TAB_BAR_HEIGHT } from "@/components/ui/BottomTabBar";
import { haptic } from "@/lib/haptics";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import {
  REST_CHOICES,
  formatClock,
  remaining,
  restPhase,
  type RestSeconds,
} from "@/lib/restTimer";
import { useRestTimer } from "@/lib/store/restTimer";

/** How often the count re-reads the clock while a rest runs. */
const TICK_MS = 250;

/**
 * The rest between sets, started by ✓ on a set. The count is worked out from
 * the stored end time on every tick, so a page that slept in the background
 * is right again the moment it is visible. On a phone the pill floats above
 * the tab bar, and above an open sheet's footer; on a desktop it sits
 * bottom-left, clear of the toasts. Tapping the time offers four lengths.
 */
export function RestTimerPill() {
  const isPhone = useIsPhone();
  const endsAt = useRestTimer((s) => s.endsAt);
  const seconds = useRestTimer((s) => s.seconds);
  const start = useRestTimer((s) => s.start);
  const addThirty = useRestTimer((s) => s.addThirty);
  const stop = useRestTimer((s) => s.stop);
  const setSeconds = useRestTimer((s) => s.setSeconds);
  const [now, setNow] = useState(() => Date.now());
  const [choosing, setChoosing] = useState(false);
  // The end time that already buzzed, so "Rest done" vibrates once.
  const buzzedFor = useRef<number | null>(null);

  // A new end time re-reads the clock before paint, so a fresh start never
  // shows a count worked out from an old `now`.
  useLayoutEffect(() => {
    setNow(Date.now());
  }, [endsAt]);

  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => {
      if (!document.hidden) setNow(Date.now());
    };
    const timer = window.setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [endsAt]);

  const phase = restPhase(endsAt, now);

  useEffect(() => {
    if (phase === "expired") {
      stop();
      setChoosing(false);
    } else if (phase === "done" && buzzedFor.current !== endsAt) {
      buzzedFor.current = endsAt;
      haptic("timer");
    }
  }, [phase, endsAt, stop]);

  if (phase === "idle" || phase === "expired") return null;

  const done = phase === "done";
  const size = isPhone ? "h-11 px-3.5 text-[15px]" : "h-8 px-2.5 text-[13.5px]";
  const quiet = `rounded-full font-medium text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink ${size}`;

  const pick = (choice: RestSeconds) => {
    // A new length restarts this rest and is kept for the next set.
    setSeconds(choice);
    start();
    setChoosing(false);
  };

  const end = () => {
    stop();
    setChoosing(false);
  };

  return (
    <div
      className={
        isPhone
          ? "pointer-events-none fixed inset-x-0 z-[55] flex flex-col items-center gap-1.5 px-4"
          : "fixed bottom-6 left-6 z-[55] flex flex-col items-start gap-1.5"
      }
      style={
        isPhone ? { bottom: `calc(${TAB_BAR_HEIGHT + 8}px + env(safe-area-inset-bottom))` } : undefined
      }
    >
      {choosing && !done && (
        <div
          role="group"
          aria-label="Rest length"
          className="anim-rise pointer-events-auto flex gap-1 rounded-full border border-line-strong bg-surface p-1 shadow-[0_2px_10px_rgba(38,35,31,0.1)]"
        >
          {REST_CHOICES.map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={seconds === choice}
              onClick={() => pick(choice)}
              className={`tabular rounded-full font-medium transition-colors duration-150 ${size} ${
                seconds === choice ? "bg-accent-tint text-accent-strong" : "text-ink-soft hover:bg-sunken"
              }`}
            >
              {formatClock(choice)}
            </button>
          ))}
        </div>
      )}

      <div
        role="timer"
        aria-label="Rest timer"
        className="anim-rise pointer-events-auto flex items-center gap-0.5 rounded-full border border-line-strong bg-surface p-1 shadow-[0_2px_10px_rgba(38,35,31,0.1)]"
      >
        {done ? (
          <span role="status" className={`flex items-center font-semibold text-accent-strong ${size}`}>
            Rest done
          </span>
        ) : (
          <button
            type="button"
            aria-expanded={choosing}
            title="Change the rest length"
            onClick={() => setChoosing((open) => !open)}
            className={`tabular rounded-full font-semibold text-ink transition-colors duration-150 hover:bg-sunken ${size}`}
          >
            Rest {formatClock(remaining(endsAt, now))}
          </button>
        )}
        <button type="button" onClick={() => addThirty()} className={quiet}>
          +30 s
        </button>
        <button type="button" onClick={end} className={quiet}>
          Stop
        </button>
      </div>
    </div>
  );
}
```

`onClick={() => addThirty()}` must stay an arrow: `onClick={addThirty}` would pass the click event as `now`.

Dry run of one rest:

1. 18:30:00.000 — ✓ on set 1 calls `start()`. Then `endsAt` = 1 797 512 400 000 + 90 000 = 1 797 512 490 000.
2. The layout effect sets `now` to 18:30:00.000, so `restPhase` returns `"running"` and the pill reads `Rest 1:30`.
3. 18:30:18.200 — a tick: `remaining` = ⌈71 800 / 1000⌉ = 72, so the pill reads `Rest 1:12`.
4. +30 s at 18:30:18.200: `extend` returns `endsAt` + 30 000 = 1 797 512 520 000, so the pill reads `Rest 1:42`.
5. 18:32:00.000 — `now` = `endsAt`, so the phase is `"done"`. The effect calls `haptic("timer")` once, and the pill reads `Rest done`.
6. 18:32:05.000 — the phase is `"expired"`, so the effect calls `stop()` and the pill unmounts.
7. If the phone locked at 18:31 and unlocks at 18:40, the first tick is the `visibilitychange`. The phase is `"expired"`, so the pill clears without a buzz. This is the known limit from the spec.

- [ ] **Step 10: Mount the pill in `HabitTracker`**

In `src/components/HabitTracker.tsx`, replace:

```tsx
import { EntryDialog, type EntryTarget } from "@/components/entries/EntryDialog";
```

with:

```tsx
import { EntryDialog, type EntryTarget } from "@/components/entries/EntryDialog";
import { RestTimerPill } from "@/components/entries/RestTimerPill";
```

Replace:

```tsx
      {target && (
        <EntryDialog
```

with:

```tsx
      <RestTimerPill />

      {target && (
        <EntryDialog
```

- [ ] **Step 11: Start the timer when ✓ logs a set**

In `src/components/entries/WorkoutLog.tsx` (after Task 5), replace:

```tsx
import { useIsPhone } from "@/lib/hooks/useIsPhone";
```

with:

```tsx
import { haptic } from "@/lib/haptics";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { useRestTimer } from "@/lib/store/restTimer";
import { useSettings } from "@/lib/store/settings";
```

In `SetRow`, replace:

```tsx
        onClick={() => onChange(set.confirmed ? { ...set, confirmed: false } : confirmSet(set))}
```

with:

```tsx
        onClick={() => {
          if (set.confirmed) {
            // Leaving a set out never stops a rest that is running.
            onChange({ ...set, confirmed: false });
            return;
          }
          onChange(confirmSet(set));
          haptic("set");
          if (useSettings.getState().restTimer) useRestTimer.getState().start();
        }}
```

Typing into a set also confirms it (`editSet`), but it goes through the inputs' `onChange`, not this button. So typing never starts the timer, as the spec asks.

- [ ] **Step 12: Add the desktop Rest timer switch**

Create `src/components/ui/RestTimerSetting.tsx`:

```tsx
"use client";

import { useSettings } from "@/lib/store/settings";

/**
 * The Look menu's Rest timer switch. Desktops cannot vibrate, so there is no
 * Vibration switch beside it; phones have both in the More sheet.
 */
export function RestTimerSetting() {
  const on = useSettings((s) => s.restTimer);
  const setRestTimer = useSettings((s) => s.setRestTimer);

  return (
    <>
      <p className="pb-2 pt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
        Gym
      </p>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => setRestTimer(!on)}
        className="flex w-full items-center justify-between gap-3 rounded-sm px-2.5 py-1.5 text-left transition-colors duration-150 hover:bg-sunken"
      >
        <span className="min-w-0">
          <span className="block text-[14px] text-ink">Rest timer</span>
          <span className="block text-[12.5px] leading-snug text-muted">Starts when ✓ logs a set</span>
        </span>
        <span
          aria-hidden="true"
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-150 ${
            on ? "bg-accent" : "bg-line-strong"
          }`}
        >
          <span
            className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-transform duration-150 ${
              on ? "translate-x-4" : ""
            }`}
          />
        </span>
      </button>
    </>
  );
}
```

In `src/components/ui/SettingsMenu.tsx`, replace:

```tsx
import { useEffect, useRef, useState } from "react";
```

with:

```tsx
import { useEffect, useRef, useState } from "react";
import { RestTimerSetting } from "./RestTimerSetting";
```

Then put the switch last inside the popover. Replace the end of the `SettingsMenu` component:

```tsx
        </div>
      )}
    </div>
  );
}
```

with:

```tsx
          <RestTimerSetting />
        </div>
      )}
    </div>
  );
}
```

The 8-space `</div>` is the closing tag of the `role="dialog"` popover. If Task 2 moved the theme and typeface lists into a shared component, this closing sequence is still the popover's own, so the anchor holds.

- [ ] **Step 13: Run the checks**

Run: `npx tsc --noEmit && npm run lint && npm test`
Expected: no type errors, `✔ No ESLint warnings or errors`, and all test files pass, including the 2 new ones (28 new tests).

- [ ] **Step 14: Phone and desktop check for the rest timer**

Start the demo-mode dev server as in Task 5 Step 6 if it is not running. Create `/tmp/claude-1000/hj-walk/check-t6.mjs`:

```js
// Task 6: the rest timer on a 390 × 844 phone, then the desktop pill and switch.
import { finish, open, openGymEntry, pause, rec, shot } from "./mobile-lib.mjs";

const { browser, page } = await open({ width: 390, height: 844 });
const sheet = await openGymEntry(page);
await sheet.getByRole("button", { name: "Log set 1", exact: true }).first().click();
const pill = page.getByRole("timer", { name: "Rest timer" });
await pill.waitFor();
const time = async () => (await pill.innerText()).replace(/\s+/g, " ");
rec("T6.1 ✓ starts a 90 s rest", /Rest 1:(30|29)/.test(await time()), await time());
rec("T6.2 ✓ buzzes 18 ms", (await page.evaluate(() => window.__buzz)).includes(18));
await pause(1500);
rec("T6.3 the count goes down", /Rest 1:2[78]/.test(await time()), await time());
const pb = await pill.boundingBox();
const saveTop = (await sheet.getByRole("button", { name: "Save" }).boundingBox()).y;
rec("T6.4 the pill floats above the sheet footer", pb.y + pb.height <= saveTop, `${pb.y + pb.height} ≤ ${saveTop}`);
await pill.getByRole("button", { name: "+30 s" }).click();
rec("T6.5 +30 s adds 30 s", /Rest 1:5[78]/.test(await time()), await time());
await pill.getByRole("button", { name: /^Rest / }).click();
await page.getByRole("group", { name: "Rest length" }).getByRole("button", { name: "2:00" }).click();
await pause(300);
rec("T6.6 the 2:00 chip restarts at 2:00", /Rest (2:00|1:59)/.test(await time()), await time());
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("habit-journal/rest-timer")).state.seconds);
rec("T6.7 the length is remembered", saved === 120, String(saved));
await pill.getByRole("button", { name: "Stop" }).click();
rec("T6.8 Stop hides the pill", (await pill.count()) === 0);
await sheet.getByLabel("Set 2 weight in kg").first().fill("62.5");
await pause(300);
rec("T6.9 typing a set does not start the timer", (await pill.count()) === 0);
await shot(page, "t6-pill-390");

// The end: a stored rest that ends 6 s from now survives a reload, then at 0
// buzzes, reads "Rest done", and clears 5 s later. 6 s leaves room for the reload.
await page.evaluate(() =>
  localStorage.setItem(
    "habit-journal/rest-timer",
    JSON.stringify({ state: { endsAt: Date.now() + 6000, seconds: 120 }, version: 0 }),
  ),
);
await page.reload();
const doneShown = await page
  .getByText("Rest done")
  .waitFor({ timeout: 15000 })
  .then(() => true, () => false);
rec("T6.10 at 0 it reads Rest done", doneShown);
await pause(300);
const buzz = JSON.stringify(await page.evaluate(() => window.__buzz));
rec("T6.11 at 0 it buzzes the timer pattern", buzz.includes("[200,100,200,100,400]"), buzz);
const cleared = await pill
  .waitFor({ state: "detached", timeout: 8000 })
  .then(() => true, () => false);
rec("T6.12 5 s later the pill is gone", cleared);
await browser.close();

const desk = await open({ width: 1280, height: 900, phone: false });
await desk.page.getByRole("button", { name: "Look" }).click();
rec("T6.13 Look menu has a Rest timer switch", await desk.page.getByRole("switch", { name: /Rest timer/ }).isVisible());
rec("T6.14 and no Vibration switch", (await desk.page.getByRole("switch", { name: /Vibration/ }).count()) === 0);
await desk.page.keyboard.press("Escape");
const deskSheet = await openGymEntry(desk.page);
await deskSheet.getByRole("button", { name: "Log set 1", exact: true }).first().click();
const deskPill = desk.page.getByRole("timer", { name: "Rest timer" });
await deskPill.waitFor();
const db = await deskPill.boundingBox();
rec("T6.15 desktop pill sits bottom-left", db.x <= 30 && db.y + db.height >= 900 - 30, JSON.stringify(db));
await finish(desk.browser);
```

Run: `cd /tmp/claude-1000/hj-walk && node check-t6.mjs`
Expected: `PASS T6.1` … `PASS T6.15`, then `ALL PASS`, exit code 0. The run takes about 25 s because of the two waits at the end of the phone part.

- [ ] **Step 15: Commit**

```bash
cd /home/kirito/habit-journal
git add src/lib/restTimer.ts src/lib/restTimer.test.ts src/lib/store/restTimer.ts src/lib/store/restTimer.test.ts src/components/entries/RestTimerPill.tsx src/components/ui/RestTimerSetting.tsx src/components/entries/WorkoutLog.tsx src/components/HabitTracker.tsx src/components/ui/SettingsMenu.tsx
git commit -m "$(cat <<'EOF'
Start a rest timer when ✓ logs a set

✓ on a set buzzes and starts a 90 s rest. A pill shows the count, +30 s
and Stop, floating above the tab bar on a phone and bottom-left on a
desktop; tapping the time picks 1:00, 1:30, 2:00 or 3:00, which is kept.
The store holds the end time, never a counter, so a reload or a phone that
slept shows the right time. At 0 it buzzes and reads "Rest done" for 5 s.
The desktop Look menu gains the Rest timer switch.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 7: Lifts phone layout

**Files:**
- Modify: `src/lib/workout.ts` (the `dates` import at line 19; two functions above `splitName`)
- Test: `src/lib/workout.lifts.test.ts` (import line 3; two `describe` blocks at the end)
- Create: `src/components/lifts/ExercisePicker.tsx`
- Modify: `src/components/lifts/LiftsView.tsx` (whole file)
- Create (outside the repo): `/tmp/claude-1000/hj-walk/check-t7.mjs`

**Interfaces:**
- Consumes: `Modal` (default `"drawer"` variant, a bottom sheet below 640 px); `useIsPhone()` (Task 1); `pb-safe` (Task 1); `LiftGroup`, `LiftItem`, `Best` from `@/lib/workout`; `mobile-lib.mjs` (Task 5).
- Produces:
  - **Additions to the contract** (moved from `LiftsView`'s private `bestLabel` and `sessionDate`, so the picker and the view share them): `formatBest(best: Best): string` ("102.5 kg", "15 reps") and `formatSessionDate(date: ISODate, todayISO: ISODate): string` ("Dec 14", "Dec 14, 2025") in `src/lib/workout.ts`.
  - `ExercisePicker({ groups, selectedId, onSelect }: { groups: LiftGroup[]; selectedId: string | null; onSelect: (exerciseId: string) => void }): JSX.Element`. The button's accessible name is `Exercise: <name>`. Its sheet is a `Modal` named "Exercises".

- [ ] **Step 1: Write the failing tests for the two formatters**

In `src/lib/workout.lifts.test.ts`, replace:

```ts
import { liftGroups, liftPoints, personalBests, splitName } from "./workout";
```

with:

```ts
import { formatShortDate } from "./dates";
import {
  formatBest,
  formatSessionDate,
  liftGroups,
  liftPoints,
  personalBests,
  splitName,
} from "./workout";
```

Append to the end of the file:

```ts
describe("formatBest", () => {
  it("prints a weight in kg", () => {
    expect(formatBest({ weight: 102.5, bodyweightReps: null })).toBe("102.5 kg");
    expect(formatBest({ weight: 60, bodyweightReps: null })).toBe("60 kg");
  });

  it("prints a bodyweight best in reps", () => {
    expect(formatBest({ weight: null, bodyweightReps: 15 })).toBe("15 reps");
  });
});

describe("formatSessionDate", () => {
  // Compared with formatShortDate itself, so the test holds in any locale.
  it("leaves the year off a date in this year", () => {
    expect(formatSessionDate("2026-12-14", "2026-12-17")).toBe(formatShortDate("2026-12-14"));
  });

  it("adds the year to a date in another year", () => {
    expect(formatSessionDate("2025-12-14", "2026-12-17")).toBe(
      `${formatShortDate("2025-12-14")}, 2025`,
    );
  });
});
```

- [ ] **Step 2: Run the test to see it fail**

Run: `npx vitest run src/lib/workout.lifts.test.ts`
Expected: FAIL. The 4 new tests fail with `TypeError: … formatBest is not a function` and `… formatSessionDate is not a function`. The existing `liftPoints`, `personalBests`, `splitName` and `liftGroups` tests still pass.

- [ ] **Step 3: Add the formatters to `workout.ts`**

In `src/lib/workout.ts`, replace:

```ts
import type { ISODate } from "@/lib/dates";
```

with:

```ts
import { formatShortDate, type ISODate } from "@/lib/dates";
```

Replace:

```ts
/** What the Lifts view calls a split: its own name, else its habit's. */
```

with:

```ts
/** A best as the Lifts view prints it: "102.5 kg", or "15 reps" for bodyweight. */
export function formatBest(best: Best): string {
  return best.weight !== null ? `${formatKg(best.weight)} kg` : `${best.bodyweightReps ?? 0} reps`;
}

/** "Dec 14", or "Dec 14, 2025" for another year. */
export function formatSessionDate(date: ISODate, todayISO: ISODate): string {
  return date.slice(0, 4) === todayISO.slice(0, 4)
    ? formatShortDate(date)
    : `${formatShortDate(date)}, ${date.slice(0, 4)}`;
}

/** What the Lifts view calls a split: its own name, else its habit's. */
```

- [ ] **Step 4: Run the test to see it pass**

Run: `npx vitest run src/lib/workout.lifts.test.ts`
Expected: PASS, all tests in the file, including the 4 new ones.

- [ ] **Step 5: Write the exercise picker**

Create `src/components/lifts/ExercisePicker.tsx`:

```tsx
"use client";

import { useId, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { CloseIcon } from "@/components/ui/icons";
import { today } from "@/lib/dates";
import { formatBest, formatSessionDate, type LiftGroup } from "@/lib/workout";

/**
 * The phone's exercise list: one "Exercise: <name> ▾" button that opens a
 * sheet of every exercise, grouped by split as in the desktop list, each with
 * its best and its last date.
 */
export function ExercisePicker({
  groups,
  selectedId,
  onSelect,
}: {
  groups: LiftGroup[];
  selectedId: string | null;
  onSelect: (exerciseId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const todayISO = today();
  const selected = groups.flatMap((g) => g.items).find((i) => i.exercise.id === selectedId) ?? null;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="flex h-11 w-full items-center justify-between gap-3 rounded-sm border border-line-strong bg-surface px-3 text-left transition-colors duration-150 hover:bg-sunken"
      >
        <span className="min-w-0 truncate text-[15px] text-ink">
          <span className="text-muted">Exercise: </span>
          <span className="font-semibold">{selected?.exercise.name ?? "None"}</span>
        </span>
        <span aria-hidden="true" className="shrink-0 text-[13px] text-muted">
          ▾
        </span>
      </button>

      <Modal open={open} onClose={() => setOpen(false)} labelledBy={titleId}>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-1.5">
          <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
            Exercises
          </h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close exercises"
            className="-mr-3 flex h-11 w-11 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
          >
            <CloseIcon className="h-[18px] w-[18px]" />
          </button>
        </div>

        <nav aria-label="Exercises" className="pb-safe">
          {groups.map((group) => (
            <section key={group.key} className="pb-1.5">
              <h3 className="px-4 pb-1 pt-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
                {group.label}
              </h3>
              <ul>
                {group.items.map((item) => {
                  const active = item.exercise.id === selectedId;
                  return (
                    <li key={item.exercise.id}>
                      <button
                        type="button"
                        aria-current={active ? "true" : undefined}
                        onClick={() => {
                          onSelect(item.exercise.id);
                          setOpen(false);
                        }}
                        className={`flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left transition-colors duration-150 ${
                          active ? "bg-accent-tint" : "hover:bg-sunken"
                        }`}
                      >
                        <span className="min-w-0">
                          <span
                            className={`block truncate text-[15px] text-ink ${active ? "font-semibold" : ""}`}
                          >
                            {item.exercise.name}
                          </span>
                          <span className="block text-[13px] text-muted">
                            {formatSessionDate(item.last.date, todayISO)}
                          </span>
                        </span>
                        <span className="tabular shrink-0 text-[13.5px] text-ink-soft">
                          ★ {formatBest(item.best)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>
      </Modal>
    </>
  );
}
```

- [ ] **Step 6: Rewrite `LiftsView` with the phone layout**

Replace the whole of `src/components/lifts/LiftsView.tsx` with the code below. The desktop branches keep the old markup and classes. The only desktop-visible change is that `bestLabel` and `sessionDate` are now `formatBest` and `formatSessionDate`, which return the same text.

```tsx
"use client";

import { useMemo, useState } from "react";
import { ExercisePicker } from "@/components/lifts/ExercisePicker";
import { LiftChart } from "@/components/lifts/LiftChart";
import { PencilIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import {
  exerciseKey,
  type Exercise,
  type Habit,
  type HabitEntry,
  type Subtask,
} from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { addDays, today } from "@/lib/dates";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import {
  exerciseHistory,
  formatBest,
  formatSessionDate,
  formatSets,
  liftGroups,
  liftPoints,
  markPRs,
  personalBests,
  priorBest,
  splitName,
  type LiftItem,
} from "@/lib/workout";

const RANGES = ["3m", "6m", "1y", "all"] as const;
type RangeKey = (typeof RANGES)[number];

const RANGE_LABELS: Record<RangeKey, string> = {
  "3m": "3 months",
  "6m": "6 months",
  "1y": "1 year",
  all: "All",
};

/** How far back each range reaches; `null` keeps everything. */
const RANGE_DAYS: Record<RangeKey, number | null> = { "3m": 91, "6m": 182, "1y": 365, all: null };

const sectionTitle = "text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted";

/**
 * Progress per exercise. Sets are read by exercise id across every workout
 * habit and split, so removing a split or renaming an exercise never loses
 * history. On a phone the exercise list is a sheet behind one button, the
 * range buttons sit under the chart, and History and Personal bests stack.
 */
export function LiftsView({
  habits,
  subtasksByHabit,
  entries,
  exercises,
  onRename,
}: {
  habits: Habit[];
  subtasksByHabit: Record<string, Subtask[]>;
  entries: HabitEntry[];
  exercises: Exercise[];
  onRename: (id: string, name: string) => Promise<boolean>;
}) {
  const { notify } = useToast();
  const isPhone = useIsPhone();
  const todayISO = today();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [range, setRange] = useState<RangeKey>("3m");
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");

  const groups = useMemo(
    () => liftGroups(entries, exercises, habits, subtasksByHabit),
    [entries, exercises, habits, subtasksByHabit],
  );
  const bests = useMemo(() => personalBests(entries, exercises), [entries, exercises]);
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises]);

  const items = groups.flatMap((group) => group.items);
  // Until something is picked, open on the lift logged most recently.
  const selected =
    items.find((item) => item.exercise.id === selectedId) ??
    items.reduce<LiftItem | null>(
      (latest, item) => (latest === null || item.last.date > latest.last.date ? item : latest),
      null,
    );
  const exerciseId = selected?.exercise.id ?? null;

  const points = useMemo(() => {
    if (!exerciseId) return [];
    const days = RANGE_DAYS[range];
    return liftPoints(entries, exerciseId, days === null ? null : addDays(todayISO, -days));
  }, [entries, exerciseId, range, todayISO]);

  // Newest first, each flagged when one of its sets beat every earlier date.
  const history = useMemo(() => {
    if (!exerciseId) return [];
    return [...exerciseHistory(entries, exerciseId)].reverse().map((session) => ({
      session,
      pr: markPRs(session.sets, priorBest(entries, exerciseId, session.date)).some(Boolean),
    }));
  }, [entries, exerciseId]);

  if (!selected) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <p className="rounded-md border border-dashed border-line-strong px-5 py-10 text-center text-[15px] text-muted">
          No lifts logged yet. Tick a split on a workout habit, then log its exercises in the
          entry.
        </p>
      </div>
    );
  }

  const color = habitColor(habits.find((h) => h.id === selected.last.habitId)?.color);

  const select = (id: string) => {
    setSelectedId(id);
    setEditing(false);
  };

  const startRename = () => {
    // The default pick is the latest lift, with ties broken by list order. A
    // rename re-sorts the list, so pin this one or the view jumps to another.
    setSelectedId(selected.exercise.id);
    setDraftName(selected.exercise.name);
    setEditing(true);
  };

  const commitRename = () => {
    const name = draftName.trim();
    setEditing(false);
    if (!name || name === selected.exercise.name) return;
    // Checked here as well as in the store, so a clash never flashes the
    // taken name in the list before the optimistic rename reverts.
    const taken = exercises.some(
      (e) => e.id !== selected.exercise.id && exerciseKey(e.name) === exerciseKey(name),
    );
    if (taken) {
      notify("You already have an exercise with that name.", "error");
      return;
    }
    void onRename(selected.exercise.id, name);
  };

  // Beside the title on a desktop; full width under the chart on a phone.
  const rangeButtons = (
    <div
      role="group"
      aria-label="Chart range"
      className={
        isPhone
          ? "mt-3 flex w-full rounded-sm border border-line-strong bg-sunken p-0.5"
          : "inline-flex rounded-sm border border-line-strong bg-sunken p-0.5"
      }
    >
      {RANGES.map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={range === key}
          onClick={() => setRange(key)}
          className={`rounded-xs text-[13px] font-medium transition-colors duration-150 ${
            isPhone ? "h-11 flex-1" : "px-2.5 py-1"
          } ${
            range === key
              ? "bg-surface text-ink shadow-[0_1px_2px_rgba(38,35,31,0.08)]"
              : "text-muted hover:text-ink"
          }`}
        >
          {RANGE_LABELS[key]}
        </button>
      ))}
    </div>
  );

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
      {isPhone ? (
        <ExercisePicker groups={groups} selectedId={selected.exercise.id} onSelect={select} />
      ) : (
        <nav
          aria-label="Exercises"
          className="quiet-scroll max-h-64 overflow-auto rounded-sm border border-line bg-surface lg:max-h-none lg:self-start"
        >
          {groups.map((group) => (
            <section key={group.key} className="pb-1.5">
              <h3 className="sticky top-0 bg-surface px-3 pb-1 pt-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
                {group.label}
              </h3>
              <ul>
                {group.items.map((item) => {
                  const active = item.exercise.id === selected.exercise.id;
                  return (
                    <li key={item.exercise.id}>
                      <button
                        type="button"
                        onClick={() => select(item.exercise.id)}
                        aria-current={active ? "true" : undefined}
                        className={`flex w-full items-baseline justify-between gap-3 px-3 py-1.5 text-left transition-colors duration-150 ${
                          active ? "bg-accent-tint" : "hover:bg-sunken"
                        }`}
                      >
                        <span className="min-w-0">
                          <span
                            className={`block truncate text-[14.5px] text-ink ${
                              active ? "font-semibold" : ""
                            }`}
                          >
                            {item.exercise.name}
                          </span>
                          <span className="block text-[12.5px] text-muted">
                            {formatSessionDate(item.last.date, todayISO)}
                          </span>
                        </span>
                        <span className="tabular shrink-0 text-[13px] text-ink-soft">
                          ★ {formatBest(item.best)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>
      )}

      <div className="min-w-0 space-y-9">
        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {editing ? (
              <input
                autoFocus
                value={draftName}
                maxLength={80}
                aria-label={`Rename ${selected.exercise.name}`}
                onChange={(event) => setDraftName(event.target.value)}
                onBlur={commitRename}
                onKeyDown={(event) => {
                  if (event.key === "Enter") commitRename();
                  if (event.key === "Escape") setEditing(false);
                }}
                className="min-w-0 flex-1 rounded-sm border border-line-strong bg-surface px-3 py-1.5 text-[17px] font-semibold text-ink transition-colors duration-150 focus:border-accent"
              />
            ) : (
              <h2 className="flex min-w-0 items-center gap-1 text-[19px] font-semibold tracking-[-0.015em] text-ink">
                <span className="truncate">{selected.exercise.name}</span>
                <button
                  type="button"
                  onClick={startRename}
                  aria-label={`Rename ${selected.exercise.name}`}
                  title="Rename"
                  className={`flex shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink ${
                    isPhone ? "h-11 w-11" : "h-8 w-8"
                  }`}
                >
                  <PencilIcon className="h-[16px] w-[16px]" />
                </button>
              </h2>
            )}

            {!isPhone && rangeButtons}
          </div>

          <p className="mt-1 text-[14px] text-muted">
            Best <span className="tabular font-semibold text-ink">{formatBest(selected.best)}</span>{" "}
            on {formatSessionDate(selected.best.date, todayISO)}
          </p>

          <div className={`mt-4 rounded-sm border border-line bg-surface ${isPhone ? "p-3" : "p-4"}`}>
            <LiftChart points={points} color={color} />
          </div>

          {isPhone && rangeButtons}
        </section>

        <section>
          <h3 className={sectionTitle}>History</h3>
          {isPhone ? (
            // Date and split on one line, the sets under them: no table to scroll sideways.
            <ul className="mt-3 divide-y divide-line border-t border-line">
              {history.map(({ session, pr }, index) => (
                <li key={`${session.date}-${index}`} className="py-2.5">
                  <p className="text-[13.5px] text-ink-soft">
                    <span className="tabular">{formatSessionDate(session.date, todayISO)}</span>
                    {" · "}
                    {splitName(habits, subtasksByHabit, session.habitId, session.subtaskId)}
                  </p>
                  <p className="tabular mt-0.5 text-[14.5px] text-ink">
                    {formatSets(session.sets)}
                    {pr && (
                      <span className="ml-2 whitespace-nowrap text-[12.5px] font-semibold text-accent-strong">
                        ★ PR
                      </span>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <table className="mt-3 w-full text-left text-[14px]">
              <thead>
                <tr className="border-b border-line text-[12.5px] text-muted">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Date
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Split
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Sets
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {history.map(({ session, pr }, index) => (
                  <tr key={`${session.date}-${index}`}>
                    <td className="tabular whitespace-nowrap py-2 pr-4 align-top text-ink-soft">
                      {formatSessionDate(session.date, todayISO)}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4 align-top text-ink-soft">
                      {splitName(habits, subtasksByHabit, session.habitId, session.subtaskId)}
                    </td>
                    <td className="tabular py-2 text-ink">
                      {formatSets(session.sets)}
                      {pr && (
                        <span className="ml-2 whitespace-nowrap text-[12.5px] font-semibold text-accent-strong">
                          ★ PR
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section>
          <h3 className={sectionTitle}>Personal bests</h3>
          {isPhone ? (
            <ul className="mt-3 divide-y divide-line border-t border-line">
              {bests.map((best) => {
                const active = best.exerciseId === selected.exercise.id;
                return (
                  <li key={best.exerciseId}>
                    <button
                      type="button"
                      onClick={() => select(best.exerciseId)}
                      aria-current={active ? "true" : undefined}
                      className={`flex min-h-11 w-full flex-col items-start justify-center px-2 py-2 text-left transition-colors duration-150 ${
                        active ? "bg-accent-tint" : "hover:bg-sunken"
                      }`}
                    >
                      <span className="text-[14.5px] text-ink">{names.get(best.exerciseId)}</span>
                      <span className="tabular text-[13.5px] text-ink-soft">
                        {formatBest(best)} · {formatSessionDate(best.date, todayISO)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <table className="mt-3 w-full text-left text-[14px]">
              <thead>
                <tr className="border-b border-line text-[12.5px] text-muted">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Exercise
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Best
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Date
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {bests.map((best) => (
                  <tr
                    key={best.exerciseId}
                    className={best.exerciseId === selected.exercise.id ? "bg-accent-tint" : ""}
                  >
                    <td className="py-1 pr-4">
                      <button
                        type="button"
                        onClick={() => select(best.exerciseId)}
                        className="-mx-1 rounded-xs px-1 py-1 text-left text-ink transition-colors duration-150 hover:text-accent-strong"
                      >
                        {names.get(best.exerciseId)}
                      </button>
                    </td>
                    <td className="tabular whitespace-nowrap py-2 pr-4 text-ink">
                      {formatBest(best)}
                    </td>
                    <td className="tabular whitespace-nowrap py-2 text-ink-soft">
                      {formatSessionDate(best.date, todayISO)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
```

- [ ] **Step 7: Run the checks**

Run: `npx tsc --noEmit && npm run lint && npm test`
Expected: no type errors, `✔ No ESLint warnings or errors`, all test files pass.

- [ ] **Step 8: Phone and desktop check for Lifts**

Start the demo-mode dev server as in Task 5 Step 6 if it is not running. Create `/tmp/claude-1000/hj-walk/check-t7.mjs`:

```js
// Task 7: Lifts on a 390 × 844 phone, then the unchanged desktop layout.
import { finish, goTab, noSideScroll, open, pause, rec, shot } from "./mobile-lib.mjs";

const { browser, page } = await open({ width: 390, height: 844 });
await goTab(page, "Lifts");
const picker = page.getByRole("button", { name: /^Exercise: / });
rec("T7.1 an Exercise button replaces the side list", (await picker.isVisible()) && (await page.getByRole("navigation", { name: "Exercises" }).count()) === 0);
await picker.click();
const sheet = page.getByRole("dialog", { name: "Exercises" });
await sheet.waitFor();
const groups = await sheet.getByRole("heading", { level: 3 }).allInnerTexts();
rec("T7.2 the sheet groups by split", ["CHEST", "BACK", "LEGS", "SHOULDERS"].every((g) => groups.map((t) => t.toUpperCase()).includes(g)), JSON.stringify(groups));
await sheet.getByRole("button", { name: /^Squat/ }).click();
await pause(300);
rec("T7.3 picking Squat shows Squat and closes the sheet", (await page.getByRole("heading", { level: 2, name: /Squat/ }).count()) === 1 && (await sheet.count()) === 0);
rec("T7.4 no tables on a phone", (await page.locator("main table").count()) === 0);
const rangeY = (await page.getByRole("group", { name: "Chart range" }).boundingBox()).y;
const chartY = (await page.locator("main figure").first().boundingBox()).y;
rec("T7.5 the range buttons sit under the chart", rangeY > chartY, `${rangeY} > ${chartY}`);
const firstRow = await page.locator("main section").nth(1).locator("li").first().innerText();
rec("T7.6 a history row reads 'date · split' then the sets", /·\s*Legs/.test(firstRow) && /×/.test(firstRow), firstRow.replace(/\s+/g, " "));
await noSideScroll(page, "T7.7 Lifts");
await shot(page, "t7-lifts-390");
await browser.close();

const desk = await open({ width: 1280, height: 900, phone: false });
await goTab(desk.page, "Lifts");
rec("T7.8 desktop keeps the side list", await desk.page.getByRole("navigation", { name: "Exercises" }).isVisible());
rec("T7.9 desktop keeps both tables", (await desk.page.locator("main table").count()) === 2);
await finish(desk.browser);
```

Run: `cd /tmp/claude-1000/hj-walk && node check-t7.mjs`
Expected: `PASS T7.1` … `PASS T7.9`, then `ALL PASS`.

- [ ] **Step 9: Commit**

```bash
cd /home/kirito/habit-journal
git add src/lib/workout.ts src/lib/workout.lifts.test.ts src/components/lifts/ExercisePicker.tsx src/components/lifts/LiftsView.tsx
git commit -m "$(cat <<'EOF'
Give Lifts a phone layout: an exercise sheet and stacked rows

On a phone the exercise list becomes an "Exercise: <name> ▾" button that
opens a sheet grouped by split, each exercise with its best and last date.
The chart takes the full width with the range buttons under it, and
History and Personal bests stack into rows, so nothing scrolls sideways.
The best and date labels move into workout.ts so the sheet and the view
share them.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: Weekly, Journal, Consistency and Manage habits on phones; README; full walkthrough

**Files:**
- Modify: `src/components/weekly/WeeklyView.tsx` (imports, lines 33–34, 57–66, 103–107, 163–183)
- Modify: `src/components/journal/JournalView.tsx:106-119`
- Modify: `src/components/consistency/ConsistencyView.tsx:100`
- Modify: `src/components/habits/ScheduleEditor.tsx:93`, `:118`, `:203`
- Modify: `src/components/habits/HabitManager.tsx` (imports, lines 50, 82–101, 293–296, 527)
- Modify: `README.md` (Views → new Phone section, Tests, Layout)
- Create (outside the repo): `/tmp/claude-1000/hj-walk/walk-phone.mjs`, `/tmp/claude-1000/hj-walk/walk-desktop.mjs`

**Interfaces:**
- Consumes:
  - `Modal` `variant="full"` and `Button` `size="lg"` (Task 5). `useIsPhone()`, `pt-safe`, `pb-safe` and the 16 px input rule (Task 1).
  - For the walkthrough, the names from Tasks 1–7:
    - the bottom bar is the last `role="tablist"`, with slot texts Today, Grid, Lifts/Weekly, Journal and More;
    - the More sheet is a `dialog` that shows Weekly, Consistency, Manage habits, the theme buttons (Warm paper, Light, Dark, Midnight), Vibration, Rest timer, the email and Sign out;
    - `meta[name="theme-color"]`;
    - the phone header label "Thu, Dec 17" on Today and "Dec 14 – 20" on Grid;
    - `WeekGrid` cells reuse the `HabitCell` aria-labels (`"Meditation, Thursday, December 17. …"`);
    - QuickSheet is a `dialog`;
    - the `role="timer"` "Rest timer" pill and the "Rest length" group;
    - the `Exercise: <name>` picker.
- Produces: no new exports. The phone layouts of Weekly, Journal, Consistency and Manage habits; the README "Phone" section; two walkthrough scripts.

- [ ] **Step 1: Fit the Weekly table in 390 px**

In `src/components/weekly/WeeklyView.tsx`:

Replace:

```tsx
import type { EntryMap } from "@/lib/hooks/useHabitData";
```

with:

```tsx
import type { EntryMap } from "@/lib/hooks/useHabitData";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
```

Replace:

```tsx
export function WeeklyView({
```

with:

```tsx
// A 390 px phone: a 96 px habit column, seven day columns of about 32 px,
// and a 42 px week column. Nothing scrolls sideways.
const PHONE_COLUMNS = "96px repeat(7, minmax(0, 1fr)) 42px";

export function WeeklyView({
```

Replace:

```tsx
  const days = useMemo(() => weekDays(weekStartISO), [weekStartISO]);
  const todayISO = today();
```

with:

```tsx
  const days = useMemo(() => weekDays(weekStartISO), [weekStartISO]);
  const todayISO = today();
  const isPhone = useIsPhone();
```

Replace:

```tsx
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="overflow-x-auto quiet-scroll">
        <div
          className="grid min-w-[660px] overflow-hidden rounded-sm border border-line bg-surface"
          style={{
            gridTemplateColumns: "minmax(172px, 1.3fr) repeat(7, minmax(54px, 1fr)) minmax(64px, 0.9fr)",
          }}
        >
          <div className="border-b border-r border-line px-4 py-2.5 text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">
            Habit
          </div>
```

with:

```tsx
    <div className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6 sm:py-8">
      <div className="overflow-x-auto quiet-scroll">
        <div
          className={`grid overflow-hidden rounded-sm border border-line bg-surface ${
            isPhone ? "" : "min-w-[660px]"
          }`}
          style={{
            gridTemplateColumns: isPhone
              ? PHONE_COLUMNS
              : "minmax(172px, 1.3fr) repeat(7, minmax(54px, 1fr)) minmax(64px, 0.9fr)",
          }}
        >
          <div
            className={`border-b border-r border-line py-2.5 text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted ${
              isPhone ? "px-2" : "px-4"
            }`}
          >
            Habit
          </div>
```

Replace:

```tsx
                <div className="flex items-center gap-2 border-b border-r border-line px-4 py-2">
                  <HabitBadge imagePath={habit.image_path} color={habit.color} size={20} />
                  <span className="truncate text-[14.5px] font-medium text-ink">{habit.name}</span>
                </div>
```

with:

```tsx
                <div
                  className={`flex items-center border-b border-r border-line py-2 ${
                    isPhone ? "gap-1.5 px-2" : "gap-2 px-4"
                  }`}
                >
                  <HabitBadge imagePath={habit.image_path} color={habit.color} size={20} />
                  <span
                    className={`truncate font-medium text-ink ${isPhone ? "text-[13px]" : "text-[14.5px]"}`}
                  >
                    {habit.name}
                  </span>
                </div>
```

Replace:

```tsx
                <div
                  className="flex h-12 items-center justify-center gap-1 border-b border-line px-2"
```

with:

```tsx
                <div
                  className={`flex h-12 items-center justify-center gap-1 border-b border-line ${
                    isPhone ? "px-0.5" : "px-2"
                  }`}
```

Replace:

```tsx
                      <span className="tabular text-[13px] font-semibold" style={{ color }}>
                        {formatAmount(week.done)}/{formatAmount(week.total)}
                      </span>
                      {week.complete && (
                        <CheckIcon className="h-[15px] w-[15px]" style={{ color }} />
                      )}
```

with:

```tsx
                      <span
                        className={`tabular font-semibold ${isPhone ? "text-[12px]" : "text-[13px]"}`}
                        style={{ color }}
                      >
                        {formatAmount(week.done)}/{formatAmount(week.total)}
                      </span>
                      {/* 42 px holds "15/15" but not the tick beside it; done ≥ total says it. */}
                      {week.complete && !isPhone && (
                        <CheckIcon className="h-[15px] w-[15px]" style={{ color }} />
                      )}
```

Dry run at 390 px. The page padding is `px-3`, so 390 − 24 = 366 px. The grid has a 1 px border each side, so the tracks get 364 px. That is 96 + 42 = 138 px for the fixed columns and (364 − 138) / 7 = 32.3 px per day. The day cell's 18 px ✓ and a label such as "C·B" (12.5 px) fit. At 412 px each day gets 35.4 px. On desktop the grid keeps `min-w-[660px]` and the old template, and `px-3` applies only below 640 px.

- [ ] **Step 2: Give the Journal filter the full width on phones**

In `src/components/journal/JournalView.tsx`, replace:

```tsx
      <div className="flex items-center justify-between gap-4 pb-5">
```

with:

```tsx
      {/* On a phone the filter takes the full width, above the count. */}
      <div className="flex flex-col-reverse gap-3 pb-5 md:flex-row md:items-center md:justify-between md:gap-4">
```

Replace:

```tsx
        <label className="flex items-center gap-2 text-[14px] text-muted">
          <span className="sr-only sm:not-sr-only">Habit</span>
          <select
            value={habitFilter}
            onChange={(event) => setHabitFilter(event.target.value)}
            aria-label="Filter by habit"
            className="h-8 rounded-sm border border-line-strong bg-surface px-2 text-[14px] text-ink transition-colors duration-150 hover:bg-sunken"
          >
```

with:

```tsx
        <label className="flex w-full items-center gap-2 text-[14px] text-muted md:w-auto">
          <span className="sr-only sm:not-sr-only">Habit</span>
          <select
            value={habitFilter}
            onChange={(event) => setHabitFilter(event.target.value)}
            aria-label="Filter by habit"
            className="h-11 w-full rounded-sm border border-line-strong bg-surface px-2 text-[16px] text-ink transition-colors duration-150 hover:bg-sunken md:h-8 md:w-auto md:text-[14px]"
          >
```

At 768 px and wider every `md:` class puts back the old value: `flex-row items-center justify-between gap-4`, `w-auto`, `h-8` and `text-[14px]`.

- [ ] **Step 3: Tighten the Consistency padding**

In `src/components/consistency/ConsistencyView.tsx`, replace:

```tsx
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
```

with:

```tsx
    <div className="mx-auto w-full max-w-4xl px-3 py-6 sm:px-6 sm:py-8">
```

The month bars are `flex-1`, so they already fit. On a 390 px phone each of 31 days gets (366 − 30 × 3) / 31 ≈ 8.9 px.

- [ ] **Step 4: Wrap the schedule controls and make the day toggles 44 px**

In `src/components/habits/ScheduleEditor.tsx`, replace:

```tsx
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
```

with:

```tsx
      {/* On a phone each control takes its own row. */}
      <div className="flex flex-col items-start gap-2 md:flex-row md:flex-wrap md:items-center">
        <Segmented
```

Replace:

```tsx
                className={`h-8 min-w-[44px] rounded-sm border px-2 text-[13px] font-medium transition-colors duration-150 ${
```

with:

```tsx
                className={`h-11 min-w-[44px] rounded-sm border px-2 text-[13px] font-medium transition-colors duration-150 md:h-8 ${
```

In `Segmented`, replace:

```tsx
            className={`rounded-xs px-2.5 py-1 text-[13.5px] font-medium transition-colors duration-150 ${
```

with:

```tsx
            className={`h-11 rounded-xs px-3 text-[13.5px] font-medium transition-colors duration-150 md:h-auto md:px-2.5 md:py-1 ${
```

- [ ] **Step 5: Open Manage habits as a full-height sheet on phones**

In `src/components/habits/HabitManager.tsx`:

Replace:

```tsx
import { cleanSettings, formatAmount, settingsProblem, weekdaysLabel } from "@/lib/schedule";
```

with:

```tsx
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { cleanSettings, formatAmount, settingsProblem, weekdaysLabel } from "@/lib/schedule";
```

Replace:

```tsx
  const titleId = useId();
  const [newName, setNewName] = useState("");
```

with:

```tsx
  const titleId = useId();
  const isPhone = useIsPhone();
  const [newName, setNewName] = useState("");
```

(The hook sits above `if (!open) return null;`, so the hook order never changes.)

Replace:

```tsx
    <Modal open onClose={onClose} labelledBy={titleId}>
      <div className="flex min-h-full flex-col">
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
```

with:

```tsx
    <Modal open onClose={onClose} labelledBy={titleId} variant={isPhone ? "full" : "drawer"}>
      <div
        className={isPhone ? "flex min-h-0 flex-1 flex-col pt-safe pb-safe" : "flex min-h-full flex-col"}
      >
        <div
          className={`flex shrink-0 items-start justify-between gap-3 border-b border-line py-4 ${
            isPhone ? "px-4" : "px-5"
          }`}
        >
```

Replace:

```tsx
            aria-label="Close habit manager"
            className="-mr-1.5 flex h-8 w-8 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
```

with:

```tsx
            aria-label="Close habit manager"
            className={`flex items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink ${
              isPhone ? "-mr-3 h-11 w-11" : "-mr-1.5 h-8 w-8"
            }`}
```

Replace:

```tsx
        <div className="flex-1 px-5 py-5">
```

with:

```tsx
        <div
          className={
            isPhone
              ? "quiet-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5"
              : "flex-1 px-5 py-5"
          }
        >
```

Replace:

```tsx
        <div className="sticky bottom-0 border-t border-line bg-surface px-5 py-3.5">
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
```

with:

```tsx
        <div
          className={
            isPhone
              ? "flex h-14 shrink-0 items-center border-t border-line bg-surface px-4"
              : "sticky bottom-0 border-t border-line bg-surface px-5 py-3.5"
          }
        >
          <Button variant="secondary" size={isPhone ? "lg" : "md"} onClick={onClose}>
            Done
          </Button>
```

In `IconButton`, replace:

```tsx
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-sm transition-colors duration-150 disabled:opacity-30 ${
```

with:

```tsx
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-sm transition-colors duration-150 disabled:opacity-30 md:h-8 md:w-8 ${
```

A habit row at 390 px is 358 px wide inside `px-4`. The picture takes 42 px, the three 44 px buttons take 132 px, and two `gap-2` gaps take 16 px. That leaves 168 px for the name.

- [ ] **Step 6: Run the checks**

Run: `npx tsc --noEmit && npm run lint && npm test`
Expected: no type errors, `✔ No ESLint warnings or errors`, all test files pass.

- [ ] **Step 7: Add the Phone section to the README**

In `README.md`, replace:

```markdown
A tap on a past or today cell ticks it in place (see *Quick ticks*). The ⤢
corner button opens the entry drawer: completion toggle, amount, workout log,
photos, notes, save, delete. `Cmd/Ctrl + Enter` saves.

## Running it
```

with:

```markdown
A tap on a past or today cell ticks it in place (see *Quick ticks*). The ⤢
corner button opens the entry drawer: completion toggle, amount, workout log,
photos, notes, save, delete. `Cmd/Ctrl + Enter` saves.

## Phone

Below 768 px the app switches to a phone layout. One hook, `useIsPhone()`,
decides it in JS, and CSS uses Tailwind's `md:` breakpoint at the same width,
so the two agree. At 768 px and wider nothing changes.

- **Bottom tabs** — Today · Grid · Lifts · Journal · More. While no habit
  tracks workouts, the Lifts slot shows Weekly. More holds Weekly,
  Consistency, Manage habits, the Look settings, the phone switches and Sign
  out. The header is one row: ‹ period › and Today.
- **Week pages** — the Grid shows one Monday–Sunday week, seven columns across
  the screen. Swipe or ‹ › for another week. One tap ticks a plain habit; a
  habit with splits or an amount opens a small sheet; a 500 ms long-press opens
  the entry. The Detailed grid is desktop only.
- **Swipe** — on Today a sideways swipe moves one day: left is the next day,
  right the previous one. A swipe counts when the finger moves at least 60 px,
  at least 1.5 times as far sideways as up or down, within 600 ms. Anything
  else is a scroll. A swipe that starts in a text field, or on a row of chips
  or an amount control, is ignored; one that starts on a card or a cell
  counts, and never presses it.
- **Entry sheet** — the entry opens full height. The header and the Save row
  stay put while the body scrolls. Set rows have 44 px − / + and ✓ buttons,
  and the weight and reps fields open number keypads.
- **Haptics** — a short buzz on a quick tick, a split chip and a logged set,
  and a long one when a rest ends. The Vibration switch in More turns them
  off. iPhone browsers have no vibration API, so they stay silent.
- **Rest timer** — ✓ on a set starts a 90 s rest. A pill above the tab bar
  shows the count, +30 s and Stop. Tap the time to pick 1:00, 1:30, 2:00 or
  3:00; the pick restarts the rest and is kept for the next set. The store
  keeps the end time, not a counter, so a reload or a phone that slept shows
  the right time. At 0 it buzzes and reads "Rest done" for 5 seconds. The Rest
  timer switch is in More, and on a desktop in the Look menu, where the pill
  sits bottom-left.
- **Known limit** — while the screen is locked or the browser is in the
  background, the page cannot buzz at 0. It shows the right time when you come
  back. A locked-screen alert needs notifications, which come in a later piece.

Inputs are 16 px on phones, so iOS does not zoom in on focus. The layout keeps
clear of the notch and the gesture bar (`viewport-fit=cover` and
`env(safe-area-inset-*)`), and the browser bar takes the theme's page colour
through `<meta name="theme-color">`.

## Running it
```

- [ ] **Step 8: Update the README Tests and Layout sections**

In `README.md`, replace:

```markdown
`npm test` runs Vitest over the `*.test.ts` files that sit next to the code in
`src/lib`. They cover the pure logic: schedule scoring and streaks, week
boundaries across months and years, the quick-tick merge and the untick rule,
last session, PRs, volume and lift points, and the normalizers that read old
rows. The suite needs Node ^20.19 or >=22.12, because Vite 7, which Vitest runs
on, needs it. The UI has no automated tests. Check it in demo mode in a
browser, at desktop and phone width.
```

with:

```markdown
`npm test` runs Vitest over the `*.test.ts` files that sit next to the code in
`src/lib`. They cover the pure logic: schedule scoring and streaks, week
boundaries across months and years, the quick-tick merge and the untick rule,
last session, PRs, volume and lift points, the normalizers that read old rows,
the swipe rule, week pages, the rest-timer maths and store, and haptics. The
suite needs Node ^20.19 or >=22.12, because Vite 7, which Vitest runs on, needs
it. The UI has no automated tests. Check it in demo mode in a browser, at
desktop and phone width.
```

Replace:

```
    calendar/              CalendarGrid, CalendarHeader, HabitCell, DayTotalChart,
                           QuickPopover, MonthSelector
    entries/               EntryDialog, AmountInput, QuickControls, WorkoutLog,
                           PhotoUploader, NotesEditor, EntryPhoto
    habits/                HabitManager, ScheduleEditor, EmptyState
    today/                 TodayView
    lifts/                 LiftsView, LiftChart
    journal/  weekly/  consistency/
    ui/                    Button, Modal, Toast, Skeleton, ViewSwitcher, icons
  lib/
    dates.ts               calendar-day helpers (ISO strings, never timestamps)
```

with:

```
    calendar/              CalendarGrid, CalendarHeader, HabitCell, DayTotalChart,
                           QuickPopover, MonthSelector, WeekGrid, QuickSheet
    entries/               EntryDialog, AmountInput, QuickControls, WorkoutLog,
                           PhotoUploader, NotesEditor, EntryPhoto, RestTimerPill
    habits/                HabitManager, ScheduleEditor, EmptyState
    today/                 TodayView
    lifts/                 LiftsView, LiftChart, ExercisePicker
    journal/  weekly/  consistency/
    ui/                    Button, Modal, Toast, Skeleton, ViewSwitcher, icons,
                           BottomTabBar, MoreSheet, RestTimerSetting
  lib/
    dates.ts               calendar-day helpers (ISO strings, never timestamps), week pages
```

Replace:

```
    stats.ts               completion percentage, current streak, best streak
    *.test.ts              Vitest unit tests, next to the code they cover
    data/                  HabitStore interface + Supabase and browser-local impls
    hooks/useHabitData.ts  habits, entries, exercises; optimistic writes, in-memory lookup
    supabase/client.ts
```

with:

```
    stats.ts               completion percentage, current streak, best streak
    gestures.ts            the swipe rule: 60 px, mostly sideways, within 600 ms
    haptics.ts             vibration patterns; silent when the setting is off
    restTimer.ts           rest-timer maths: time left, done, clock text, +30 s
    *.test.ts              Vitest unit tests, next to the code they cover
    data/                  HabitStore interface + Supabase and browser-local impls
    hooks/useHabitData.ts  habits, entries, exercises; optimistic writes, in-memory lookup
    hooks/useIsPhone.ts    true below 768 px, false on the first render
    hooks/useSwipe.ts      touch handlers that feed the swipe rule
    store/                 persisted zustand stores: settings, rest timer
    supabase/client.ts
```

- [ ] **Step 9: Full checks and the production build**

Stop any dev server first, because `next build` and `next dev` share `.next`: `pkill -f "next dev -p 3100"` (it is fine if nothing matches).

Run: `npm test && npx tsc --noEmit && npm run lint && npm run build`
Expected:
- all test files pass;
- no type errors;
- `✔ No ESLint warnings or errors`;
- the build ends with the route table (`○ /`) and no `Failed to compile`.

- [ ] **Step 10: Write the phone walkthrough**

Create `/tmp/claude-1000/hj-walk/walk-phone.mjs`:

```js
// Phone walkthrough for the mobile website (spec §5). Demo mode only.
// Usage: node walk-phone.mjs 390 844   or   node walk-phone.mjs 412 915
import {
  finish, goTab, headerText, inputsAtLeast16, longPress, noSideScroll, open,
  openGymEntry, pause, rec, shot, swipe, swipeSpot,
} from "./mobile-lib.mjs";

const width = Number(process.argv[2] ?? 390);
const height = Number(process.argv[3] ?? 844);
const W = `${width}`;
const { browser, page, cdp } = await open({ width, height });
const bar = page.getByRole("tablist").last();
const barText = async () => (await bar.innerText()).replace(/\s+/g, " ");
const dialog = page.getByRole("dialog");
const closeSheets = async () => {
  for (let i = 0; i < 3 && (await dialog.count()) > 0; i += 1) {
    await page.keyboard.press("Escape");
    await pause(300);
  }
};
const header = () => headerText(page);
const themeColor = () =>
  page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute("content"));

// 1. Shell: the bottom bar and a one-row header.
const bb = await bar.boundingBox();
rec(`${W} 1.1 bar reads Today · Grid · Lifts · Journal · More`, /Today.*Grid.*Lifts.*Journal.*More/.test(await barText()), await barText());
rec(`${W} 1.2 bar sits on the bottom edge`, bb.y + bb.height >= height - 8, JSON.stringify(bb));
rec(`${W} 1.3 no "Habit Journal" title row`, !(await page.getByRole("heading", { name: "Habit Journal" }).isVisible()));
const hb = await page.locator("header").first().boundingBox();
rec(`${W} 1.4 the header is one row (≤ 64 px)`, hb.height <= 64, String(hb.height));

// 2. Today: swipe between days; a vertical or slow drag does nothing.
rec(`${W} 2.1 Today opens on Thu, Dec 17`, (await header()).includes("Dec 17"), await header());
await noSideScroll(page, `${W} 2.2 Today`);
await inputsAtLeast16(page, `${W} 2.3 Today`);
let spot = await swipeSpot(page);
await swipe(cdp, { x: spot.x + 80, y: spot.y, dx: -160 });
rec(`${W} 2.4 swipe left → Fri, Dec 18`, (await header()).includes("Dec 18"), await header());
await swipe(cdp, { x: spot.x - 80, y: spot.y, dx: 160 });
await swipe(cdp, { x: spot.x - 80, y: spot.y, dx: 160 });
rec(`${W} 2.5 two swipes right → Wed, Dec 16`, (await header()).includes("Dec 16"), await header());
await swipe(cdp, { x: spot.x, y: spot.y + 150, dx: 20, dy: -200 });
rec(`${W} 2.6 a vertical drag keeps Dec 16`, (await header()).includes("Dec 16"), await header());
await swipe(cdp, { x: spot.x + 80, y: spot.y, dx: -160, ms: 900 });
rec(`${W} 2.7 a 900 ms drag keeps Dec 16`, (await header()).includes("Dec 16"), await header());
await page.getByRole("button", { name: "Today", exact: true }).click();
await pause(300);
rec(`${W} 2.8 Today returns to Dec 17`, (await header()).includes("Dec 17"), await header());
await shot(page, `walk-${W}-today`);

// 3. Grid: week pages, a quick tick with Undo, QuickSheet, long-press.
await goTab(page, "Grid");
rec(`${W} 3.1 Grid shows Dec 14 – 20`, /Dec 14\s*–\s*20/.test(await header()), await header());
const meditation = page.locator('main button[aria-label^="Meditation, "]');
rec(`${W} 3.2 one week: 7 Meditation cells`, (await meditation.count()) === 7, String(await meditation.count()));
await noSideScroll(page, `${W} 3.3 Grid`);
spot = await swipeSpot(page);
await swipe(cdp, { x: spot.x + 80, y: spot.y, dx: -160 });
rec(`${W} 3.4 swipe left → Dec 21 – 27`, /Dec 21\s*–\s*27/.test(await header()), await header());
await page.getByRole("button", { name: "Today", exact: true }).click();
await pause(300);
rec(`${W} 3.5 Today → Dec 14 – 20`, /Dec 14\s*–\s*20/.test(await header()), await header());
const medToday = page.locator('main button[aria-label^="Meditation, Thursday, December 17."]');
const pressed = await medToday.getAttribute("aria-pressed");
await page.evaluate(() => (window.__buzz = []));
await medToday.tap();
await pause(400);
rec(`${W} 3.6 a tap toggles Meditation and offers Undo`, (await medToday.getAttribute("aria-pressed")) !== pressed && (await page.getByRole("button", { name: "Undo" }).isVisible()));
rec(`${W} 3.7 the tap buzzes 12 ms`, (await page.evaluate(() => window.__buzz)).includes(12));
await page.getByRole("button", { name: "Undo" }).click();
await pause(800);
rec(`${W} 3.8 Undo puts it back`, (await medToday.getAttribute("aria-pressed")) === pressed);
await page.locator('main button[aria-label^="Gym, Thursday, December 17."]').tap();
await pause(400);
rec(`${W} 3.9 Gym opens the QuickSheet with split chips`, (await dialog.isVisible()) && (await dialog.getByRole("checkbox", { name: /Chest/ }).count()) > 0);
await shot(page, `walk-${W}-quicksheet-gym`);
await closeSheets();
await page.locator('main button[aria-label^="DSA, Thursday, December 17."]').tap();
await pause(400);
rec(`${W} 3.10 DSA opens the QuickSheet with an amount`, (await dialog.isVisible()) && (await dialog.locator("input[type=number]").count()) === 1);
await inputsAtLeast16(page, `${W} 3.11 QuickSheet`);
await closeSheets();
await longPress(cdp, page.locator('main button[aria-label^="Read, Thursday, December 17."]'));
// The entry, not the QuickSheet: only the entry has Save.
rec(
  `${W} 3.12 a long-press opens the Read entry`,
  (await dialog.getByRole("heading", { name: /Read/ }).count()) > 0 &&
    (await dialog.getByRole("button", { name: "Save" }).count()) === 1,
);
await closeSheets();
await shot(page, `walk-${W}-grid`);

// 4. Entry sheet and the rest timer.
const sheet = await openGymEntry(page);
const box = await sheet.boundingBox();
rec(`${W} 4.1 the entry fills the screen`, box.y === 0 && box.height === height && box.width === width, JSON.stringify(box));
const save = sheet.getByRole("button", { name: "Save" });
const title = sheet.getByRole("heading", { name: /Gym/ });
const before = [(await save.boundingBox()).y, (await title.boundingBox()).y];
const scrolled = await sheet.evaluate((el) => {
  const body = [...el.querySelectorAll("div")].find(
    (d) => getComputedStyle(d).overflowY === "auto" && d.scrollHeight > d.clientHeight,
  );
  if (!body) return 0;
  body.scrollTop = 600;
  return body.scrollTop;
});
await pause(200);
const after = [(await save.boundingBox()).y, (await title.boundingBox()).y];
rec(`${W} 4.2 header and footer stay put while the body scrolls`, scrolled > 0 && before.join() === after.join(), `${scrolled} ${before} ${after}`);
const log = sheet.getByRole("button", { name: "Log set 1", exact: true }).first();
await log.scrollIntoViewIfNeeded();
const lb = await log.boundingBox();
rec(`${W} 4.3 ✓ is 44 × 44`, Math.round(lb.width) === 44 && Math.round(lb.height) === 44, JSON.stringify(lb));
await inputsAtLeast16(page, `${W} 4.4 entry sheet`);
await page.evaluate(() => (window.__buzz = []));
await log.click();
const pill = page.getByRole("timer", { name: "Rest timer" });
await pill.waitFor();
const time = async () => (await pill.innerText()).replace(/\s+/g, " ");
rec(`${W} 4.5 ✓ starts the rest pill at 1:30`, /Rest 1:(30|29)/.test(await time()), await time());
rec(`${W} 4.6 ✓ buzzes 18 ms`, (await page.evaluate(() => window.__buzz)).includes(18));
await pause(1500);
rec(`${W} 4.7 the pill counts down`, /Rest 1:2[78]/.test(await time()), await time());
await pill.getByRole("button", { name: "+30 s" }).click();
rec(`${W} 4.8 +30 s`, /Rest 1:5[78]/.test(await time()), await time());
const pb = await pill.boundingBox();
rec(`${W} 4.9 the pill floats above the footer`, pb.y + pb.height <= (await save.boundingBox()).y);
await shot(page, `walk-${W}-entry-pill`);
await pill.getByRole("button", { name: "Stop" }).click();
rec(`${W} 4.10 Stop clears the pill`, (await pill.count()) === 0);
await sheet.getByRole("button", { name: "Close", exact: true }).click();
await pause(300);

// 5. Lifts.
await goTab(page, "Lifts");
await page.getByRole("button", { name: /^Exercise: / }).click();
const lifts = page.getByRole("dialog", { name: "Exercises" });
await lifts.getByRole("button", { name: /^Squat/ }).click();
await pause(300);
rec(`${W} 5.1 the picker sheet selects Squat`, (await page.getByRole("heading", { level: 2, name: /Squat/ }).count()) === 1);
rec(`${W} 5.2 history and bests stack (no tables)`, (await page.locator("main table").count()) === 0);
await noSideScroll(page, `${W} 5.3 Lifts`);
await shot(page, `walk-${W}-lifts`);

// 6. Journal.
await goTab(page, "Journal");
const filter = await page.getByLabel("Filter by habit").boundingBox();
rec(`${W} 6.1 the habit filter is full width`, filter.width >= width - 2 * 16 - 2, JSON.stringify(filter));
await noSideScroll(page, `${W} 6.2 Journal`);
await inputsAtLeast16(page, `${W} 6.3 Journal`);

// 7. More: theme colour, Weekly, Consistency.
await goTab(page, "More");
const more = page.getByRole("dialog");
const moreText = (await more.innerText()).replace(/\s+/g, " ");
rec(
  `${W} 7.1 More lists views, Manage habits, Look, Phone switches, account`,
  ["Weekly", "Consistency", "Manage habits", "Vibration", "Rest timer", "walk@example.com", "Sign out"].every((t) => moreText.includes(t)),
  moreText,
);
rec(`${W} 7.2 theme-color starts warm`, (await themeColor()) === "#faf8f4", await themeColor());
for (const [label, hex] of [["Dark", "#17181c"], ["Midnight", "#0d1117"], ["Light", "#f7f8fa"], ["Warm paper", "#faf8f4"]]) {
  await more.getByRole("button", { name: label, exact: true }).click();
  await pause(200);
  rec(`${W} 7.3 ${label} → ${hex}`, (await themeColor()) === hex, await themeColor());
}
await more.getByText("Weekly", { exact: true }).click();
await pause(400);
await closeSheets();
rec(`${W} 7.4 Weekly opens on this week`, (await header()).includes("Dec 14"), await header());
await noSideScroll(page, `${W} 7.5 Weekly`);
await shot(page, `walk-${W}-weekly`);
await goTab(page, "More");
await page.getByRole("dialog").getByText("Consistency", { exact: true }).click();
await pause(400);
await closeSheets();
await noSideScroll(page, `${W} 7.6 Consistency`);

// 8. Manage habits: full-height sheet, 44 px toggles, and the Lifts/Weekly slot swap.
const manager = page.getByRole("dialog", { name: "Manage habits" });
const openManager = async () => {
  await goTab(page, "More");
  await page.getByRole("dialog").getByText("Manage habits", { exact: true }).click();
  await manager.waitFor();
};
await openManager();
const mb = await manager.boundingBox();
rec(`${W} 8.1 Manage habits fills the screen`, mb.y === 0 && mb.height === height, JSON.stringify(mb));
await manager.getByRole("button", { name: "Mon · Wed · Fri · Tick" }).click();
const toggles = manager.getByRole("group", { name: "Schedule for Swim: days" }).getByRole("button");
const heights = await toggles.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
rec(`${W} 8.2 the 7 day toggles are ≥ 44 px`, heights.length === 7 && heights.every((h) => h >= 44), JSON.stringify(heights));
const whenY = (await manager.getByRole("radiogroup", { name: "Schedule for Swim: when" }).boundingBox()).y;
const whatY = (await manager.getByRole("radiogroup", { name: "Schedule for Swim: what to track" }).boundingBox()).y;
rec(`${W} 8.3 the two segmented controls sit on their own rows`, whatY - whenY >= 40, `${whenY} → ${whatY}`);
await inputsAtLeast16(page, `${W} 8.4 Manage habits`);
await shot(page, `walk-${W}-manage`);
const setGymTracking = async (label) => {
  await manager.getByRole("button", { name: "Weekly · 4 subtasks" }).click();
  await manager.getByRole("radiogroup", { name: "Schedule for Gym: what to track" }).getByRole("radio", { name: label }).click();
  await manager.getByRole("button", { name: "Save settings" }).click();
  await pause(400);
  await manager.getByRole("button", { name: "Done" }).click();
  await pause(400);
};
await setGymTracking("Tick");
rec(`${W} 8.5 with no workout habit the Lifts slot shows Weekly`, /Today.*Grid.*Weekly.*Journal.*More/.test(await barText()) && !(await barText()).includes("Lifts"), await barText());
await openManager();
await setGymTracking("Workout");
rec(`${W} 8.6 the Lifts slot comes back`, /Today.*Grid.*Lifts.*Journal.*More/.test(await barText()), await barText());

await finish(browser);
```

- [ ] **Step 11: Write the desktop regression walkthrough**

Create `/tmp/claude-1000/hj-walk/walk-desktop.mjs`:

```js
// Desktop regression at 1280 × 900: the layout from main, unchanged. Demo mode only.
import { finish, goTab, open, openGymEntry, pause, rec, shot } from "./mobile-lib.mjs";

const { browser, page } = await open({ width: 1280, height: 900, phone: false });
rec("D1 the Habit Journal title row shows", await page.getByRole("heading", { name: "Habit Journal" }).isVisible());
const tabs = (await page.getByRole("tablist").last().innerText()).replace(/\s+/g, " ");
rec("D2 header tabs: Today Grid Lifts Journal Weekly Consistency", /Today.*Grid.*Lifts.*Journal.*Weekly.*Consistency/.test(tabs), tabs);
rec("D3 one tablist, no bottom bar", (await page.getByRole("tablist").count()) === 1);

await goTab(page, "Grid");
const cells = await page.locator('main button[aria-label^="Meditation, "]').count();
rec("D4 the Grid is the continuous month stream (> 7 days)", cells > 7, String(cells));
rec("D5 Compact/Detailed switch shows", await page.getByRole("radiogroup", { name: "Grid detail" }).isVisible());
await page.locator('main button[aria-label^="Gym, Thursday, December 17."]').click();
rec("D6 a Gym tap opens the popover", await page.getByRole("dialog", { name: /^Gym, / }).isVisible());
await page.keyboard.press("Escape");
await pause(300);
await shot(page, "walk-desktop-grid");

const sheet = await openGymEntry(page);
const box = await sheet.boundingBox();
rec("D7 the entry is the 460 px side drawer", box.x === 820 && box.width === 460 && box.height === 900, JSON.stringify(box));
await sheet.getByRole("button", { name: "Log set 1", exact: true }).first().click();
const pill = page.getByRole("timer", { name: "Rest timer" });
await pill.waitFor();
const pb = await pill.boundingBox();
rec("D8 the rest pill sits bottom-left", pb.x <= 30 && pb.y + pb.height >= 900 - 30, JSON.stringify(pb));
await pill.getByRole("button", { name: "Stop" }).click();
await sheet.getByRole("button", { name: "Close", exact: true }).click();
await pause(300);

await page.getByRole("button", { name: "Look" }).click();
rec("D9 Look has the Rest timer switch", await page.getByRole("switch", { name: /Rest timer/ }).isVisible());
rec("D10 Look has no Vibration switch", (await page.getByRole("switch", { name: /Vibration/ }).count()) === 0);
await page.keyboard.press("Escape");

await goTab(page, "Lifts");
rec("D11 Lifts keeps its side list and both tables", (await page.getByRole("navigation", { name: "Exercises" }).isVisible()) && (await page.locator("main table").count()) === 2);
await goTab(page, "Journal");
const size = await page.getByLabel("Filter by habit").evaluate((el) => getComputedStyle(el).fontSize);
rec("D12 the Journal filter keeps 14 px", size === "14px", size);
const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
rec("D13 no page-level sideways scroll", !wide);
await finish(browser);
```

- [ ] **Step 12: Run the walkthrough in demo mode**

Start the server in the background:

```bash
cd /home/kirito/habit-journal && NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100 > /tmp/claude-1000/hj-walk/dev.log 2>&1
```

Wait for it:

```bash
curl --retry 60 --retry-connrefused --retry-delay 1 -s -o /dev/null -w "%{http_code}\n" http://localhost:3100
```

Expected: `200`.

Run:

```bash
cd /tmp/claude-1000/hj-walk && node walk-phone.mjs 390 844; node walk-phone.mjs 412 915; node walk-desktop.mjs
```

Expected:
- each phone run prints only `PASS` lines (about 50) and ends with `ALL PASS`;
- the desktop run prints `PASS D1` … `PASS D13` and `ALL PASS`;
- screenshots land in `/tmp/claude-1000/hj-walk/shots/`.

Look at `walk-390-entry-pill.png`, `walk-390-grid.png` and `walk-390-weekly.png`. Nothing should be clipped, overlap the bar, or run off the right edge.

If a check fails, fix the cause in the task that owns it, then re-run all three scripts. Two causes are known in advance:
- `inputs ≥ 16 px` fails for an input that no task sized explicitly (for example `Add exercise, e.g. Bench Press` at 15 px). Then the Task 1 rule in `src/app/globals.css` sits inside an `@layer` and loses to the `text-[15px]` utility. Move `@media (max-width: 767px) { input, select, textarea { font-size: 16px; } }` out of every `@layer` block, so it is unlayered and beats utilities.
- A swipe check (2.4 or 3.4) fails while ‹ › works. Then `swipeSpot` found no point inside the element that carries the `useSwipe` handlers. Check that `TodayView` and `WeekGrid` put the handlers on their outermost element.

Stop the server: `pkill -f "next dev -p 3100"`.

- [ ] **Step 13: Commit**

```bash
cd /home/kirito/habit-journal
git add src/components/weekly/WeeklyView.tsx src/components/journal/JournalView.tsx src/components/consistency/ConsistencyView.tsx src/components/habits/ScheduleEditor.tsx src/components/habits/HabitManager.tsx README.md
git commit -m "$(cat <<'EOF'
Fit Weekly, Journal, Consistency and Manage habits on a phone

Weekly fits 390 px: a 96 px habit column, seven day columns and a narrow
week column, with no sideways scroll. The Journal filter takes the full
width, Consistency has tighter padding, and Manage habits opens full height
with 44 px day toggles and one row per segmented control. The README gains
a Phone section: bottom tabs, week pages, swipe, haptics, the rest timer
and its locked-screen limit.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
EOF
)"
```

---

## Appendix: contracts


Every plan writer MUST use exactly these paths, names, signatures and rules.
If you need something not listed, add it inside your own tasks and say so in your report.

Repo: `/home/kirito/habit-journal`, branch `feature/mobile-website` (from `main` @ 575d76f + spec commit).
Spec (binding): `docs/superpowers/specs/2026-12-17-mobile-website-design.md`.

### Global constraints (copy into the plan header verbatim)

- Stack: Next 15 (app router, client components), React 19, TypeScript strict, Tailwind v4
  (tokens: `text-ink`, `text-ink-soft`, `text-muted`, `bg-surface`, `bg-sunken`, `bg-page`,
  `border-line`, `border-line-strong`, `bg-accent`, `text-accent-strong`, `bg-accent-tint`,
  `text-danger`), zustand 5 (`persist`), supabase-js 2. Path alias `@/` = `src/`.
- Phone layout = viewport width < 768 px. JS decides with `useIsPhone()`; CSS uses Tailwind `md:`.
  At ≥ 768 px the app must look and behave exactly as on `main` (desktop regression).
- Dates are ISO `YYYY-MM-DD` strings; never `new Date("YYYY-MM-DD")`; use `src/lib/dates.ts` helpers.
  Weeks are Monday–Sunday (`weekStart()`).
- No new runtime or dev dependencies. No database change.
- Touch targets on phones ≥ 44 × 44 px. Phone inputs/selects/textareas ≥ 16 px font.
- Match the surrounding code: comment density and tone, naming, Tailwind arbitrary sizes
  (`text-[14px]`), `"use client"` on components.
- Commits: one per task, imperative message in the style of `git log`, last line
  `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` (the implementer model).
- Checks: `npm test`, `npx tsc --noEmit`, `npm run lint`; `npm run build` in the last task.
- Browser checks in DEMO MODE ONLY:
  `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3100`.
  Drive system Chrome with playwright-core 1.57.0 installed in `/tmp/claude-1000/hj-walk`
  (`chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true })`), phone contexts
  `{ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }`
  and `{ width: 412, height: 915 }`. Swipes via CDP `Input.dispatchTouchEvent`. Never add Playwright
  to package.json. Never touch the real Supabase project.

#### Task list (global numbering)

| # | Task | Plan writer |
|---|---|---|
| 1 | Phone foundations: `useIsPhone`, viewport-fit, safe-area + 16 px + touch-action CSS, theme-color, settings `vibration`/`restTimer` | mplan-a |
| 2 | Bottom tab bar, More sheet (incl. both switches), compact phone header, HabitTracker wiring | mplan-a |
| 3 | `classifySwipe` + `useSwipe`, Today swipe, `haptic()` + one call site in `handleQuick` | mplan-a |
| 4 | `weekPage`/`shiftWeek`/`formatWeekShort`, `WeekGrid`, `QuickSheet`, phone Grid path | mplan-a |
| 5 | `Modal` full variant, full-height entry sheet, bigger set controls, keypads | mplan-b |
| 6 | Rest timer: pure maths, store, `RestTimerPill`, auto-start on ✓, `haptic("set")`, desktop Look switch | mplan-b |
| 7 | Lifts phone layout: `ExercisePicker` sheet, stacked history and bests | mplan-b |
| 8 | Weekly/Journal/Consistency/Manage-habits phone tweaks, README, full phone + desktop walkthrough | mplan-b |

### Names, files, signatures

#### Contracts for Task 1
```ts
// src/lib/hooks/useIsPhone.ts
export const PHONE_QUERY = "(max-width: 767px)";
/** False on the server and the first client render; then follows the media query. */
export function useIsPhone(): boolean;

// src/lib/store/settings.ts — added fields (persisted, same store)
vibration: boolean;            // default true
restTimer: boolean;            // default true
setVibration: (on: boolean) => void;
setRestTimer: (on: boolean) => void;

// theme colours (one source; used by layout no-flash script and SettingsSync)
// src/lib/store/settings.ts
export const THEME_COLORS: Record<ThemeKey, string> =
  { warm: "#faf8f4", light: "#f7f8fa", dark: "#17181c", midnight: "#0d1117" };
```
- `layout.tsx` viewport adds `viewportFit: "cover"` and a default `themeColor` ("#faf8f4");
  the NO_FLASH script also sets `meta[name=theme-color]` from the saved theme.
- `SettingsSync` keeps `meta[name=theme-color]` in step with the theme.
- `globals.css`: `body { touch-action: manipulation; }`; a phone rule
  (`@media (max-width: 767px)`) setting `input, select, textarea { font-size: 16px; }`;
  utility classes `pt-safe` (`padding-top: env(safe-area-inset-top)`),
  `pb-safe` (`padding-bottom: env(safe-area-inset-bottom)`), `pl-safe`, `pr-safe`.

#### Contracts for Task 2
```ts
// src/components/ui/BottomTabBar.tsx
export const TAB_BAR_HEIGHT = 56; // px, plus the bottom safe area
export function BottomTabBar(props: {
  view: ViewKey;                      // the visible view
  hasWorkouts: boolean;               // Lifts slot vs Weekly slot
  onChange: (view: ViewKey) => void;
  onMore: () => void;
}): JSX.Element;
// slots: today · grid · (lifts | weekly) · journal · more; "more" is active when `view` is not in the other four.

// src/components/ui/MoreSheet.tsx
export function MoreSheet(props: {
  open: boolean; onClose: () => void;
  view: ViewKey; onViewChange: (view: ViewKey) => void;
  hasWorkouts: boolean;
  onManageHabits: () => void;
  email: string | null; onSignOut: () => void;
}): JSX.Element | null;
// sections: Views (Weekly, Consistency, Lifts when not in the bar) · Manage habits · Look (theme + font) ·
// Phone (Vibration switch → settings.vibration, Rest timer switch → settings.restTimer) · Account.
```
- `CalendarHeader` gains prop `phone: boolean`. When `phone`, it renders only one row:
  ‹ periodLabel › on the left and the Today button on the right (top safe area padding);
  Journal and Lifts show a plain title (no arrows). Desktop rendering unchanged.
- `HabitTracker`: `const isPhone = useIsPhone()`; on phones render `BottomTabBar` + `MoreSheet`,
  pass `phone` to the header, add bottom padding `TAB_BAR_HEIGHT` + safe area to `main`,
  and the Grid period label becomes `formatWeekShort(weekStartISO)` (Task 4 adds the function;
  Task 2 may use `formatWeekRange` until then).

#### Contracts for Task 3
```ts
// src/lib/gestures.ts
export type SwipeInput = { dx: number; dy: number; dt: number };
export const SWIPE = { minDx: 60, ratio: 1.5, maxMs: 600 } as const;
export function classifySwipe(input: SwipeInput): "left" | "right" | null;
// left = finger moved left (dx < 0) → NEXT day/week; right → PREVIOUS.

// src/lib/hooks/useSwipe.ts
export function useSwipe(onSwipe: (dir: "left" | "right") => void, enabled = true): {
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchEnd: (e: React.TouchEvent) => void;
};
// Ignores touches that start inside input, textarea, select, button, [role=checkbox],
// [role=switch], or any element with [data-no-swipe].

// src/lib/haptics.ts
export type HapticKind = "tick" | "set" | "timer";
export const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> =
  { tick: 12, set: 18, timer: [200, 100, 200, 100, 400] };
export function haptic(kind: HapticKind, opts?: { enabled?: boolean; nav?: { vibrate?: (p: number | number[]) => boolean } }): void;
// enabled defaults to useSettings.getState().vibration; nav defaults to globalThis.navigator; never throws.
```
- Today swipe: `TodayView` root gets the `useSwipe` handlers on phones; `left` → `onStepDay(1)`,
  `right` → `onStepDay(-1)`. `TodayView` gains prop `onStepDay: (delta: -1 | 1) => void`;
  HabitTracker passes its existing day-step logic.
- One haptic call site for quick changes: first line of `HabitTracker.handleQuick` → `haptic("tick")`.

#### Contracts for Task 4
```ts
// src/lib/dates.ts additions
export function weekPage(dateISO: ISODate): { start: ISODate; days: ISODate[] }; // Monday-start, 7 days
export function shiftWeek(startISO: ISODate, delta: number): ISODate;           // ± delta weeks
export function formatWeekShort(startISO: ISODate): string; // "Dec 14 – 20", "Dec 28 – Jan 3"

// src/components/calendar/WeekGrid.tsx
export function WeekGrid(props: {
  habits: Habit[]; weekStartISO: ISODate;
  entryMap: EntryMap; subtasksByHabit: Record<string, Subtask[]>;
  onOpenCell: (habitId: string, date: ISODate) => void;
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  onStepWeek: (delta: -1 | 1) => void;   // swipe
}): JSX.Element;

// src/components/calendar/QuickSheet.tsx
export function QuickSheet(props: {
  habit: Habit; date: ISODate; entry: HabitEntry | undefined; subtasks: Subtask[];
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  onOpen: (habitId: string, date: ISODate) => void;
  onClose: () => void;
}): JSX.Element;   // same controls as QuickPopover, inside the Modal as a short bottom sheet
```
- `HabitCell` gains `showCorner?: boolean` (default `true`); `WeekGrid` passes `false`.
- `DayTotalChart` is reused with the 7 days, `height={120}`; no resize handle on phones.
- HabitTracker: on phones, `view === "grid"` renders `WeekGrid` with the shared `weekStartISO`
  state (the Weekly view already owns it); ‹ › and swipe call the same week step; Today
  sets it to `weekStart(today())`.

#### Contracts for Task 5
- `Modal` gains `variant?: "drawer" | "full"` (default `"drawer"` = today's behaviour).
  `"full"`: on phones a full-height sheet (`h-[100dvh]`, no rounded top), children own their
  fixed header/footer; at ≥ 768 px `"full"` renders exactly like `"drawer"`.
- `EntryDialog` and `HabitManager` pass `variant={isPhone ? "full" : "drawer"}`.
- `EntryDialog` on phones: fixed header (picture, name, date, Close) with `pt-safe`; body
  `flex-1 overflow-y-auto`; fixed footer (Save, Close, Delete) with `pb-safe`.
- `WorkoutLog` set rows on phones: −/+ and ✓ buttons `h-11 w-11`; weight input
  `inputMode="decimal"`, reps `inputMode="numeric"`, both 16 px.

#### Contracts for Task 6
```ts
// src/lib/restTimer.ts
export const REST_CHOICES = [60, 90, 120, 180] as const;
export type RestSeconds = (typeof REST_CHOICES)[number];
export function remaining(endsAt: number | null, now: number): number; // whole seconds, Math.ceil, ≥ 0; null → 0
export function isDone(endsAt: number | null, now: number): boolean;   // endsAt !== null && now >= endsAt
export function formatClock(seconds: number): string;                 // 72 → "1:12", 5 → "0:05"
export function extend(endsAt: number | null, now: number, by?: number): number; // null/done → now+by*1000, else endsAt+by*1000; by default 30

// src/lib/store/restTimer.ts (zustand persist, name "habit-journal/rest-timer")
export const useRestTimer: UseBoundStore<{
  endsAt: number | null; seconds: RestSeconds;
  start: (now?: number) => void;      // endsAt = now + seconds*1000
  addThirty: (now?: number) => void;  // endsAt = extend(endsAt, now)
  stop: () => void;                   // endsAt = null
  setSeconds: (s: RestSeconds) => void;
}>;

// src/components/entries/RestTimerPill.tsx
export function RestTimerPill(): JSX.Element | null; // mounted once in HabitTracker
```
- Auto-start: in `WorkoutLog`, when ✓ turns an unconfirmed set into a confirmed one:
  `haptic("set")`, and `if (useSettings.getState().restTimer) useRestTimer.getState().start()`.
- Pill position: phones fixed above the bottom bar (`bottom: TAB_BAR_HEIGHT + safe area + 8px`);
  desktop bottom-left. At 0: `haptic("timer")`, "Rest done" for 5 s, then `stop()`.
- Desktop `SettingsMenu` gains a Rest timer switch (Vibration not shown on desktop).

#### Contracts for Task 7
```ts
// src/components/lifts/ExercisePicker.tsx
export function ExercisePicker(props: {
  groups: LiftGroup[]; selectedId: string | null;
  onSelect: (exerciseId: string) => void;
}): JSX.Element; // the "Exercise: <name> ▾" button + its bottom sheet (Modal)
```
- `LiftsView` on phones: `ExercisePicker` replaces the left list; chart full width; range
  buttons under the chart; History and Personal bests render as stacked rows (no table).

#### Contracts for Task 8
- Weekly: phone habit column ~100 px with picture + truncated name; 7 day columns + narrow Week
  column fit 390 px without horizontal scroll.
- Journal: full-width habit filter on phones. Consistency: tighter padding on phones.
- Manage habits: full-height sheet (Task 5's variant), segmented controls wrap, day toggles ≥ 44 px.
- README: a "Phone" section (bottom tabs, week pages, swipe, haptics, rest timer, the locked-screen
  limit) and the Layout tree additions.
- Final checkpoint: full checks + `npm run build`; phone walkthrough at 390 × 844 and 412 × 915 per
  spec §5 (no horizontal overflow on any view, all inputs ≥ 16 px, swipes, QuickSheet, entry sheet
  header/footer fixed, rest timer, Lifts picker, theme-color); desktop regression at 1280 px.

### Contract additions made while writing the plan

- From part a: `THEME_COLORS` lives in `src/lib/themeColors.ts` (re-exported by the settings store); `useIsPhone` uses `useSyncExternalStore`; `useSwipe(onSwipe, enabled, ignore = SWIPE_IGNORE)` with `SWIPE_IGNORE = "input, textarea, select, [contenteditable], [data-no-swipe]"`; `barViews`, `VIEW_LABELS`, `LookOptions`, `SwitchRow`, `formatDayShort`; the More sheet never lists Lifts; phone toasts sit at the top; amount changes do not buzz; `QuickChip` is 44 px tall on phones.
- From part b: `ModalVariant`; `Button` size `lg`; phone sheet footers `h-14`; `DONE_MS`, `RestPhase`, `restPhase()` in `restTimer.ts`; `RestTimerSetting`; `formatBest` / `formatSessionDate` in `workout.ts`; pill `z-[55]`, `role="timer"`.
