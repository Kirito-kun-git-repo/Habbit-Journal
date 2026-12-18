"use client";

import { useId } from "react";
import { Button } from "@/components/ui/Button";
import { CloseIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/Modal";
import { offlineStore, type Habit } from "@/lib/data";
import { useOnline } from "@/lib/hooks/useOnline";
import { describeOp } from "@/lib/offline/describe";
import { useSyncStatus } from "@/lib/offline/syncStatus";

const HEADING = "pb-2 text-[12px] font-semibold uppercase tracking-[0.08em]";

/** What waits on this phone, what could not sync, and Sync now. */
export function SyncSheet({
  open,
  onClose,
  habits,
  onSignIn,
}: {
  open: boolean;
  onClose: () => void;
  habits: Habit[];
  onSignIn: () => void;
}) {
  const titleId = useId();
  const online = useOnline();
  const state = useSyncStatus((s) => s.state);
  const ops = useSyncStatus((s) => s.ops);
  const name = (id: string) => habits.find((h) => h.id === id)?.name ?? "A habit";
  const waiting = ops.filter((op) => op.status === "queued");
  const failed = ops.filter((op) => op.status === "failed");

  const status =
    state === "signedOut"
      ? "Your session ended. Sign in again to sync these changes."
      : !online
        ? "Offline — changes save on this phone and sync when you're back online."
        : state === "syncing"
          ? "Syncing…"
          : waiting.length > 0
            ? "These changes wait to sync."
            : failed.length > 0
              ? "Some changes could not sync."
              : "Everything on this phone has synced.";

  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId}>
      <div className="pb-safe">
        <div className="flex items-center justify-between gap-3 border-b border-line py-1.5 pl-5 pr-2.5">
          <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
            Changes on this phone
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[60dvh] space-y-6 overflow-y-auto px-5 py-5 quiet-scroll">
          <p role="status" className="text-[14.5px] text-ink-soft">
            {status}
          </p>

          {failed.length > 0 && (
            <section>
              <h3 className={`${HEADING} text-danger`}>Could not sync</h3>
              <ul className="divide-y divide-line">
                {failed.map((op) => (
                  <li key={op.seq} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] text-ink">{describeOp(op, name)}</p>
                      {op.error && <p className="truncate text-[13px] text-muted">{op.error}</p>}
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <Button size="sm" variant="secondary" disabled={!online} onClick={() => void offlineStore.retry(op.seq)}>
                        Retry
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => void offlineStore.discard(op.seq)}>
                        Discard
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {waiting.length > 0 && (
            <section>
              <h3 className={`${HEADING} text-muted`}>Waiting</h3>
              <ul className="divide-y divide-line">
                {waiting.map((op) => (
                  <li key={op.seq} className="truncate py-2.5 text-[15px] text-ink">
                    {describeOp(op, name)}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
          {state === "signedOut" ? (
            <Button
              variant="primary"
              onClick={() => {
                onClose();
                onSignIn();
              }}
            >
              Sign in again to sync
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={!online || waiting.length === 0}
              onClick={() => void offlineStore.syncNow()}
            >
              Sync now
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
