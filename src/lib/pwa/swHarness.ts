import { swScript } from "./swSource";

/**
 * Runs the service worker source in Node with fake caches and a fake
 * network, so its fetch rules get unit tests. Test support only: the app
 * never imports this.
 */

export const ORIGIN = "https://app.test";

export type WorkerRequest = { url: string; method: string; mode: string };
type Listener = (event: Record<string, unknown>) => void;

const href = (input: unknown) =>
  new URL(typeof input === "string" ? input : input instanceof URL ? input.href : (input as { url: string }).url, ORIGIN).href;
const withoutSearch = (url: string) => url.split("?")[0];

/** Node's Request refuses relative URLs and navigate mode; the worker needs both. */
class WorkerRequestShim implements WorkerRequest {
  url: string;
  method: string;
  mode: string;
  constructor(input: unknown, init: { method?: string; mode?: string } = {}) {
    this.url = href(input);
    this.method = init.method ?? "GET";
    this.mode = init.mode ?? "cors";
  }
}

export function loadWorker(network: (request: WorkerRequest) => Promise<Response>, version = "test") {
  const listeners = new Map<string, Listener[]>();
  const stores = new Map<string, Map<string, Response>>();

  const caches = {
    async open(name: string) {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        async match(request: unknown, options?: { ignoreSearch?: boolean }) {
          const key = href(request);
          const hit = options?.ignoreSearch
            ? [...store].find(([k]) => withoutSearch(k) === withoutSearch(key))?.[1]
            : store.get(key);
          return hit?.clone();
        },
        async put(request: unknown, response: Response) {
          store.set(href(request), response.clone());
        },
        async addAll(requests: unknown[]) {
          for (const request of requests) {
            const response = await network(new WorkerRequestShim(request));
            if (!response.ok) throw new TypeError(`addAll: HTTP ${response.status}`);
            store.set(href(request), response);
          }
        },
      };
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name: string) {
      return stores.delete(name);
    },
  };

  const self = {
    location: { origin: ORIGIN },
    addEventListener(type: string, listener: Listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    skipWaiting() {},
    clients: { claim: async () => {} },
  };

  const workerFetch = (input: unknown) =>
    network(typeof input === "string" || input instanceof URL ? new WorkerRequestShim(input) : (input as WorkerRequest));

  // The worker's own globals. Response, URL and the timers come from Node.
  new Function("self", "caches", "fetch", "Request", swScript(version))(self, caches, workerFetch, WorkerRequestShim);

  function dispatch(type: string, extra: Record<string, unknown>) {
    const waits: Promise<unknown>[] = [];
    let answer = null as Promise<Response> | null;
    const event = {
      ...extra,
      waitUntil: (work: Promise<unknown>) => void waits.push(work),
      respondWith: (response: Response | Promise<Response>) => void (answer = Promise.resolve(response)),
    };
    for (const listener of listeners.get(type) ?? []) listener(event);
    return { answer, background: Promise.allSettled(waits) };
  }

  return {
    /** A page navigation: the worker's answer, and its background work (saving the page). */
    navigate(path = "/") {
      const { answer, background } = dispatch("fetch", { request: new WorkerRequestShim(path, { mode: "navigate" }) });
      return { answer: answer ?? Promise.reject(new Error("The worker did not answer.")), background };
    },
    async install() {
      await dispatch("install", {}).background;
    },
    /** The page the worker keeps for offline launches, if any. */
    async savedShell() {
      const pages = [...stores].find(([name]) => name.startsWith("hj-pages-"))?.[1];
      return pages?.get(href("/"))?.clone();
    },
  };
}
