import { revalidatePath } from "next/cache";

function safeRevalidate(path: string, type?: "page" | "layout"): void {
  try {
    if (type) {
      revalidatePath(path, type);
      return;
    }
    revalidatePath(path);
  } catch {
    // Mimo Next.js request (testy) revalidace není k dispozici.
  }
}

export function revalidateTagSurfaces(): void {
  safeRevalidate("/", "layout");
  safeRevalidate("/aktuality");
  safeRevalidate("/aktuality/[slug]", "page");
  safeRevalidate("/dokumenty");
  safeRevalidate("/asistent");
  safeRevalidate("/sprava/stitky");
  safeRevalidate("/sprava/aktuality");
  safeRevalidate("/sprava/dokumenty");
  safeRevalidate("/nastaveni/stitky");
}

export function revalidatePageSurfaces(): void {
  safeRevalidate("/", "layout");
  safeRevalidate("/stranky");
  safeRevalidate("/stranky/[slug]", "page");
  safeRevalidate("/sprava/stranky");
  safeRevalidate("/sprava/stranky/[id]", "page");
}

export function revalidateMandatorySurfaces(): void {
  safeRevalidate("/", "layout");
  safeRevalidate("/");
  safeRevalidate("/aktuality");
  safeRevalidate("/aktuality/[slug]", "page");
}
