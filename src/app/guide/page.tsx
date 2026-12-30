import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { SHOTS, type ShotName } from "./shots";

/**
 * The public guide at /guide: what the app can do, shown with screenshots of
 * the demo account. A static page with no sign-in and no data requests, so a
 * link to it can go to anyone.
 */
export const metadata: Metadata = {
  title: "Guide",
  description: "Every kind of habit Habit Journal can track, what a day can hold, the views and how to make the app yours.",
  openGraph: {
    title: "Habit Journal · Guide",
    description: "Every kind of habit Habit Journal can track, with real examples.",
    images: [{ url: SHOTS["desktop-today"].src, width: SHOTS["desktop-today"].width, height: SHOTS["desktop-today"].height }],
  },
};

const DEMO_EMAIL = "demo@example.com";
const DEMO_PASSWORD = "HabitDemo2026";

const SECTIONS = [
  { id: "habits", label: "Kinds of habit" },
  { id: "day", label: "What a day holds" },
  { id: "views", label: "Views" },
  { id: "customise", label: "Make it yours" },
  { id: "phone", label: "On your phone" },
  { id: "demo", label: "Try the demo" },
];

type HabitKind = {
  shot: ShotName;
  /** A wide tile takes the full card width; a square one sits beside the text. */
  wide?: boolean;
  color: string;
  kind: string;
  example: string;
  text: string;
  setup: string[];
};

const KINDS: HabitKind[] = [
  {
    shot: "tile-meditate",
    color: "#A855F7",
    kind: "A daily tick",
    example: "Meditate",
    text: "The simplest habit. One tap marks the day done. A day with no tick is a missed day, and the streak counts the days in a row.",
    setup: ["Every day", "A tick"],
  },
  {
    shot: "tile-walk",
    color: "#22C55E",
    kind: "A number with a target",
    example: "Walk 8,000 steps",
    text: "Type the number for the day. The day is complete when it reaches the target, and a lower number still shows how far you got.",
    setup: ["Every day", "A number", "Target 8000, unit steps"],
  },
  {
    shot: "tile-morning-routine",
    wide: true,
    color: "#F59E0B",
    kind: "A habit made of steps",
    example: "Morning routine: stretch, water, sunlight",
    text: "Add subtasks under a habit. Each one is an equal share of the day, so two of three shows as 2/3 and fills two thirds of the cell. The day is complete when all of them are ticked.",
    setup: ["Every day", "A tick", "Add subtasks"],
  },
  {
    shot: "tile-gym",
    wide: true,
    color: "#F43F5E",
    kind: "A workout with splits",
    example: "Gym: chest, back, legs, shoulders",
    text: "Each split is due once a week. A session logs its exercises with weight and reps, a rest timer runs between sets, and the Lifts view keeps the best set and the trend of every exercise.",
    setup: ["Each week", "A workout", "Add a subtask for each split"],
  },
  {
    shot: "tile-water",
    color: "#06B6D4",
    kind: "A number with no target",
    example: "Glasses of water",
    text: "Leave the target empty when you only want to see the trend. Any number counts as a logged day.",
    setup: ["Every day", "A number", "Target: Any"],
  },
  {
    shot: "tile-swim",
    color: "#3B82F6",
    kind: "Only on set days",
    example: "Swim on Mon · Wed · Fri",
    text: "Pick the weekdays. The other days are hatched in the grid and never count as missed. You can still log an extra session on one of them.",
    setup: ["Set days", "Mon, Wed, Fri", "A tick"],
  },
  {
    shot: "tile-guitar",
    color: "#EC4899",
    kind: "A few times a week",
    example: "Guitar, 3 times a week",
    text: "No fixed days. The week runs Monday to Sunday, and it is complete when the count is reached, on whichever days suited you.",
    setup: ["Each week", "A tick", "3 times"],
  },
  {
    shot: "tile-leetcode",
    color: "#6366F1",
    kind: "A count where each one matters",
    example: "LeetCode, 10 questions a week",
    text: "Each thing you count gets its own card: a name, a photo and what you learned. The number of cards is the count, so there is nothing to add up.",
    setup: ["Each week", "A number", "A photo and a note for each one"],
  },
  {
    shot: "tile-read",
    color: "#F97316",
    kind: "A count from a list",
    example: "Read a chapter a day",
    text: "Keep a list of books with their covers. Each day names the book it counted for, the cover shows in the grid, and a finished book is ticked off the list.",
    setup: ["Every day", "A number", "Pick from a list"],
  },
  {
    shot: "tile-system-design",
    color: "#14B8A6",
    kind: "A weekly list",
    example: "System design, 3 topics a week",
    text: "The same list, scored by the week. The tile shows the next open topic, so you always know what comes next.",
    setup: ["Each week", "A number", "Pick from a list"],
  },
];

