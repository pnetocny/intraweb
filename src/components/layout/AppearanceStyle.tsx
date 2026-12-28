import { appearanceStyle, type AppearanceTokens } from "@/lib/appearance";

export function AppearanceStyle({ tokens }: { tokens: AppearanceTokens | null }) {
  const style = appearanceStyle(tokens);
  if (!style) {
    return null;
  }
  const css = `:root{${Object.entries(style)
    .map(([key, value]) => `${key}:${value};`)
    .join("")}}`;
  return <style dangerouslySetInnerHTML={{ __html: css }} />;
}
