/**
 * The service worker, as source text. src/app/sw.js/route.ts serves it with a
 * version line on top, so every deploy ships a byte-different worker, which
 * is how browsers notice an update.
 *
 * The body runs in the worker, not in the app: plain JavaScript, no imports,
 * and VERSION comes from that first line. String.raw keeps the backslashes
 * (the regex in precache) exactly as written.
 */

export const CACHE_PREFIX = "hj-";

/** The messages the worker accepts from the page. */
export type SwMessage = { type: "SKIP_WAITING" } | { type: "WARM"; urls: string[] };

export const SW_BODY = String.raw`
const STATIC_CACHE = "${CACHE_PREFIX}static-" + VERSION;
const PAGES_CACHE = "${CACHE_PREFIX}pages-" + VERSION;
const ASSETS_CACHE = "${CACHE_PREFIX}assets-" + VERSION;
// After this long, a launch on a weak signal opens the saved page instead.
const NAV_TIMEOUT_MS = 3000;
const PRECACHE_ASSETS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-192.png",
  "/icons/maskable-512.png",
];

// Build files carry a content hash in their name, so a cached copy never goes stale.
function isStatic(url) {
  return url.pathname.startsWith("/_next/static/");
}

function isAsset(url) {
  return (
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/apple-icon.png" ||
    url.pathname === "/icon.svg"
  );
}

// Copies same-origin build files into the static cache. A file that fails
// here is fetched, and cached, the next time the page asks for it.
async function warm(urls) {
  const cache = await caches.open(STATIC_CACHE);
  await Promise.all(
    urls.map(async (href) => {
      const url = new URL(href, self.location.origin);
      if (url.origin !== self.location.origin || !isStatic(url)) return;
      try {
        if (await cache.match(url.href)) return;
        const response = await fetch(url.href);
        if (response.ok) await cache.put(url.href, response);
      } catch (error) {
        // Offline, or the file is gone: nothing to keep.
      }
    }),
  );
}

// The icons, the app's page, and the build files that page names, so a new
// version can open offline before it has ever run online.
async function precache() {
  const assets = await caches.open(ASSETS_CACHE);
  await assets.addAll(PRECACHE_ASSETS.map((path) => new Request(path, { cache: "reload" })));
  const shell = await fetch(new Request("/", { cache: "reload" }));
  // The same rule as handleNavigation: a redirect or an error page must never become "/".
  if (!shell.ok) throw new Error("The app page did not load: HTTP " + shell.status);
  if (shell.redirected) throw new Error("The app page redirected to " + shell.url);
  if (!(shell.headers.get("content-type") || "").includes("text/html")) {
    throw new Error("The app page is not HTML: " + shell.headers.get("content-type"));
  }
  const html = await shell.clone().text();
  await (await caches.open(PAGES_CACHE)).put("/", shell);
  await warm([...new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) || [])]);
}

self.addEventListener("install", (event) => {
  // No skipWaiting(): a new version waits until the page asks for it (the
  // Reload button) or every window of the app has closed.
  event.waitUntil(precache());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("${CACHE_PREFIX}") && !name.endsWith("-" + VERSION)) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const message = event.data || {};
  if (message.type === "SKIP_WAITING") self.skipWaiting();
  if (message.type === "WARM" && Array.isArray(message.urls)) event.waitUntil(warm(message.urls));
});

async function cacheFirst(event) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(event.request);
  if (hit) return hit;
  const response = await fetch(event.request);
  if (response.ok) event.waitUntil(cache.put(event.request, response.clone()));
  return response;
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(ASSETS_CACHE);
  // Next adds a content hash as a query (/icon.svg?1a2b3c); the path names the file.
  const hit = await cache.match(event.request, { ignoreSearch: true });
  const fresh = fetch(event.request).then((response) => {
    if (response.ok) event.waitUntil(cache.put(event.request, response.clone()));
    return response;
  });
  if (!hit) return fresh;
  event.waitUntil(fresh.catch(() => undefined));
  return hit;
}

async function savedShell() {
  return (await caches.open(PAGES_CACHE)).match("/");
}

// The network's answer, unless it fails, or takes longer than NAV_TIMEOUT_MS
// while a saved page exists.
async function networkOrShell(network) {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), NAV_TIMEOUT_MS);
  });
  try {
    const first = await Promise.race([network, late]);
    // A server error is no better than no answer: open the saved page when there is one.
    if (first && first.status >= 500) return (await savedShell()) || first;
    if (first) return first;
    return (await savedShell()) || (await network);
  } catch (error) {
    return (await savedShell()) || Response.error();
  } finally {
    clearTimeout(timer);
  }
}

// Navigations go to the network first, so an online launch always gets the
// newest page. Every good answer replaces the saved page.
function handleNavigation(event) {
  // Only "/" is the app. Another page, such as /guide, comes from the network
  // as it is: it must never replace the saved app page, nor be replaced by it.
  if (new URL(event.request.url).pathname !== "/") {
    event.respondWith(fetch(event.request));
    return;
  }
  const network = fetch(event.request).then((response) => {
    const type = response.headers.get("content-type") || "";
    // Copied before the page can read the body. Only the app's own HTML is
    // kept: an error page or a redirect must never become the offline page.
    const copy = response.ok && !response.redirected && type.includes("text/html") ? response.clone() : null;
    return { response, copy };
  });
  event.waitUntil(
    network
      .then(({ copy }) => copy && caches.open(PAGES_CACHE).then((cache) => cache.put("/", copy)))
      .catch(() => undefined),
  );
  event.respondWith(networkOrShell(network.then(({ response }) => response)));
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Supabase, and every other origin, goes to the network untouched.
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") handleNavigation(event);
  else if (isStatic(url)) event.respondWith(cacheFirst(event));
  else if (isAsset(url)) event.respondWith(staleWhileRevalidate(event));
});
`;

/** The worker as served: the build's version line, then the body. */
export function swScript(version: string): string {
  return `const VERSION = ${JSON.stringify(version)};\n` + SW_BODY;
}
