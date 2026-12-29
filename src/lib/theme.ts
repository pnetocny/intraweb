export const THEME_STORAGE_KEY = "intraweb-theme";
export const THEME_COOKIE = "intraweb-theme";

export type ThemePreference = "light" | "dark" | "default";
export type AppThemeSetting = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export function parseThemePreference(value: unknown): ThemePreference {
  if (value === "light" || value === "dark" || value === "default") {
    return value;
  }
  return "default";
}

export function parseAppThemeSetting(value: unknown): AppThemeSetting {
  if (value === "light" || value === "dark" || value === "system") {
    return value;
  }
  return "system";
}

export function readDefaultTheme(appearance: unknown): AppThemeSetting {
  if (!appearance || typeof appearance !== "object" || Array.isArray(appearance)) {
    return "system";
  }
  return parseAppThemeSetting((appearance as Record<string, unknown>).defaultTheme);
}

export function resolveDocumentTheme(
  preference: string | null | undefined,
  siteDefault: AppThemeSetting,
): ResolvedTheme | null {
  if (preference === "light" || preference === "dark") {
    return preference;
  }
  if (siteDefault === "light" || siteDefault === "dark") {
    return siteDefault;
  }
  return null;
}

export const THEME_BOOT_SCRIPT = `(function(){try{var r=document.documentElement;var stored=null;try{stored=localStorage.getItem("${THEME_STORAGE_KEY}");}catch(e){}var pref=stored==="light"||stored==="dark"||stored==="default"?stored:(r.getAttribute("data-theme-pref")||"default");var site=r.getAttribute("data-default-theme")||"system";var theme=pref==="light"||pref==="dark"?pref:(site==="light"||site==="dark"?site:(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"));r.setAttribute("data-theme",theme);r.classList.toggle("dark",theme==="dark");r.style.colorScheme=theme;}catch(e){}})();`;
