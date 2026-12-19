/**
 * Every Supabase request gets a deadline, so a weak signal fails fast and
 * the offline layer answers from the phone's copy instead of waiting.
 */

export const DATA_TIMEOUT_MS = 10_000;
/** Uploads carry a photo: give them longer on a slow link. */
export const UPLOAD_TIMEOUT_MS = 60_000;

export function timeoutFor(input: RequestInfo | URL, init?: RequestInit): number {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
  // Only an upload carries a photo. A signed URL (POST .../object/sign/) and a delete are data requests.
  const upload =
    (method === "POST" || method === "PUT") &&
    url.includes("/storage/v1/object/") &&
    !url.includes("/storage/v1/object/sign/");
  return upload ? UPLOAD_TIMEOUT_MS : DATA_TIMEOUT_MS;
}

export function withTimeout(fetchImpl: typeof fetch): typeof fetch {
  return (input, init) => {
    const controller = new AbortController();
    const outer = init?.signal;
    const forward = () => controller.abort(outer?.reason);
    if (outer?.aborted) forward();
    else outer?.addEventListener("abort", forward, { once: true });
    // One deadline for the whole answer, body included: on a weak signal the
    // headers can arrive and the link drop before the body. An abort after the
    // body is read does nothing. The cost: a large list on a very slow link
    // fails at the deadline too, and the app answers from the phone's copy.
    // Right after a sign-in there is no copy yet, so that first load fails.
    const timer = setTimeout(
      () => controller.abort(new DOMException("The request timed out.", "TimeoutError")),
      timeoutFor(input, init),
    );
    return fetchImpl(input, { ...init, signal: controller.signal })
      .catch((error: unknown) => {
        clearTimeout(timer);
        throw error;
      })
      .finally(() => outer?.removeEventListener("abort", forward));
  };
}
