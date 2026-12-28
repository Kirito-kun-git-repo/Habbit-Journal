/**
 * What the screen does after a habit is done: a ring in the habit's colour that
 * spreads from the tile, and confetti when the whole day is done. Plain DOM and
 * the Web Animations API, on a layer that takes no taps and removes itself.
 */

/** How long a photo tile's border takes to draw: the wave starts when it closes. */
export const RING_MS = 700;

const CONFETTI = 70;

function quiet(): boolean {
  return (
    typeof document === "undefined" ||
    typeof Element.prototype.animate !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function layer(): HTMLElement {
  let found = document.getElementById("celebrate-layer");
  if (!found) {
    found = document.createElement("div");
    found.id = "celebrate-layer";
    found.setAttribute("aria-hidden", "true");
    found.style.cssText = "position:fixed;inset:0;z-index:60;pointer-events:none;overflow:hidden;contain:strict";
    document.body.append(found);
  }
  return found;
}

/** The diameter a ring from (x, y) needs to pass the far corner of a `width` by `height` screen. */
export function waveReach(x: number, y: number, width: number, height: number): number {
  const far = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
  return Math.ceil(far * 2 + 80);
}

/** When the wave from `from` reaches a point `distance` px away, in ms. */
export function waveDelay(distance: number): number {
  return Math.round(Math.min(distance * 1.3, 900));
}

/** A ring in `color` from the middle of `from` across the screen. Every `[data-tile]` lifts as it passes. */
export function wave(from: Element, color: string): void {
  if (quiet()) return;
  const box = from.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const reach = waveReach(x, y, window.innerWidth, window.innerHeight);

  const ring = document.createElement("div");
  ring.style.cssText = `position:absolute;left:${x}px;top:${y}px;border-radius:50%;transform:translate(-50%,-50%);border:3px solid ${color};box-shadow:0 0 22px 4px ${color}aa, inset 0 0 40px 6px ${color}55;will-change:width,height,opacity`;
  layer().append(ring);
  ring.animate(
    [
      { width: "60px", height: "60px", opacity: 1 },
      { width: `${reach * 0.6}px`, height: `${reach * 0.6}px`, opacity: 0.75, offset: 0.6 },
      { width: `${reach}px`, height: `${reach}px`, opacity: 0 },
    ],
    { duration: 1100, easing: "cubic-bezier(.3,.5,.4,1)", fill: "both" },
  ).onfinish = () => ring.remove();

  for (const other of document.querySelectorAll("[data-tile]")) {
    if (other === from) continue;
    const at = other.getBoundingClientRect();
    const distance = Math.hypot(at.left + at.width / 2 - x, at.top + at.height / 2 - y);
    other.animate([{ scale: "1" }, { scale: "1.035" }, { scale: "1" }], {
      duration: 380,
      delay: waveDelay(distance),
      easing: "ease-out",
    });
  }
}

/** Confetti in `colors` from the top of the screen: for a day with everything done. */
export function confetti(colors: string[]): void {
  if (quiet() || colors.length === 0) return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const host = layer();

  for (let index = 0; index < CONFETTI; index++) {
    const piece = document.createElement("i");
    const size = 5 + Math.random() * 6;
    const startX = Math.random() * width;
    const midX = startX + (Math.random() - 0.5) * 80;
    const midY = height * (0.3 + Math.random() * 0.3);
    const turn = (Math.random() - 0.5) * 900;
    piece.style.cssText = `position:absolute;left:0;top:0;width:${size}px;height:${size * (Math.random() > 0.5 ? 1 : 0.45)}px;background:${colors[index % colors.length]};border-radius:${Math.random() > 0.6 ? "50%" : "2px"}`;
    host.append(piece);
    piece.animate(
      [
        { transform: `translate(${startX}px,-10px) rotate(0deg)`, opacity: 1 },
        { transform: `translate(${midX}px,${midY}px) rotate(${turn / 2}deg)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${midX + (Math.random() - 0.5) * 40}px,${height + 20}px) rotate(${turn}deg)`, opacity: 0 },
      ],
      { duration: 1700 + Math.random() * 400, delay: Math.random() * 350, easing: "cubic-bezier(.1,.7,.3,1)", fill: "both" },
    ).onfinish = () => piece.remove();
  }
}
