function hasControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function isSafeRelativePath(trimmed: string): boolean {
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return false;
  }
  if (trimmed.includes("\\") || hasControlChars(trimmed)) {
    return false;
  }
  return !trimmed.toLowerCase().includes("javascript:");
}

/**
 * Bezpečná URL pro média (obrázky, videa, soubory): povolí pouze https:// nebo relativní /.
 */
export function isSafeContentUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || hasControlChars(trimmed)) {
    return false;
  }
  if (trimmed.startsWith("/")) {
    return isSafeRelativePath(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Bezpečná URL pro hypertextové odkazy v obsahu:
 * povolí výhradně https://, http://, mailto: nebo relativní cestu /.
 * Odmítne javascript:, data:, vbscript:, protokolově relativní // apod.
 */
export function isSafeLinkUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || hasControlChars(trimmed)) {
    return false;
  }
  if (trimmed.startsWith("/")) {
    return isSafeRelativePath(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return Boolean(parsed.hostname);
    }
    if (parsed.protocol === "mailto:") {
      const recipient = trimmed.slice("mailto:".length).split("?")[0]?.trim() ?? "";
      return recipient.length > 0 && recipient.includes("@") && !/\s/.test(recipient);
    }
    return false;
  } catch {
    return false;
  }
}
