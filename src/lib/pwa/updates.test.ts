import { describe, expect, it, vi } from "vitest";
import { applyUpdate, watchForUpdate } from "./updates";

/** A service worker as far as the watch cares: a state, and statechange events. */
class FakeWorker extends EventTarget {
  state = "installing";
  postMessage = vi.fn();

  moveTo(state: string) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;

  /** The browser found a byte-different sw.js and starts installing it. */
  find(worker: FakeWorker) {
    this.installing = worker;
    this.dispatchEvent(new Event("updatefound"));
  }
}

// A page that an older worker controls, and a first visit that nothing controls.
const controlled = { controller: {} };
const firstVisit = { controller: null };

describe("watchForUpdate", () => {
  it("announces a new worker once it has installed behind the one in control", () => {
    const registration = new FakeRegistration();
    const onWaiting = vi.fn();
    watchForUpdate(registration, onWaiting, controlled);
    const worker = new FakeWorker();
    registration.find(worker);
    expect(onWaiting).not.toHaveBeenCalled();
    worker.moveTo("installed");
    expect(onWaiting).toHaveBeenCalledExactlyOnceWith(worker);
  });

  it("stays quiet on a first install, when nothing controls the page", () => {
    const registration = new FakeRegistration();
    const onWaiting = vi.fn();
    watchForUpdate(registration, onWaiting, firstVisit);
    const worker = new FakeWorker();
    registration.find(worker);
    worker.moveTo("installed");
    worker.moveTo("activated");
    expect(onWaiting).not.toHaveBeenCalled();
  });

  it("announces a worker that is already waiting when the watch starts", () => {
    const registration = new FakeRegistration();
    const worker = new FakeWorker();
    worker.state = "installed";
    registration.waiting = worker;
    const onWaiting = vi.fn();
    watchForUpdate(registration, onWaiting, controlled);
    expect(onWaiting).toHaveBeenCalledExactlyOnceWith(worker);
  });

  it("follows a worker that was already installing when the watch started", () => {
    const registration = new FakeRegistration();
    const worker = new FakeWorker();
    registration.installing = worker;
    const onWaiting = vi.fn();
    watchForUpdate(registration, onWaiting, controlled);
    worker.moveTo("installed");
    expect(onWaiting).toHaveBeenCalledExactlyOnceWith(worker);
  });

  it("ignores a worker that fails to install", () => {
    const registration = new FakeRegistration();
    const onWaiting = vi.fn();
    watchForUpdate(registration, onWaiting, controlled);
    const worker = new FakeWorker();
    registration.find(worker);
    worker.moveTo("redundant");
    expect(onWaiting).not.toHaveBeenCalled();
  });
});

describe("applyUpdate", () => {
  it("asks the waiting worker to take over, then reloads once", () => {
    const worker = new FakeWorker();
    worker.state = "installed";
    const container = new EventTarget();
    const reload = vi.fn();
    applyUpdate(worker, container, reload);
    expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith({ type: "SKIP_WAITING" });
    expect(reload).not.toHaveBeenCalled();
    container.dispatchEvent(new Event("controllerchange"));
    container.dispatchEvent(new Event("controllerchange"));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("reloads at once when another tab already switched to the worker", () => {
    const worker = new FakeWorker();
    worker.state = "activated";
    const reload = vi.fn();
    applyUpdate(worker, new EventTarget(), reload);
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("reloads at once when the waiting worker turned redundant", () => {
    const worker = new FakeWorker();
    worker.state = "redundant";
    const reload = vi.fn();
    applyUpdate(worker, new EventTarget(), reload);
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });
});
