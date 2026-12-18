/**
 * One task at a time. The sync engine and the store's writes both change the
 * outbox; without this, a tap could merge into an op the engine is sending.
 */
export type Mutex = { run<T>(task: () => Promise<T>): Promise<T> };

export function createMutex(): Mutex {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    run(task) {
      const result = tail.then(task);
      tail = result.catch(() => {});
      return result;
    },
  };
}
