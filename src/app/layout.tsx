import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "katex/dist/katex.min.css";
import "./globals.css";
import { PREFERENCES_BOOT_SCRIPT } from "@/components/a11y/Preferences";
import { PwaRegister } from "@/components/PwaRegister";

export const metadata: Metadata = {
  title: { default: "JEE 2028 Prep", template: "%s · JEE 2028 Prep" },
  description: "Weekly and grand tests, reports and trackers for JEE preparation.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "JEE Prep", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F7F8FA",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFERENCES_BOOT_SCRIPT }} />
      </head>
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
