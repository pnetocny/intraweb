export const MANDATORY_OPEN_EVENT = "intraweb-mandatory-open";

export type MandatoryOpenDetail = {
  articleId: string;
};

export function requestOpenMandatoryArticle(articleId: string): void {
  window.dispatchEvent(new CustomEvent<MandatoryOpenDetail>(MANDATORY_OPEN_EVENT, { detail: { articleId } }));
}

export function pendingMandatoryBannerLabel(count: number, firstTitle: string): string {
  if (count <= 1) {
    return `Máte nepřečtenou povinnou zprávu: ${firstTitle}`;
  }
  if (count >= 2 && count <= 4) {
    return `Máte ${count} nepřečtené povinné zprávy`;
  }
  return `Máte ${count} nepřečtených povinných zpráv`;
}

export function pendingMandatoryBannerAction(count: number): string {
  return count > 1 ? "Zobrazit a potvrdit" : "Přečíst a potvrdit";
}
