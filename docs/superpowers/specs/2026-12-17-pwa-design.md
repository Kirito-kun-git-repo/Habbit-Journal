# Installable app (PWA) — design

Date: 2026-12-17
Branch: `feature/pwa`
Piece 2 of 5 of the phone-app roadmap (1 mobile website — shipped; 2 PWA; 3 offline logging + sync;
4 daily reminders; 5 Google Play via a Trusted Web Activity).

## Problem

The site works well on a phone, but it is still a browser tab: no home-screen icon, a browser bar on top,
and with no network it shows the browser's error page (or, when the session check fails, the sign-in page).
Google Play (piece 5) also needs an installable web app as its base.

## Decisions (from the brainstorm)

| Question | Decision |
|---|---|
| Identity | Keep the orange icon (rows + tick); name "Habit Journal", short name "Habits" |
| Install offer | "Install app" row in More (phone) and the Look menu (desktop) + a one-time banner on Today on the 3rd visit; iPhone gets "Share → Add to Home Screen" steps |
| Updates | Background download + "New version ready — Reload" toast; otherwise switch on next fresh launch; never auto-reload |
| Service worker | Hand-written, no new dependencies, served from a route that stamps each deploy's version |
| Offline (this piece) | The app opens offline: "You're offline" screen instead of sign-in; an offline banner while running. Real offline data is piece 3 |

## 1. Manifest and icons

### Manifest — `src/app/manifest.ts` (Next's `MetadataRoute.Manifest`, served at `/manifest.webmanifest`)

```ts
{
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
}
```

- `?source=pwa` lets the app tell an installed launch from a browser visit (used by the install
  logic and later by analytics); the app ignores it otherwise.
- `theme_color` stays the warm page colour; the per-theme `<meta name="theme-color">` from piece 1 still
  overrides it at run time.

### Icons — `public/icons/`

| File | Size | Content |
|---|---|---|
| `icon-192.png`, `icon-512.png` | 192, 512 | The current icon as drawn (rounded orange square, transparent corners) |
| `maskable-192.png`, `maskable-512.png` | 192, 512 | Full-bleed `#F97316` square; the rows + tick scaled into the central 80 % safe zone |
| `src/app/apple-icon.png` | 180 | Full square (no transparency; iOS rounds it); replaces `apple-icon.svg` (iOS ignores SVG touch icons) |

- Source of truth: `src/app/icon.svg` (unchanged) plus a new `scripts/icons/maskable.svg` for the safe-zone
  layout.
- `scripts/make-icons.mjs` renders all PNGs with `sharp` (already installed as a Next.js dependency — no
  `package.json` dependency change); `npm run icons` runs it. The PNGs are committed, so builds do not need it.

### iPhone metadata — `layout.tsx`

`appleWebApp: { capable: true, title: "Habits", statusBarStyle: "default" }` ("Habit Journal" would truncate
under the icon). No iOS splash images in this piece (iOS shows the background colour).

## 2. Install offer

### `useInstall()` — `src/lib/hooks/useInstall.ts`

```ts
type InstallState = {
  platform: "ios" | "other";     // iOS Safari has no install prompt
  installed: boolean;            // display-mode standalone, navigator.standalone, or after appinstalled
  canPrompt: boolean;            // a deferred beforeinstallprompt event is held
  prompt: () => Promise<"accepted" | "dismissed" | "unavailable">;
};
```

- Listens for `beforeinstallprompt` (calls `preventDefault()`, keeps the event) and `appinstalled`
  (sets installed, raises a toast "Habit Journal is installed").
- Pure helpers in `src/lib/pwa/install.ts` (unit-tested):
  - `detectPlatform(userAgent: string, maxTouchPoints: number): "ios" | "other"` — iPhone, iPad, and
    iPadOS-as-Mac (Macintosh + touch points > 1).
  - `shouldOfferInstall({ installed, canPrompt, platform }): boolean` — not installed, and either
    `canPrompt` or `platform === "ios"`.
  - `shouldShowBanner({ visits, dismissed, installed, canPrompt, platform }): boolean` — offer allowed,
    not dismissed, `visits >= 3`.
  - `nextVisitCount(stored: { count: number; lastDay: ISODate } | null, today: ISODate)` — counts **days**
    with a visit, so three reloads in one minute do not count as three visits.
- Storage (`localStorage`, wrapped in try/catch): `habit-journal/install` →
  `{ visits: { count, lastDay }, dismissed: boolean }`.

