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

export function revalidateSpecificPage(id: string, slug: string): void {
  revalidatePageSurfaces();
  safeRevalidate(`/stranky/${slug}`);
  safeRevalidate(`/sprava/stranky/${id}`);
}

export function revalidateManageSurfaces(): void {
  safeRevalidate("/", "layout");
  safeRevalidate("/aktuality");
  safeRevalidate("/aktuality/[slug]", "page");
  safeRevalidate("/dokumenty");
  safeRevalidate("/formulare");
  safeRevalidate("/formulare/[slug]", "page");
  safeRevalidate("/sprava/aktuality");
  safeRevalidate("/sprava/aktuality/[id]", "page");
  safeRevalidate("/sprava/dokumenty");
  safeRevalidate("/sprava/formulare");
  safeRevalidate("/sprava/formulare/[id]", "page");
  safeRevalidate("/sprava/import");
  revalidatePageSurfaces();
}

export function revalidateMandatorySurfaces(): void {
  safeRevalidate("/", "layout");
  safeRevalidate("/");
  safeRevalidate("/aktuality");
  safeRevalidate("/aktuality/[slug]", "page");
  safeRevalidate("/nastaveni/povinne-cteni");
  safeRevalidate("/nastaveni/domov");
}

export function revalidateHomeSurfaces(): void {
  safeRevalidate("/", "layout");
  safeRevalidate("/");
  safeRevalidate("/nastaveni/domov");
  safeRevalidate("/nastaveni/povinne-cteni");
  safeRevalidate("/nastaveni-uctu");
  safeRevalidate("/profil");
}

export function revalidatePollSurfaces(): void {
  safeRevalidate("/", "layout");
  safeRevalidate("/");
  safeRevalidate("/aktuality");
  safeRevalidate("/aktuality/[slug]", "page");
  safeRevalidate("/sprava/aktuality");
  safeRevalidate("/sprava/ankety");
  safeRevalidate("/sprava/ankety/[id]", "page");
}

export function revalidateQuickLinksSurfaces(): void {
  safeRevalidate("/", "layout");
  safeRevalidate("/");
  safeRevalidate("/sprava/rychle-odkazy");
}

export function revalidateMerchSurfaces(): void {
  safeRevalidate("/", "layout");
  safeRevalidate("/");
  safeRevalidate("/merch");
  safeRevalidate("/merch/[slug]", "page");
  safeRevalidate("/sprava/merch");
  safeRevalidate("/sprava/merch/[id]", "page");
}

export function revalidateDocumentSurfaces(): void {
  safeRevalidate("/");
  safeRevalidate("/dokumenty");
  safeRevalidate("/sprava/dokumenty");
  safeRevalidate("/stranky/[slug]", "page");
  safeRevalidate("/aktuality/[slug]", "page");
}

export function revalidateAuditSurfaces(): void {
  safeRevalidate("/nastaveni/audit");
}

export function revalidateChatbotSettingsSurfaces(): void {
  safeRevalidate("/nastaveni/chatbot");
  safeRevalidate("/asistent");
}

export function revalidateSectionHeroSurfaces(href?: string): void {
  safeRevalidate("/nastaveni/vzhled");
  safeRevalidate("/nastaveni/domov");
  if (href) {
    safeRevalidate(href);
    return;
  }
  safeRevalidate("/aktuality");
  safeRevalidate("/stranky");
  safeRevalidate("/dokumenty");
  safeRevalidate("/formulare");
  safeRevalidate("/lide");
  safeRevalidate("/lide/organizace");
  safeRevalidate("/dochazka");
  safeRevalidate("/kalendar");
  safeRevalidate("/merch");
  safeRevalidate("/asistent");
  safeRevalidate("/napoveda");
}
