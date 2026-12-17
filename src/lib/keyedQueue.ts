/**
 * Runs async tasks one after another per key, and numbers them, so a caller
 * can tell whether a newer task for the same key started since its own.
 * Different keys never wait for each other.
 */
export function createKeyedQueue() {
  const tails = new Map<string, Promise<unknown>>();
  const latest = new Map<string, number>();
  let counter = 0;

  return {
    run<T>(key: string, task: () => Promise<T>): { seq: number; done: Promise<T> } {
      const seq = ++counter;
      latest.set(key, seq);
      // A failed earlier task must not block this one.
      const done = (tails.get(key) ?? Promise.resolve()).catch(() => {}).then(task);
      tails.set(key, done.catch(() => {}));
      return { seq, done };
    },
    /** True when no task for `key` started after the one numbered `seq`. */
    isLatest(key: string, seq: number): boolean {
      return latest.get(key) === seq;
    },
  };
}