### Where it shows

- **More sheet (phones):** an "Install app" row (download icon) when `shouldOfferInstall`. Tapping it calls
  `prompt()`; on iOS it opens the **iOS steps sheet**.
- **Look menu (desktop):** the same row, at the bottom.
- **iOS steps sheet** (`src/components/pwa/IosInstallSheet.tsx`): "1. Tap the Share button (□↑) in Safari's
  toolbar. 2. Scroll and tap **Add to Home Screen**. 3. Tap **Add**." Close button.
- **Today banner** (`src/components/pwa/InstallBanner.tsx`): a slim card at the end of Today (after the last section, so a late `beforeinstallprompt` never moves a row under a tap) when
  `shouldShowBanner`: "Install Habit Journal — open it from your home screen, full screen." with **Install**
  (or **How** on iOS) and a ✕ that sets `dismissed`. Not shown on desktop widths ≥ 768 px.

## 3. Service worker

### Served from a route — `src/app/sw.js/route.ts`

- `export const dynamic = "force-static"`; returns the worker source as `application/javascript` with
  `Cache-Control: no-cache` and `Service-Worker-Allowed: /`.
- The source starts with `const VERSION = "<build id>"`, where the build id is
  `process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.BUILD_ID ?? <build timestamp>`.
  Every Vercel deployment, including a redeploy of the same commit, therefore produces a byte-different `sw.js`, which is how browsers detect an update.
- The worker body lives in `src/lib/pwa/swSource.ts` as a template string (plain JS, ~120 lines), so the
  route only concatenates the version line and the body.

### Caching rules

Cache names: `hj-static-<VERSION>`, `hj-pages-<VERSION>`, `hj-assets-<VERSION>`.

| Request (same origin, GET only) | Strategy |
|---|---|
| `/_next/static/**` | Cache first (`hj-static`) |
| `/icons/**`, `/manifest.webmanifest`, fonts (`/_next/static/media/**` is covered above), `apple-icon.png`, `icon.svg` | Stale-while-revalidate (`hj-assets`) |
| Navigations (`request.mode === "navigate"`) | Network first with a 3 s timeout; on success store the response as `/` in `hj-pages`; on failure or timeout serve the cached `/` |
| Anything else, any other origin (Supabase), non-GET | Not handled (network as normal) |

- `install`: cache `/` (the shell) and the manifest + icons; do **not** `skipWaiting()` (the page decides).
- `activate`: delete every `hj-*` cache whose name does not end in the current `VERSION`; `clients.claim()`.
- `message`:
  - `{ type: "SKIP_WAITING" }` → `self.skipWaiting()`.
  - `{ type: "WARM", urls: string[] }` → add each same-origin `/_next/static/` URL to `hj-static` (ignore
    failures). This caches the files the first page load fetched before the worker existed.

### Registration — `src/components/pwa/ServiceWorkerSetup.tsx` (mounted in `layout.tsx`'s body)

- Registers `/sw.js` with `{ scope: "/", updateViaCache: "none" }` only when
  `process.env.NODE_ENV === "production"` and `"serviceWorker" in navigator` (dev builds never register,
  so hot reload is unaffected).
- After registration is ready: posts `WARM` with the `/_next/static/` URLs from
  `performance.getEntriesByType("resource")` and the page's own `<script>`/`<link>` tags.
- Checks for updates on load and every 60 minutes while visible (`registration.update()`).

## 4. Updates

- When a new worker reaches `installed` while a controller exists (`registration.waiting`), the app shows a
  persistent toast: **"New version ready"** with a **Reload** action (no auto-dismiss).
- Reload: posts `SKIP_WAITING` to the waiting worker; on `controllerchange` the page reloads once
  (guarded so it cannot loop).
- If the user ignores it, the new worker activates when all app windows are closed — the next fresh launch.
- Nothing reloads by itself.
- `Toast` gains an optional `duration?: number | null` on `notify` (null = stays until dismissed), used only
  by this toast.

## 5. Offline behaviour in this piece

### Opening with no network — `src/app/page.tsx` `SessionGate`

- `HabitStore` gains `getCachedUser(): Promise<SessionUser | null>` — no network:
  Supabase store → `auth.getSession()` (reads the stored session); local store → same as `getUser()`.
