/**
 * Holds the latest value and hands it to `commit` once `delay` ms pass without
 * a change. `flush` commits a pending value now; `cancel` drops it.
 */
export function createDebouncer<T>(commit: (value: T) => void, delay: number) {
  let pending: { timer: ReturnType<typeof setTimeout>; value: T } | null = null;

  return {
    change(value: T) {
      if (pending) clearTimeout(pending.timer);
      const timer = setTimeout(() => {
        pending = null;
        commit(value);
      }, delay);
      pending = { timer, value };
    },
    flush() {
      if (!pending) return;
      const { timer, value } = pending;
      clearTimeout(timer);
      pending = null;
      commit(value);
    },
    cancel() {
      if (pending) clearTimeout(pending.timer);
      pending = null;
    },
  };
}
