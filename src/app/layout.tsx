import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Source_Sans_3 } from "next/font/google";
import "./globals.css";

const sourceSans = Source_Sans_3({
  subsets: ["latin", "latin-ext"],
  variable: "--font-source-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Intraweb — Fáze 1",
  description: "Firemní intraweb — databáze, seed a přihlášení (Fáze 1).",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="cs" className={`${sourceSans.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-[var(--surface)] text-[var(--text-primary)]">
        {children}
      </body>
    </html>
  );
}
