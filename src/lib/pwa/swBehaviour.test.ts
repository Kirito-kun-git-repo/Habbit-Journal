import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadWorker, type WorkerRequest } from "./swHarness";

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html" } });

let reply: (request: WorkerRequest) => Promise<Response>;
let worker: ReturnType<typeof loadWorker>;

beforeEach(() => {
  worker = loadWorker((request) => reply(request));
});
afterEach(() => vi.useRealTimers());

/** One online launch, so the worker has a saved page. */
async function saveShell(body = "<p>v1</p>") {
  reply = async () => html(body);
  const first = worker.navigate("/");
  await first.answer;
  await first.background;
}

describe("navigations", () => {
  it("answer from the network and save the page for offline launches", async () => {
    await saveShell("<p>v1</p>");
    expect(await (await worker.savedShell())?.text()).toBe("<p>v1</p>");
  });

  it("answer another page, such as the guide, from the network and keep the saved app page", async () => {
    await saveShell("<p>app</p>");
    reply = async () => html("<p>guide</p>");
    const guide = worker.navigate("/guide");
    expect(await (await guide.answer).text()).toBe("<p>guide</p>");
    await guide.background;
    expect(await (await worker.savedShell())?.text()).toBe("<p>app</p>");
  });

  it("never open the saved app page in place of another page", async () => {
    await saveShell("<p>app</p>");
    reply = async () => html("<p>down</p>", 503);
    expect(await (await worker.navigate("/guide").answer).text()).toBe("<p>down</p>");
  });

  it("open the saved page when the server answers with an error", async () => {
    await saveShell();
    reply = async () => html("<p>down</p>", 503);
    const { answer } = worker.navigate("/");
    const response = await answer;
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<p>v1</p>");
  });

  it("pass a server error through when no page is saved", async () => {
    reply = async () => html("<p>down</p>", 503);
    expect((await worker.navigate("/").answer).status).toBe(503);
  });

  it("never save an error page or a page that is not HTML", async () => {
    reply = async () => html("<p>down</p>", 503);
    await worker.navigate("/").background;
    reply = async () => new Response("{}", { headers: { "content-type": "application/json" } });
    await worker.navigate("/").background;
    expect(await worker.savedShell()).toBeUndefined();
  });

  it("open the saved page when the network fails, and an error without one", async () => {
    reply = () => Promise.reject(new TypeError("Failed to fetch"));
    expect((await worker.navigate("/").answer).type).toBe("error");
    await saveShell();
    reply = () => Promise.reject(new TypeError("Failed to fetch"));
    expect(await (await worker.navigate("/").answer).text()).toBe("<p>v1</p>");
  });

  it("open the saved page after 3 s on a weak signal", async () => {
    await saveShell();
    vi.useFakeTimers();
    reply = () => new Promise(() => {});
    const { answer } = worker.navigate("/");
    await vi.advanceTimersByTimeAsync(3000);
    expect(await (await answer).text()).toBe("<p>v1</p>");
  });
});
