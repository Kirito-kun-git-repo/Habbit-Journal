import type { MetadataRoute } from "next";
import { THEME_COLORS } from "@/lib/themeColors";

/**
 * The web app manifest, served at /manifest.webmanifest. It makes the site
 * installable: a name, home-screen icons and a window without browser bars.
 * `?source=pwa` tells a launch from the installed app apart from a visit.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Habit Journal",
    short_name: "Habits",
    description: "A habit tracker that remembers what actually happened.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    // The warm theme's page colour, for the launch screen. Once the page runs,
    // its theme-color tag follows the chosen theme.
    background_color: THEME_COLORS.warm,
    theme_color: THEME_COLORS.warm,
    categories: ["health", "lifestyle", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