const DAY: { shot: ShotName; title: string; text: string }[] = [
  { shot: "entry-walk", title: "A number, photos and a note", text: "Any number of photos for one day, and notes with bullets, bold and italic." },
  { shot: "entry-morning", title: "A photo for one step", text: "Each subtask can keep its own photo for the day." },
  { shot: "entry-gym", title: "Exercises, sets and weights", text: "Type the weight and reps. A set is saved as you type it." },
  { shot: "entry-leetcode", title: "A card for each one", text: "A name, a photo and what you learned." },
  { shot: "entry-read", title: "What it counted for", text: "Choose the book or topic, and mark it finished." },
];

/** `shot` is the desktop screen; `phone` is the same view on a phone, shown on narrow screens. */
const VIEWS: { shot: ShotName; phone: ShotName; title: string; text: string }[] = [
  { shot: "desktop-today", phone: "phone-today", title: "Today", text: "What is due now, as picture tiles. Tick, add a number or open the day. The ring shows how much of today is done." },
  { shot: "desktop-grid", phone: "phone-grid", title: "Grid", text: "Every habit against every day. A cell shows a tick, a number, a split or a photo. The chart below counts what each day logged." },
  { shot: "desktop-journal", phone: "phone-journal", title: "Journal", text: "The same days as a story: photos, notes and numbers in order. Filter by photos, by notes or by one habit." },
  { shot: "desktop-weekly", phone: "phone-weekly", title: "Weekly", text: "One Monday-to-Sunday week on one screen, with the result of each weekly habit at the end of its row." },
  { shot: "desktop-consistency", phone: "phone-consistency", title: "Consistency", text: "A month for each habit: how much of it was done, the streak now and the best streak." },
  { shot: "desktop-lifts", phone: "phone-lifts", title: "Lifts", text: "For workouts: the week's volume, and the best set, last sets and trend of every exercise." },
];

const CUSTOM: { title: string; text: string }[] = [
  { title: "A colour and a picture for each habit", text: "Twelve colours or any colour you pick. The picture becomes the habit's tile and its row in the grid." },
  { title: "Why you started", text: "A few words for each habit. They show on the habit's card, with its streak and its last three weeks." },
  { title: "Order, rename, archive", text: "Move habits up and down. Archive one you stopped: its history stays, and you can restore it." },
  { title: "Four themes and five typefaces", text: "Light, Warm paper, Dark and Midnight. Inter, Montserrat, Poppins, Lexend and Courier Prime." },
  { title: "Layouts", text: "A compact or detailed grid, a timeline or compact journal, lift cards or rows, and where the grid chart sits." },
  { title: "Your profile", text: "A name, a picture cropped to a circle, and a quote you want to read each day." },
];

const PHONE: { shot: ShotName; title: string; text: string }[] = [
  { shot: "phone-today", title: "Today", text: "The same tiles, sized for a thumb." },
  { shot: "phone-grid", title: "Grid", text: "Three days at a time. Swipe for earlier days." },
  { shot: "phone-cell", title: "A day", text: "Tap a cell. The photo is the main thing." },
  { shot: "phone-about", title: "A habit's card", text: "Tap a name for its streak and why you started." },
  { shot: "phone-more", title: "More", text: "Profile, views, habits and look in one place." },
];

function Shot({ name, alt, className = "", sizes, priority }: { name: ShotName; alt: string; className?: string; sizes: string; priority?: boolean }) {
  const shot = SHOTS[name];
  return <Image src={shot.src} width={shot.width} height={shot.height} alt={alt} sizes={sizes} priority={priority} className={className} />;
}

