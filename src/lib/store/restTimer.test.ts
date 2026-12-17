import { beforeEach, describe, expect, it, vi } from "vitest";

// The store persists to localStorage, which Node does not have. zustand reads
// it as window.localStorage, so a Map stands in on both; they have to exist
// before the store module is first imported.
const memory = new Map<string, string>();
const storage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
};
vi.stubGlobal("localStorage", storage);
vi.stubGlobal("window", { localStorage: storage });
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
