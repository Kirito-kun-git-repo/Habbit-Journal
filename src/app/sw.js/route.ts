import { swScript } from "@/lib/pwa/swSource";

// Rendered once per build. The version differs on every deploy, so each deploy
// serves a byte-different worker, and that difference is the browser's
// signal that an update exists.
export const dynamic = "force-static";

const BUILD_VERSION =
  process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.BUILD_ID ?? new Date().toISOString();

export function GET(): Response {
  return new Response(swScript(BUILD_VERSION), {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      // The browser must ask the server every time, never trust a stored copy.
      "Cache-Control": "no-cache",
      "Service-Worker-Allowed": "/",
    },
  });
}
