"use client";

import {
  THEME_COOKIE,
  THEME_STORAGE_KEY,
  parseAppThemeSetting,
  parseThemePreference,
  type ResolvedTheme,
  type ThemePreference,
} from "@/lib/theme";

export function resolveClientTheme(preference: ThemePreference): ResolvedTheme {
  if (preference === "light" || preference === "dark") {
    return preference;
  }
  const site = parseAppThemeSetting(document.documentElement.getAttribute("data-default-theme"));
  if (site === "light" || site === "dark") {
    return site;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyResolvedTheme(theme: ResolvedTheme): void {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
}

export function persistThemeChoice(preference: ThemePreference): void {
  const parsed = parseThemePreference(preference);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, parsed);
  } catch {
    // localStorage může být nedostupné; cookie a DOM zůstanou zdrojem.
  }
  document.cookie = `${THEME_COOKIE}=${parsed}; Path=/; Max-Age=31536000; SameSite=Lax`;
  document.documentElement.setAttribute("data-theme-pref", parsed);
  applyResolvedTheme(resolveClientTheme(parsed));
}

export async function saveThemePreference(preference: ThemePreference): Promise<void> {
  persistThemeChoice(preference);
  await fetch("/api/v1/me", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ themePreference: preference }),
  });
}
