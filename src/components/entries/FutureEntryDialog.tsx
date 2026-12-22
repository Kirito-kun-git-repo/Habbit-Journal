"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { Habit } from "@/lib/data";
import { formatLongDate, type ISODate } from "@/lib/dates";

/** An entry on a day that hasn't come yet, logged before the app refused those. It can only be deleted. */
export function FutureEntryDialog({
  habit,
  date,
  onClose,
  onDelete,
}: {
  habit: Habit;
  date: ISODate;
  onClose: () => void;
  onDelete: (habitId: string, date: ISODate) => Promise<boolean>;
}) {
  const { notify } = useToast();
  const titleId = useId();
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    const ok = await onDelete(habit.id, date);
    setBusy(false);
    if (!ok) return;
    notify("Entry deleted.");
    onClose();
  };

  return (
    <Modal open onClose={onClose} labelledBy={titleId}>
      <div className="flex flex-col gap-4 p-5 pb-safe">
        <div>
          <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
            {habit.name}
          </h2>
          <p className="text-[14px] text-muted">{formatLongDate(date)}</p>
        </div>
        <p className="text-[14.5px] text-ink-soft">
          This day hasn&apos;t come yet, so its entry can&apos;t be changed. You can delete it, or in the Grid drag it to
          an empty day up to today.
        </p>
        <div className="flex justify-end gap-2 pb-5">
          <Button size="lg" onClick={onClose} data-autofocus>
            Close
          </Button>
          <Button size="lg" variant="danger" onClick={() => void remove()} disabled={busy}>
            Delete entry
          </Button>
        </div>
      </div>
    </Modal>
  );
}
