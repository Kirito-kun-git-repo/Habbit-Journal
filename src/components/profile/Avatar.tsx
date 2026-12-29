import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { initial, type Profile } from "@/lib/profile";

/**
 * The user's picture in a circle, or the first letter of their name when they
 * have none. With `ring`, a line around it shows that share of today done; it
 * draws itself when the picture comes on screen.
 */
export function Avatar({
  profile,
  email,
  size,
  ring,
  full = false,
}: {
  profile: Profile;
  email: string | null;
  size: number;
  /** Today's share done, 0 to 1. Leave out for no ring. */
  ring?: number;
  /** Load the whole picture and not its small copy: for the large one on the profile. */
  full?: boolean;
}) {
  const letter = (
    <span
      className="flex h-full w-full items-center justify-center bg-accent font-extrabold uppercase text-white"
      style={{ fontSize: Math.round(size * 0.42) }}
    >
      {initial(profile, email)}
    </span>
  );
  const face = (
    <span
      data-avatar={profile.avatar_path ? "photo" : "letter"}
      className="block overflow-hidden rounded-full"
      style={{ width: size, height: size }}
    >
      {profile.avatar_path ? (
        <EntryPhoto
          // A new picture fades over the old one.
          key={profile.avatar_path}
          path={profile.avatar_path}
          alt=""
          size={full ? "full" : "thumb"}
          className="anim-fade h-full w-full"
          fallback={letter}
        />
      ) : (
        letter
      )}
    </span>
  );
  if (ring === undefined) return face;

  const gap = 5;
  const stroke = 4;
  const box = size + 2 * (gap + stroke);
  const radius = (box - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const share = Math.max(0, Math.min(1, ring));
  return (
    <span className="relative inline-flex items-center justify-center" style={{ width: box, height: box }}>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${box} ${box}`}
        className="absolute inset-0 -rotate-90"
        style={{ width: box, height: box }}
      >
        <circle cx={box / 2} cy={box / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-line-strong" />
        <circle
          cx={box / 2}
          cy={box / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          className="anim-ring stroke-accent"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - share)}
          style={{ ["--ring-length" as string]: length }}
        />
      </svg>
      {face}
    </span>
  );
}
