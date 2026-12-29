import type { Metadata, Viewport } from "next";
import { Courier_Prime, Inter, Lexend, Montserrat, Poppins } from "next/font/google";
import { ServiceWorkerSetup } from "@/components/pwa/ServiceWorkerSetup";
import { THEME_COLORS } from "@/lib/themeColors";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const montserrat = Montserrat({ subsets: ["latin"], variable: "--font-montserrat", display: "swap" });
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});
const lexend = Lexend({ subsets: ["latin"], variable: "--font-lexend", display: "swap" });
const courier = Courier_Prime({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-courier",
  display: "swap",
});

const fontVars = [inter, montserrat, poppins, lexend, courier].map((f) => f.variable).join(" ");

export const metadata: Metadata = {
  // `template` keeps "Habit Journal" in the tab even on nested routes.
  title: { default: "Habit Journal", template: "%s · Habit Journal" },
  description: "A habit tracker that remembers what actually happened.",
  applicationName: "Habit Journal",
  // Opens without browser bars from the iPhone home screen. "Habits" fits under
  // the icon; "Habit Journal" would be cut short.
  appleWebApp: { capable: true, title: "Habits", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // The page itself does not zoom on a phone; a photo zooms in its own viewer.
  maximumScale: 1,
  userScalable: false,
  // Draw under the notch and the gesture bar. The header, the tab bar and
  // full-height sheets pad themselves back out with env(safe-area-inset-*).
  viewportFit: "cover",
  // The browser's bar in the page colour; the script below swaps in the saved theme's.
  themeColor: THEME_COLORS.warm,
};

// Applies the saved theme before first paint so the page never flashes the
// default one on the way to the chosen one. The browser's bar follows it. If
// Next's theme-color tag is not in the head yet, the script adds one; the
// first tag in the document is the one browsers use, and SettingsSync keeps
// every tag in step afterwards.
const NO_FLASH = `
try {
  var s = JSON.parse(localStorage.getItem("habit-journal/settings") || "{}").state || {};
  document.documentElement.dataset.theme = s.theme || "warm";
  document.documentElement.dataset.font = s.font || "inter";
} catch (e) {
  document.documentElement.dataset.theme = "warm";
  document.documentElement.dataset.font = "inter";
}
try {
  var colors = ${JSON.stringify(THEME_COLORS)};
  var meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  meta.content = colors[document.documentElement.dataset.theme] || colors.warm;
} catch (e) {}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVars} data-theme="warm" data-font="inter">
      <head>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH }} />
      </head>
      <body>
        {children}
        <ServiceWorkerSetup />
      </body>
    </html>
  );
}
