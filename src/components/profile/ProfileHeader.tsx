"use client";

import { useEffect, useState } from "react";
import { NoteMarkdown } from "@/components/entries/NoteMarkdown";
import { PencilIcon } from "@/components/ui/icons";
import { displayName, type Profile } from "@/lib/profile";
import { Avatar } from "./Avatar";

export type ProfileStats = { habits: number; daysLogged: number; lastWeek: number; today: number; streak: number };

/** A number that counts up from 0 when it comes on screen. */
function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 800);
      setShown(Math.round(value * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown}</>;
}

/**
 * The profile at the top of More: the picture inside a ring of today's
 * progress, the name, the streak, the user's quote and three numbers. Its
 * parts rise in one after another. The pencil, the picture and the quote
 * all open the editor.
 */
export function ProfileHeader({
  profile,
  email,
  stats,
  onEdit,
  onSignOut,
}: {
  profile: Profile;
  email: string | null;
  stats: ProfileStats;
  onEdit: () => void;
  onSignOut: () => void;
}) {
  const share = stats.habits > 0 ? stats.today / stats.habits : 0;
  const step = (i: number) => ({ ["--i" as string]: i });
  return (
    <section aria-label="Profile" data-profile className="space-y-3">
      <div
        className="anim-profile relative rounded-[24px] bg-sunken px-4 pb-4 pt-5 text-center"
        style={{
          ...step(0),
          backgroundImage: "radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, var(--color-accent) 26%, transparent), transparent 70%)",
        }}
      >
        <button
          type="button"
          onClick={onEdit}
          aria-label="Edit profile"
          className="absolute right-2.5 top-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-surface text-ink-soft shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition active:scale-90"
        >
          <PencilIcon className="h-[17px] w-[17px]" />
        </button>
        <button type="button" onClick={onEdit} aria-label="Change the profile picture" className="anim-avatar inline-block rounded-full">
          <Avatar profile={profile} email={email} size={72} ring={share} />
        </button>
        <p data-profile-name className="mt-1.5 truncate text-[21px] font-extrabold leading-tight tracking-[-0.02em] text-ink">
          {displayName(profile, email)}
        </p>
        {email && <p className="truncate text-[12.5px] text-muted">{email}</p>}
        <div className="anim-profile mt-2.5 flex flex-wrap justify-center gap-1.5" style={step(1)}>
          <span className="tabular rounded-full bg-surface px-2.5 py-1 text-[12.5px] font-bold text-ink">
            {stats.streak > 0 ? `🔥 ${stats.streak} day streak` : "Start a streak today"}
          </span>
          <span className="tabular rounded-full bg-surface px-2.5 py-1 text-[12.5px] font-bold text-ink">
            {stats.today} of {stats.habits} today
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onEdit}
        data-profile-quote
        className="anim-profile block w-full rounded-[18px] border border-line bg-surface px-4 py-3 text-left transition-colors duration-150 hover:bg-sunken"
        style={step(1)}
      >
        <span className="block text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted">My quote</span>
        {profile.quote?.trim() ? (
          // A new quote fades over the old one.
          <span key={profile.quote} className="anim-fade mt-0.5 block text-[15px] italic leading-snug text-ink">
            {/* Rendered, as every note is outside its editor: **bold** shows bold. */}
            “<NoteMarkdown compact text={profile.quote.trim()} />”
          </span>
        ) : (
          <span className="mt-0.5 block text-[14.5px] text-muted">Add a line that keeps you going.</span>
        )}
      </button>

      <dl className="anim-profile grid grid-cols-3 gap-2 text-center" style={step(2)}>
        {(
          [
            [stats.habits, stats.habits === 1 ? "habit" : "habits"],
            [stats.daysLogged, "days logged"],
            [stats.lastWeek, "logs, last 7 days"],
          ] as const
        ).map(([value, label]) => (
          <div key={label} className="rounded-[14px] bg-sunken px-1 py-2">
            <dd className="tabular text-[18px] font-extrabold leading-tight text-ink">
              <CountUp value={value} />
            </dd>
            <dt className="text-[10.5px] font-medium text-muted">{label}</dt>
          </div>
        ))}
      </dl>

      <button
        type="button"
        onClick={onSignOut}
        className="anim-profile flex h-11 w-full items-center justify-center rounded-full border border-line-strong text-[14px] font-semibold text-ink-soft transition-colors duration-150 hover:bg-sunken"
        style={step(2)}
      >
        Sign out
      </button>
    </section>
  );
}
