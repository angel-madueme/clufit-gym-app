// Rule: every new page must export its own title.
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { readBackgroundThemeColors } from "./read-theme-colors";
import "../styles/tokens.css";
import "./globals.css";

const spaceGrotesk = localFont({
  src: [
    {
      path: "../fonts/space-grotesk/space-grotesk-latin-wght-normal.woff2",
      weight: "400 700",
      style: "normal",
    },
    {
      path: "../fonts/space-grotesk/space-grotesk-latin-ext-wght-normal.woff2",
      weight: "400 700",
      style: "normal",
    },
  ],
  display: "swap",
  variable: "--font-space-grotesk",
});

const dmSans = localFont({
  src: [
    {
      path: "../fonts/dm-sans/dm-sans-latin-wght-normal.woff2",
      weight: "400 700",
      style: "normal",
    },
    {
      path: "../fonts/dm-sans/dm-sans-latin-ext-wght-normal.woff2",
      weight: "400 700",
      style: "normal",
    },
  ],
  display: "swap",
  variable: "--font-dm-sans",
});

const themeColors = readBackgroundThemeColors();

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: themeColors.light },
    { media: "(prefers-color-scheme: dark)", color: themeColors.dark },
  ],
};

export const metadata: Metadata = {
  title: {
    default: "Clufit",
    template: "%s | Clufit",
  },
  description: "Your gym, answered anytime.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${spaceGrotesk.variable} ${dmSans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
