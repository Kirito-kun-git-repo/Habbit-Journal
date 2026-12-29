"use client";

import { useCallback, useId, useRef, useState } from "react";
import { validateImage } from "@/components/entries/PhotoUploader";
import { CheckIcon, CloseIcon, ImageIcon, TrashIcon } from "@/components/ui/icons";
import { Lightbox } from "@/components/ui/Lightbox";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { store } from "@/lib/data";
import { haptic } from "@/lib/haptics";
import { prepareUpload } from "@/lib/imageResize";
import { NAME_MAX, QUOTE_MAX, displayName, type Profile } from "@/lib/profile";
import { Avatar } from "./Avatar";
import { AvatarCropper } from "./AvatarCropper";

const FIELD =
  "mt-1 block w-full rounded-[14px] border border-line-strong bg-surface px-3.5 py-2.5 text-[16px] text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent";

/**
 * The profile editor: the picture, the name and the quote. Every change saves
 * by itself (`onChange`), with no Save button. A new picture saves at once; a
 * tap on the picture shows it full size.
 */
export function ProfileDialog({
  profile,
  email,
  state,
  onChange,
  onClose,
}: {
  profile: Profile;
  email: string | null;
  state: "idle" | "saving" | "saved";
  onChange: (patch: Partial<Profile>, now?: boolean) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const { notify } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const zoomedRef = useRef(zoomed);
  zoomedRef.current = zoomed;

  // One function for the dialog's whole life. Modal moves the focus to its
  // first control each time it gets a new onClose, and a new one on every
  // keystroke took the focus out of the field and shut the phone's keypad.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const close = useCallback(() => {
    // Escape and the backdrop close the full-size picture first.
    if (zoomedRef.current) setZoomed(false);
    else onCloseRef.current();
  }, []);

  // The picture just chosen, while the user picks the round part of it to keep.
  const [cropping, setCropping] = useState<File | null>(null);
  const stopCropping = useCallback(() => setCropping(null), []);
  const pick = (file: File | undefined) => {
    if (!file) return;
    const problem = validateImage(file);
    if (problem) return notify(problem, "error");
    setCropping(file);
  };

  const upload = async (file: File) => {
    setCropping(null);
    setBusy(true);
    try {
      const path = await store.uploadIcon(await prepareUpload(file), "profile");
      const old = profile.avatar_path;
      onChange({ avatar_path: path }, true);
      haptic("tick");
      // The picture it replaced is of no more use.
      if (old) void store.removePhoto(old).catch(() => {});
    } catch (error) {
      notify(error instanceof Error ? error.message : "The picture did not upload.", "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    const old = profile.avatar_path;
    if (!old) return;
    onChange({ avatar_path: null }, true);
    void store.removePhoto(old).catch(() => {});
  };

  return (
    <>
      <Modal
        open
        onClose={close}
        labelledBy={titleId}
        variant="center"
      >
        <div className="soft max-h-[calc(100dvh-24px)] overflow-y-auto p-5" data-profile-dialog>
          <div className="flex items-center justify-between gap-3">
            <h2 id={titleId} className="text-[19px] font-extrabold tracking-[-0.02em] text-ink">
              Your profile
            </h2>
            <div className="flex items-center gap-1">
              {state !== "idle" && (
                <span
                  role="status"
                  className="anim-fade flex items-center gap-1 text-[12.5px] font-semibold text-muted"
                >
                  {state === "saved" && <CheckIcon className="anim-mark h-[14px] w-[14px] text-accent" />}
                  {state === "saved" ? "Saved" : "Saving…"}
                </span>
              )}
              <button
                type="button"
                onClick={() => onCloseRef.current()}
                aria-label="Close"
                className="flex h-10 w-10 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
              >
                <CloseIcon className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-4">
            <button
              type="button"
              onClick={() => (profile.avatar_path ? setZoomed(true) : input.current?.click())}
              aria-label={profile.avatar_path ? "Open the profile picture" : "Add a profile picture"}
              className="shrink-0 rounded-full transition active:scale-95"
            >
              <Avatar profile={profile} email={email} size={84} />
            </button>
            <div className="min-w-0 flex-1 space-y-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => input.current?.click()}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-[14px] font-semibold text-page transition active:scale-[0.97] disabled:opacity-60"
              >
                <ImageIcon className="h-[17px] w-[17px]" />
                {busy ? "Uploading…" : profile.avatar_path ? "Change picture" : "Add a picture"}
              </button>
              {profile.avatar_path && (
                <button
                  type="button"
                  onClick={remove}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-line-strong px-4 text-[13.5px] font-semibold text-ink-soft transition-colors duration-150 hover:bg-sunken"
                >
                  <TrashIcon className="h-[15px] w-[15px]" />
                  Remove picture
                </button>
              )}
            </div>
            <input
              ref={input}
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label="Profile picture file"
              onChange={(event) => {
                pick(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>

          <label className="mt-5 block">
            <span className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">Name</span>
            <input
              type="text"
              value={profile.name ?? ""}
              maxLength={NAME_MAX}
              placeholder={displayName({ ...profile, name: null }, email)}
              autoComplete="nickname"
              onChange={(event) => onChange({ name: event.target.value })}
              className={FIELD}
            />
          </label>

          <label className="mt-4 block">
            <span className="flex items-baseline justify-between">
              <span className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">Quote</span>
              <span className="tabular text-[12px] text-muted">
                {(profile.quote ?? "").length}/{QUOTE_MAX}
              </span>
            </span>
            <textarea
              value={profile.quote ?? ""}
              maxLength={QUOTE_MAX}
              rows={3}
              placeholder="A line that keeps you going."
              onChange={(event) => onChange({ quote: event.target.value })}
              className={`${FIELD} resize-none leading-relaxed`}
            />
          </label>

          {email && <p className="mt-4 truncate text-[13px] text-muted">Signed in as {email}</p>}
        </div>
      </Modal>
      {cropping && <AvatarCropper file={cropping} onCancel={stopCropping} onDone={(cropped) => void upload(cropped)} />}
      <Lightbox
        path={zoomed ? profile.avatar_path : null}
        caption={displayName(profile, email)}
        onClose={() => setZoomed(false)}
      />
    </>
  );
}
