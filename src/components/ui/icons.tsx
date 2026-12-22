type IconProps = { className?: string; style?: React.CSSProperties };

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function CheckIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M4.5 10.5 8.2 14 15.5 6" {...stroke} strokeWidth={2.1} />
    </svg>
  );
}

export function ChevronLeftIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M12.5 4.5 7 10l5.5 5.5" {...stroke} />
    </svg>
  );
}

export function ChevronRightIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M7.5 4.5 13 10l-5.5 5.5" {...stroke} />
    </svg>
  );
}

export function CloseIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="m5.5 5.5 9 9m0-9-9 9" {...stroke} />
    </svg>
  );
}

export function ImageIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="1.5" {...stroke} />
      <path d="m3.5 13 3.8-3.6 3.1 2.9 2.6-2.3 3.5 3.2" {...stroke} />
      <circle cx="7.3" cy="7.6" r="1.15" {...stroke} />
    </svg>
  );
}

export function TrashIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M3.75 5.5h12.5M8 5.5V4a.9.9 0 0 1 .9-.9h2.2a.9.9 0 0 1 .9.9v1.5M5.6 5.5l.7 10a1 1 0 0 0 1 .95h5.4a1 1 0 0 0 1-.95l.7-10" {...stroke} />
    </svg>
  );
}

export function ArchiveIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M3.25 4h13.5v3.25H3.25zM4.5 7.25V15a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V7.25M8 10.25h4" {...stroke} />
    </svg>
  );
}

export function ArrowUpIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M10 15.5v-11m0 0L5.5 9M10 4.5 14.5 9" {...stroke} />
    </svg>
  );
}

export function ArrowDownIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M10 4.5v11m0 0L5.5 11M10 15.5 14.5 11" {...stroke} />
    </svg>
  );
}

export function PlusIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M10 4.5v11M4.5 10h11" {...stroke} />
    </svg>
  );
}

export function MinusIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M4.5 10h11" {...stroke} />
    </svg>
  );
}

export function ExpandIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M11.5 4.5h4v4M8.5 15.5h-4v-4M15.5 4.5 11 9M4.5 15.5 9 11" {...stroke} />
    </svg>
  );
}

export function StarIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path
        d="m10 2.75 2.2 4.6 5.05.7-3.65 3.55.88 5L10 14.2l-4.48 2.4.88-5L2.75 8.05l5.05-.7L10 2.75Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function PencilIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M13.6 3.9a1.8 1.8 0 0 1 2.5 2.5L7.5 15 4 16l1-3.5 8.6-8.6Z" {...stroke} />
      <path d="m12 5.5 2.5 2.5" {...stroke} />
    </svg>
  );
}

export function TodayIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <rect x="3" y="4.25" width="14" height="12.5" rx="1.75" {...stroke} />
      <path d="M3 8h14M7 2.75v3M13 2.75v3" {...stroke} />
      <circle cx="10" cy="12.25" r="1.6" fill="currentColor" />
    </svg>
  );
}

export function GridIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <rect x="3.25" y="3.25" width="5.5" height="5.5" rx="1" {...stroke} />
      <rect x="11.25" y="3.25" width="5.5" height="5.5" rx="1" {...stroke} />
      <rect x="3.25" y="11.25" width="5.5" height="5.5" rx="1" {...stroke} />
      <rect x="11.25" y="11.25" width="5.5" height="5.5" rx="1" {...stroke} />
    </svg>
  );
}

export function DumbbellIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M5.5 6v8M14.5 6v8M3 8.25v3.5M17 8.25v3.5M5.5 10h9" {...stroke} strokeWidth={2} />
    </svg>
  );
}

export function JournalIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M4.5 4.5a1.75 1.75 0 0 1 1.75-1.75h9v12h-9A1.75 1.75 0 0 0 4.5 16.5v-12Z" {...stroke} />
      <path d="M4.5 16.5a1.75 1.75 0 0 0 1.75 1.75h9v-3.5M8 6.5h4" {...stroke} />
    </svg>
  );
}

export function WeekIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <rect x="3" y="4.25" width="14" height="12.5" rx="1.75" {...stroke} />
      <path d="M3 8h14M7 2.75v3M13 2.75v3M6 12.25h8" {...stroke} />
    </svg>
  );
}

export function MoreIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <circle cx="4.75" cy="10" r="1.5" fill="currentColor" />
      <circle cx="10" cy="10" r="1.5" fill="currentColor" />
      <circle cx="15.25" cy="10" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function DownloadIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M10 3.5v9m0 0L6 8.5m4 4 4-4M4 14.5v1.25a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V14.5" {...stroke} />
    </svg>
  );
}

/** Safari's Share button: a box with an arrow out of the top. */
export function ShareIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path
        d="M7 7.5H5.75a1 1 0 0 0-1 1v7.75a1 1 0 0 0 1 1h8.5a1 1 0 0 0 1-1V8.5a1 1 0 0 0-1-1H13M10 12V2.75m0 0-3 3m3-3 3 3"
        {...stroke}
      />
    </svg>
  );
}

/** A cloud: changes on this phone that wait to sync. */
export function CloudIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M6 15.5h8.25a3.25 3.25 0 0 0 .4-6.48A4.75 4.75 0 0 0 5.5 8.1 3.75 3.75 0 0 0 6 15.5Z" {...stroke} />
    </svg>
  );
}
