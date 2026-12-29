import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { Source_Sans_3 } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";
import { ThemeRuntime } from "@/components/layout/ThemeRuntime";
import { getSiteAppearance } from "@/lib/appearance";
import {
  THEME_BOOT_SCRIPT,
  THEME_COOKIE,
  parseThemePreference,
  resolveDocumentTheme,
} from "@/lib/theme";
import "./globals.css";

export const instant = false;

const sourceSans = Source_Sans_3({
  subsets: ["latin", "latin-ext"],
  variable: "--font-source-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Monet+ Intranet",
  description: "Firemní intranet Monet+.",
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icons/icon-192.png",
  },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  let defaultTheme: "light" | "dark" | "system" = "system";
  try {
    defaultTheme = (await getSiteAppearance()).defaultTheme;
  } catch {
    defaultTheme = "system";
  }
  const preference = parseThemePreference(cookieStore.get(THEME_COOKIE)?.value);
  const resolved = resolveDocumentTheme(preference === "default" ? null : preference, defaultTheme);

  return (
    <html
      lang="cs"
      className={`${sourceSans.variable} h-full antialiased${resolved === "dark" ? " dark" : ""}`}
      data-default-theme={defaultTheme}
      data-theme-pref={preference}
      data-theme={resolved ?? undefined}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-[var(--surface)] text-[var(--text-primary)]">
        <TooltipProvider>
          <ThemeRuntime />
          {children}
          <Toaster />
          <ServiceWorkerRegister />
        </TooltipProvider>
      </body>
    </html>
  );
}