function SectionHead({ id, eyebrow, title, text }: { id: string; eyebrow: string; title: string; text: string }) {
  return (
    <header id={id} className="scroll-mt-28">
      <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-accent">{eyebrow}</p>
      <h2 className="mt-2 text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[32px]">{title}</h2>
      <p className="mt-3 max-w-[640px] text-[16px] leading-relaxed text-ink-soft">{text}</p>
    </header>
  );
}

const CTA = "inline-flex h-11 items-center justify-center rounded-full px-5 text-[15px] font-semibold transition-colors duration-150";
const FRAME = "overflow-hidden rounded-[18px] border border-line bg-surface shadow-[0_18px_50px_-24px_rgba(38,35,31,0.35)]";

export default function GuidePage() {
  return (
    <div className="min-h-dvh bg-page text-ink">
      <div className="sticky top-0 z-20 border-b border-line bg-page/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-5 py-3">
          <Link href="/guide" className="text-[15.5px] font-semibold tracking-[-0.01em] text-ink">
            Habit Journal <span className="font-normal text-muted">· Guide</span>
          </Link>
          <Link href="/" className={`${CTA} h-9 bg-accent px-4 text-[14px] text-white hover:bg-accent-strong`}>
            Open the app
          </Link>
        </div>
        <nav aria-label="Sections" className="mx-auto max-w-[1120px] overflow-x-auto px-5 pb-2.5 quiet-scroll">
          <ul className="flex gap-1.5 whitespace-nowrap">
            {SECTIONS.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="inline-flex h-8 items-center rounded-full border border-line bg-surface px-3 text-[13.5px] font-medium text-ink-soft hover:border-line-strong hover:text-ink"
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <main className="mx-auto max-w-[1120px] px-5 pb-24">
        {/* --- hero ------------------------------------------------------------ */}
        <section className="pt-12 sm:pt-16">
          <h1 className="max-w-[760px] text-[34px] font-semibold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[52px]">
            A habit tracker that remembers what actually happened.
          </h1>
          <p className="mt-5 max-w-[620px] text-[17px] leading-relaxed text-ink-soft">
            Not every habit is a daily tick. Some are a number, some are three times a week, some are a workout with
            sets, some are a book. Habit Journal has a shape for each one, and it keeps the photo and the note of the
            day beside it.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/" className={`${CTA} bg-accent text-white hover:bg-accent-strong`}>
              Open the app
            </Link>
            <a href="#demo" className={`${CTA} border border-line-strong bg-surface text-ink hover:bg-sunken`}>
              Try the demo account
            </a>
          </div>

          <div className="relative mt-10 sm:mt-14 sm:pb-10 sm:pr-16">
            <div className={`${FRAME} hidden sm:block`}>
              <Shot name="desktop-today" alt="The Today screen with a picture tile for each habit" sizes="(min-width: 1120px) 1050px, 90vw" priority />
            </div>
            <div className={`${FRAME} mx-auto w-[78%] max-w-[300px] rounded-[26px] sm:absolute sm:bottom-0 sm:right-0 sm:mx-0 sm:w-[23%] sm:max-w-none`}>
              <Shot name="phone-grid" alt="The Grid on a phone: three days of habits with photos" sizes="(min-width: 640px) 240px, 78vw" priority />
            </div>
          </div>
        </section>

        {/* --- kinds of habit -------------------------------------------------- */}
        <section className="pt-20 sm:pt-28">
          <SectionHead
            id="habits"
            eyebrow="Kinds of habit"
            title="Ten shapes, so the habit fits your life"
            text="A new habit asks two questions: how often, and what do you record. The answers below cover most things people track. Each example is a real habit in the demo account."
          />
          <ul className="mt-9 grid gap-4 md:grid-cols-2">
            {KINDS.map((kind) => (
              <li key={kind.kind} className="flex flex-col overflow-hidden rounded-[22px] border border-line bg-surface">
                <div className={`flex gap-4 p-4 ${kind.wide ? "flex-col" : "flex-row"}`}>
                  <Shot
                    name={kind.shot}
                    alt={`The ${kind.example} tile on the Today screen`}
                    sizes={kind.wide ? "(min-width: 768px) 500px, 90vw" : "150px"}
                    className={kind.wide ? "h-auto w-full rounded-[20px]" : "h-auto w-[132px] shrink-0 self-start rounded-[20px] sm:w-[150px]"}
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-[12.5px] font-semibold uppercase tracking-[0.06em]" style={{ color: kind.color }}>
                      <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: kind.color }} />
                      {kind.example}
                    </p>
                    <h3 className="mt-1.5 text-[19px] font-semibold leading-snug tracking-[-0.01em] text-ink">{kind.kind}</h3>
                    <p className="mt-2 text-[14.5px] leading-relaxed text-ink-soft">{kind.text}</p>
                  </div>
                </div>
                <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-line bg-sunken/60 px-4 py-3">
                  <span className="mr-1 text-[12.5px] font-medium text-muted">Set it up:</span>
                  {kind.setup.map((step, index) => (
                    <span key={step} className="flex items-center gap-1.5">
                      {index > 0 && <span aria-hidden className="text-[12px] text-muted">→</span>}
                      <span className="rounded-full border border-line bg-surface px-2.5 py-1 text-[12.5px] font-medium text-ink">{step}</span>
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-5 max-w-[640px] text-[14.5px] leading-relaxed text-muted">
            A habit you stopped does not have to be deleted. Archive it: it leaves Today and the grid from that day on,
            its history stays, and you can restore it later.
          </p>
        </section>

        {/* --- what a day holds ------------------------------------------------ */}
        <section className="pt-20 sm:pt-28">
          <SectionHead
            id="day"
            eyebrow="What a day holds"
            title="More than a tick"
            text="Open any day of any habit. What you type is saved as you type it: there is no Save button to forget. You can fill in a past day, and move an entry to another day when you logged it on the wrong one."
          />
          <ul className="-mx-5 mt-9 flex snap-x scroll-px-5 gap-4 overflow-x-auto px-5 pb-3 quiet-scroll lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0">
            {DAY.map((item) => (
              <li key={item.shot} className="w-[230px] shrink-0 snap-start lg:w-auto">
                <div className={`${FRAME} rounded-[16px]`}>
                  <Shot name={item.shot} alt={`The entry editor: ${item.title.toLowerCase()}`} sizes="(min-width: 1024px) 205px, 230px" className="h-auto w-full" />
                </div>
                <h3 className="mt-3 text-[15px] font-semibold text-ink">{item.title}</h3>
                <p className="mt-1 text-[13.5px] leading-relaxed text-ink-soft">{item.text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* --- views ----------------------------------------------------------- */}
        <section className="pt-20 sm:pt-28">
          <SectionHead
            id="views"
            eyebrow="Views"
            title="Six ways to look at the same days"
            text="You log once. Each view answers a different question: what is left today, how the month went, what you wrote, how the lifts move."
          />
          {/* A desktop screen is too small to read on a phone, so a phone gets the phone's own screens. */}
          <ul className="-mx-5 mt-9 flex snap-x scroll-px-5 gap-4 overflow-x-auto px-5 pb-3 quiet-scroll md:hidden">
            {VIEWS.map((view) => (
              <li key={view.title} className="w-[240px] shrink-0 snap-start">
                <div className={`${FRAME} rounded-[24px]`}>
                  <Shot name={view.phone} alt={`The ${view.title} view on a phone`} sizes="240px" className="h-auto w-full" />
                </div>
                <h3 className="mt-3 text-[16px] font-semibold tracking-[-0.01em] text-ink">{view.title}</h3>
                <p className="mt-1 text-[13.5px] leading-relaxed text-ink-soft">{view.text}</p>
              </li>
            ))}
          </ul>
          <ul className="mt-9 hidden gap-x-5 gap-y-9 md:grid md:grid-cols-2">
            {VIEWS.map((view) => (
              <li key={view.title}>
                <div className={FRAME}>
                  <Shot name={view.shot} alt={`The ${view.title} view`} sizes="540px" className="h-auto w-full" />
                </div>
                <h3 className="mt-4 text-[18px] font-semibold tracking-[-0.01em] text-ink">{view.title}</h3>
                <p className="mt-1 text-[14.5px] leading-relaxed text-ink-soft">{view.text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* --- customise ------------------------------------------------------- */}
        <section className="pt-20 sm:pt-28">
          <SectionHead
            id="customise"
            eyebrow="Make it yours"
            title="Your habits, your colours, your pictures"
            text="Everything about a habit can change after you made it: the schedule, the target, the picture. Past days are scored again by the new rule, and nothing you logged is rewritten."
          />
          <div className="mt-9 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,2fr)] items-start gap-4">
              <figure>
                <div className={`${FRAME} rounded-[16px]`}>
                  <Shot name="manage-habits" alt="Manage habits: a name, a colour, how often and what to record" sizes="(min-width: 1024px) 320px, 65vw" className="h-auto w-full" />
                </div>
                <figcaption className="mt-2 text-[13px] text-muted">Manage habits</figcaption>
              </figure>
              <figure>
                <div className={`${FRAME} rounded-[14px]`}>
                  <Shot name="look" alt="The Look menu: themes, layouts and typefaces" sizes="(min-width: 1024px) 130px, 26vw" className="h-auto w-full" />
                </div>
                <figcaption className="mt-2 text-[13px] text-muted">Look</figcaption>
              </figure>
            </div>
            <div>
              <ul className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
                {CUSTOM.map((item) => (
                  <li key={item.title}>
                    <h3 className="text-[15.5px] font-semibold text-ink">{item.title}</h3>
                    <p className="mt-1 text-[14px] leading-relaxed text-ink-soft">{item.text}</p>
                  </li>
                ))}
              </ul>
              <figure className="mt-7">
                <div className={FRAME}>
                  <Shot name="desktop-today-midnight" alt="The Today screen in the Midnight theme with the Lexend typeface" sizes="(min-width: 1024px) 620px, 92vw" className="h-auto w-full" />
                </div>
                <figcaption className="mt-2 text-[13px] text-muted">The same account in the Midnight theme, with Lexend</figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* --- phone ----------------------------------------------------------- */}
        <section className="pt-20 sm:pt-28">
          <SectionHead
            id="phone"
            eyebrow="On your phone"
            title="Made for the moment you do the habit"
            text="Open the site on a phone and add it to the home screen: it opens like an app, with no browser bars. It also works with no signal. What you log offline is kept on the phone and sent when the connection is back."
          />
          <ul className="-mx-5 mt-9 flex snap-x scroll-px-5 gap-4 overflow-x-auto px-5 pb-3 quiet-scroll lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0">
            {PHONE.map((item) => (
              <li key={item.shot} className="w-[210px] shrink-0 snap-start lg:w-auto">
                <div className={`${FRAME} rounded-[24px]`}>
                  <Shot name={item.shot} alt={`${item.title} on a phone`} sizes="(min-width: 1024px) 205px, 210px" className="h-auto w-full" />
                </div>
                <h3 className="mt-3 text-[15px] font-semibold text-ink">{item.title}</h3>
                <p className="mt-1 text-[13.5px] leading-relaxed text-ink-soft">{item.text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* --- demo ------------------------------------------------------------ */}
        <section className="pt-20 sm:pt-28">
          <div id="demo" className="scroll-mt-28 overflow-hidden rounded-[26px] bg-ink px-6 py-9 text-page sm:px-10 sm:py-12">
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-accent">Try the demo</p>
            <h2 className="mt-2 max-w-[560px] text-[26px] font-semibold leading-tight tracking-[-0.02em] sm:text-[32px]">
              See it with ten days already logged
            </h2>
            <p className="mt-3 max-w-[560px] text-[16px] leading-relaxed opacity-80">
              The demo account holds every habit on this page. Sign in with it, tick Meditate, and look around. It is
              shared, so please leave it as you found it.
            </p>
            <dl className="mt-6 grid max-w-[460px] gap-2.5 text-[15px]">
              <div className="flex items-center justify-between gap-4 rounded-[14px] bg-page/10 px-4 py-3">
                <dt className="opacity-70">Email</dt>
                <dd className="select-all font-mono font-semibold">{DEMO_EMAIL}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 rounded-[14px] bg-page/10 px-4 py-3">
                <dt className="opacity-70">Password</dt>
                <dd className="select-all font-mono font-semibold">{DEMO_PASSWORD}</dd>
              </div>
            </dl>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/" className={`${CTA} bg-accent text-white hover:bg-accent-strong`}>
                Open the app
              </Link>
            </div>
            <p className="mt-6 max-w-[560px] text-[14px] leading-relaxed opacity-70">
              To start your own journal, choose “Create one” on the sign-in screen, then add your first habit from
              Habits.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
