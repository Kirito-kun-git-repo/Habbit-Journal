"use client";

import { useId } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { waitingMessage } from "@/lib/offline/describe";

/** Asked before a sign-out would leave changes behind on this phone. */
export function SignOutDialog({
  open,
  count,
  busy,
  onClose,
  onSyncFirst,
  onSignOutAnyway,
}: {
  open: boolean;
  count: number;
  busy: boolean;
  onClose: () => void;
  onSyncFirst: () => void;
  onSignOutAnyway: () => void;
}) {
  const titleId = useId();
  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId}>
      <div className="pb-safe">
        <div className="px-5 pb-2 pt-5">
          <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
            {waitingMessage(count)}
          </h2>
          <p className="mt-1 text-[14.5px] text-ink-soft">
            Sign out anyway keeps them on this phone. They sync the next time you sign in here.
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2 px-5 pb-5 pt-3">
          <Button variant="secondary" disabled={busy} onClick={onSignOutAnyway}>
            Sign out anyway
          </Button>
          <Button variant="primary" disabled={busy} onClick={onSyncFirst}>
            {busy ? "Syncing…" : "Sync first"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
