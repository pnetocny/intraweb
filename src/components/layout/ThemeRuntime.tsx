"use client";

import { useEffect } from "react";
import { persistThemeChoice, resolveClientTheme, applyResolvedTheme } from "@/lib/theme-client";
import { THEME_STORAGE_KEY, parseThemePreference, type ThemePreference } from "@/lib/theme";

export function ThemeRuntime({ serverPreference }: { serverPreference?: ThemePreference | null }) {
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      stored = null;
    }
    if (!stored && serverPreference) {
      persistThemeChoice(parseThemePreference(serverPreference));
    } else {
      applyResolvedTheme(resolveClientTheme(parseThemePreference(stored ?? serverPreference ?? "default")));
    }

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      let current: string | null = null;
      try {
        current = localStorage.getItem(THEME_STORAGE_KEY);
      } catch {
        current = null;
      }
      const preference = parseThemePreference(current ?? serverPreference ?? "default");
      if (preference === "light" || preference === "dark") {
        return;
      }
      const site = document.documentElement.getAttribute("data-default-theme");
      if (site === "light" || site === "dark") {
        return;
      }
      applyResolvedTheme(media.matches ? "dark" : "light");
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [serverPreference]);

  return null;
}
