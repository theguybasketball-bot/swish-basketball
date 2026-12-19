import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Arqos — AI Shooting Tracker",
  description:
    "Point your camera at the hoop. Arqos automatically counts makes and misses, finds the 3-point line and coaches your weak spots.",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Arqos" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#000000",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
