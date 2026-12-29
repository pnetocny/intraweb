import { appearanceStyle, type AppearanceTokens } from "@/lib/appearance";

export function AppearanceStyle({ tokens }: { tokens: AppearanceTokens | null }) {
  const style = appearanceStyle(tokens);
  if (!style) {
    return null;
  }
  const declarations = Object.entries(style)
    .map(([key, value]) => `${key}:${value};`)
    .join("");
  const css = `html:not([data-theme="dark"]){${declarations}}`;
  return <style dangerouslySetInnerHTML={{ __html: css }} />;
}
