import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDebouncer } from "./debounce";

describe("createDebouncer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("commits the value after the delay", () => {
    const commit = vi.fn();
    const debouncer = createDebouncer(commit, 600);
    debouncer.change(3);
    vi.advanceTimersByTime(599);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(commit).toHaveBeenCalledExactlyOnceWith(3);
  });

  it("commits once, with the last value, for several quick changes", () => {
    const commit = vi.fn();
    const debouncer = createDebouncer(commit, 600);
    debouncer.change(1);
    vi.advanceTimersByTime(300);
    debouncer.change(2);
    vi.advanceTimersByTime(300);
    debouncer.change(3);
    vi.advanceTimersByTime(600);
    expect(commit).toHaveBeenCalledExactlyOnceWith(3);
  });

  it("flush commits a pending value now, and the timer does not commit it again", () => {
    const commit = vi.fn();
    const debouncer = createDebouncer(commit, 600);
    debouncer.change(4);
    debouncer.flush();
    expect(commit).toHaveBeenCalledExactlyOnceWith(4);
    vi.advanceTimersByTime(1000);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("a second flush does nothing", () => {
    const commit = vi.fn();
    const debouncer = createDebouncer(commit, 600);
    debouncer.change(4);
    debouncer.flush();
    debouncer.flush();
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("flush with nothing pending does nothing", () => {
    const commit = vi.fn();
    const debouncer = createDebouncer(commit, 600);
    debouncer.flush();
    expect(commit).not.toHaveBeenCalled();
  });

  it("cancel drops a pending value", () => {
    const commit = vi.fn();
    const debouncer = createDebouncer(commit, 600);
    debouncer.change(5);
    debouncer.cancel();
    vi.advanceTimersByTime(1000);
    debouncer.flush();
    expect(commit).not.toHaveBeenCalled();
  });
});
