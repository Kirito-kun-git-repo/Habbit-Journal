"use client";

import { CloudIcon } from "@/components/ui/icons";
import { useSyncStatus } from "@/lib/offline/syncStatus";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The header's sync badge: ☁ N while changes wait, a spinner while they
 * send, "!" when one failed or the session ended. Nothing once all synced.
 */
export function SyncBadge({ phone, onOpen }: { phone: boolean; onOpen: () => void }) {
  const state = useSyncStatus((s) => s.state);
  const ops = useSyncStatus((s) => s.ops);
  const waiting = ops.filter((op) => op.status === "queued").length;
  const failed = ops.length - waiting;
  const alert = failed > 0 || state === "signedOut";
  if (!alert && waiting === 0 && state !== "syncing") return null;

  const label =
    state === "signedOut"
      ? "Sign in again to sync"
      : failed > 0
        ? `${plural(failed, "change", "changes")} could not sync`
        : state === "syncing"
          ? `Syncing ${plural(waiting, "change", "changes")}`
          : `${plural(waiting, "change waits", "changes wait")} to sync`;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label}
      title={label}
      className={`flex shrink-0 items-center gap-1 rounded-sm px-2 text-[13.5px] font-medium text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink ${
        phone ? "h-11" : "h-8"
      }`}
    >
      {state === "syncing" ? (
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-line-strong border-t-accent motion-reduce:animate-none"
        />
      ) : (
        <CloudIcon className="h-[18px] w-[18px]" />
      )}
      {waiting > 0 && <span className="tabular-nums">{waiting}</span>}
      {alert && (
        <span
          aria-hidden="true"
          className="flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-semibold text-white"
        >
          !
        </span>
      )}
    </button>
  );
}