- Pure decision `src/lib/pwa/offlineGate.ts` (unit-tested):
  `gateFor({ online, user, cachedUser, error }): "app" | "auth" | "offline"`:
  - user → `"app"`;
  - no user and (offline, or a network error) and `cachedUser` → `"offline"`;
  - otherwise `"auth"`.
- `"offline"` renders `src/components/pwa/OfflineScreen.tsx`: the icon, "You're offline", "Habit Journal
  needs a connection to load your journal. Offline logging is coming in the next update.", a **Retry**
  button, and an automatic retry on the `online` event.

### Losing the network while the app runs

- `useOnline()` hook (`online` / `offline` events, initial `navigator.onLine`).
- `HabitTracker` shows a one-line banner (in the demo-banner slot style, above the content):
  "Offline — changes won't save until you're back online." It disappears when the network returns.
- Saves still fail with their existing error toasts; piece 3 replaces this with queued writes.

## 6. Testing

- **Vitest:** `detectPlatform` (iPhone, iPad, iPadOS-as-Mac, Android, desktop), `shouldOfferInstall`,
  `shouldShowBanner`, `nextVisitCount` (same day, next day, missing/corrupt storage), `gateFor` (all rows).
- **Browser checks** (system Chrome via playwright-core; a **production build in demo mode**:
  `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run build && … npm start -- -p 3100`):
  - `/manifest.webmanifest` valid; every icon URL returns a PNG of the stated size;
  - CDP `Page.getInstallabilityErrors` returns no errors;
  - `/sw.js` has `application/javascript`, `no-cache`, and a `VERSION` line;
  - online visit → worker activates and `hj-static` holds the page's chunks (WARM) → `context.setOffline(true)`
    → reload → the app renders from the cache. (In demo mode the local store needs no network, so the app
    itself renders offline; the offline **screen** is checked separately by unit-testing `gateFor` and by a
    browser check that forces `getUser()` to fail with a network error while a cached user exists.)
  - the offline banner appears on `setOffline(true)` and goes on `setOffline(false)`;
  - update: build A, visit, build B with a different `BUILD_ID`, restart, reload → "New version ready" toast →
    Reload → page reloads once and the worker's `VERSION` is B;
  - install row in More appears when `beforeinstallprompt` fires (dispatch a synthetic event), banner rules by
    visit days, iOS steps sheet with an iPhone user agent;
  - desktop 1280 px and phone 390 px: no layout regressions (the piece-1 walkthroughs still pass on the dev
    server).
- **Real device (the user):** install on Android Chrome and iPhone Safari; open once in airplane mode; see the
  update toast after the next deploy.
- Checks on every task: `npm test`, `npx tsc --noEmit`, `npm run lint`; `npm run build` in the last task.

## 7. Files

New: `src/app/manifest.ts`, `src/app/sw.js/route.ts`, `src/app/apple-icon.png` (replaces `apple-icon.svg`),
`public/icons/*.png`, `scripts/make-icons.mjs`, `scripts/icons/maskable.svg`, `src/lib/pwa/swSource.ts`,
`src/lib/pwa/install.ts` (+ test), `src/lib/pwa/offlineGate.ts` (+ test), `src/lib/hooks/useInstall.ts`,
`src/lib/hooks/useOnline.ts`, `src/components/pwa/ServiceWorkerSetup.tsx`,
`src/components/pwa/InstallBanner.tsx`, `src/components/pwa/IosInstallSheet.tsx`,
`src/components/pwa/OfflineScreen.tsx`.

Changed: `layout.tsx`, `page.tsx` (`SessionGate`), `package.json` (an `icons` script only),
`src/lib/data/types.ts` + both stores (`getCachedUser`), `Toast.tsx` (`duration`), `MoreSheet.tsx`,
`SettingsMenu.tsx`, `TodayView.tsx` (banner slot), `HabitTracker.tsx` (offline banner, update toast wiring),
`README.md`.

No database change; shipping is a merge.

## 8. Build order

1. Icons, manifest, iPhone metadata.
2. Service worker route, registration, caching rules, warm-up.
3. Offline gate and offline screen; offline banner.
4. Update toast (`Toast` duration, waiting-worker flow).
5. Install: `useInstall`, More/Look row, iOS steps sheet, Today banner.
6. README; full production-build walkthrough; piece-1 walkthrough regression.

## Out of scope

Offline data and sync (piece 3), push notifications (piece 4), Play Store packaging and
`assetlinks.json` (piece 5), iOS splash images, app shortcuts, store screenshots.
