// Renders the app's PNG icons from their SVG sources with sharp, the copy
// Next.js already installs. The PNGs are committed, so builds never run this:
// run `npm run icons` after changing src/app/icon.svg or scripts/icons/maskable.svg.
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ORANGE = "#F97316";
const root = new URL("../", import.meta.url);
const icon = await readFile(new URL("src/app/icon.svg", root));
const maskable = await readFile(new URL("scripts/icons/maskable.svg", root));

/**
 * Draws a 32-unit SVG at `size` px. `solid` fills any see-through pixels
 * orange and drops the alpha channel.
 */
async function render(svg, size, out, solid = false) {
  // 72 dpi draws one SVG unit per pixel: scale it, so the vector is drawn at
  // full size instead of being blown up from 32 px.
  let image = sharp(svg, { density: (72 * size) / 32 }).resize(size, size);
  if (solid) image = image.flatten({ background: ORANGE });
  await image.png().toFile(fileURLToPath(new URL(out, root)));
  console.log(`${out} ${size}x${size}`);
}

await mkdir(new URL("public/icons/", root), { recursive: true });
await render(icon, 192, "public/icons/icon-192.png");
await render(icon, 512, "public/icons/icon-512.png");
await render(maskable, 192, "public/icons/maskable-192.png", true);
await render(maskable, 512, "public/icons/maskable-512.png", true);
// iOS rounds the corners itself and shows see-through pixels as black.
await render(icon, 180, "src/app/apple-icon.png", true);
