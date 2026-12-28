export function hasReceiptForVersion(
  receipts: Array<{ articleVersion: number }>,
  articleVersion: number,
): boolean {
  return receipts.some((receipt) => receipt.articleVersion === articleVersion);
}

export function shouldRequireMandatoryRead(input: {
  isMandatory: boolean;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  articleVersion: number;
  receipts: Array<{ articleVersion: number }>;
}): boolean {
  if (!input.isMandatory || input.status !== "PUBLISHED") {
    return false;
  }
  return !hasReceiptForVersion(input.receipts, input.articleVersion);
}

export function nextArticleVersion(input: {
  currentVersion: number;
  wasPublished: boolean;
  titleChanged: boolean;
  bodyChanged: boolean;
  mandatoryChanged: boolean;
  requireNewConfirmation: boolean;
}): number {
  if (!input.wasPublished) {
    return input.currentVersion;
  }
  const substantial = input.titleChanged || input.bodyChanged || input.mandatoryChanged;
  if (substantial || input.requireNewConfirmation) {
    return input.currentVersion + 1;
  }
  return input.currentVersion;
}
