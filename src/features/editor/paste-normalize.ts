import { isProseBgColor, isProseTextColor } from "@/lib/prose-tokens";
import { isSafeContentUrl, isSafeLinkUrl } from "@/lib/safe-url";

const RICH_HTML_TAG_RE =
  /<(?:h[1-6]|a\s+[^>]*href\s*=|ul|ol|li|table|thead|tbody|tr|th|td|blockquote|strong|em|i|u|s|del|sup|sub)\b|MsoHeading|role\s*=\s*["']heading["']|docs-internal-guid/i;

const LITERAL_MARKDOWN_RE =
  /(?:^|\n)#{1,4}\s+\S|\[[^\]]+\]\((?:https?:\/\/|\/)[^)]+\)/;

const ALLOWED_TEXT_ALIGNS = new Set(["left", "center", "right"]);

/**
 * Rozhodne, zda při vložení ze schránky použít `text/html` (Word, Google Docs, web,
 * starý intranet) místo přepisu na `text/plain` Markdown.
 * Zabrání situaci, kdy BlockNote kvůli odrážce `- ` nebo číslování `1. ` v `text/plain`
 * zahodí `text/html` a tím zničí nadpisy H1–H4 i hypertextové odkazy.
 */
export function shouldPreferHtmlOverMarkdown(html: string, plain: string): boolean {
  const trimmedHtml = html.trim();
  if (!trimmedHtml) {
    return false;
  }
  if (RICH_HTML_TAG_RE.test(trimmedHtml)) {
    return true;
  }
  // Pokud HTML obsahuje jen obalovací <div>/<span>/<p> bez sémantických tagů a plain text je zjevný Markdown
  if (LITERAL_MARKDOWN_RE.test(plain)) {
    return false;
  }
  // Např. Google Docs / web se stylovaným <span style="font-weight:700"> nebo <b>
  if (/<b\b|font-weight\s*:\s*(?:bold|[6-9]00)|font-style\s*:\s*italic/i.test(trimmedHtml)) {
    return true;
  }
  return false;
}

/**
 * Z inline atributu `style="..."` odstraní cizí barvy, pozadí, fonty a velikosti písma,
 * ale zachová strukturní formátování (tučné, kurzíva, podtržení, přeškrtnutí, zarovnání, indexy).
 */
export function stripDisallowedInlineCss(styleAttr: string): string {
  const kept: string[] = [];
  for (const part of styleAttr.split(";")) {
    const colon = part.indexOf(":");
    if (colon <= 0) {
      continue;
    }
    const prop = part.slice(0, colon).trim().toLowerCase();
    const rawValue = part.slice(colon + 1).trim();
    const value = rawValue.replace(/\s*!important\s*$/i, "").trim();
    if (!value) {
      continue;
    }

    if (prop === "font-weight") {
      if (/^(bold|bolder|[6-9]00)$/i.test(value)) {
        kept.push(`font-weight: ${value}`);
      }
      continue;
    }
    if (prop === "font-style") {
      if (/^(italic|oblique)$/i.test(value)) {
        kept.push(`font-style: ${value}`);
      }
      continue;
    }
    if (prop === "text-decoration" || prop === "text-decoration-line") {
      if (/\b(underline|line-through)\b/i.test(value)) {
        kept.push(`${prop}: ${value}`);
      }
      continue;
    }
    if (prop === "text-align") {
      const lowered = value.toLowerCase();
      if (ALLOWED_TEXT_ALIGNS.has(lowered)) {
        kept.push(`text-align: ${lowered}`);
      }
      continue;
    }
    if (prop === "vertical-align") {
      const lowered = value.toLowerCase();
      if (lowered === "super" || lowered === "sub") {
        kept.push(`vertical-align: ${lowered}`);
      }
    }
  }
  return kept.join("; ");
}

function unwrapElement(el: Element): void {
  const parent = el.parentNode;
  if (!parent) {
    return;
  }
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el);
  }
  parent.removeChild(el);
}

function replaceTagName(doc: Document, el: Element, nextTag: string): Element {
  const replacement = doc.createElement(nextTag);
  while (el.firstChild) {
    replacement.appendChild(el.firstChild);
  }
  const style = el.getAttribute("style");
  if (style) {
    replacement.setAttribute("style", style);
  }
  el.parentNode?.replaceChild(replacement, el);
  return replacement;
}

function headingLevelFromElement(el: Element): 1 | 2 | 3 | 4 | null {
  const tag = el.tagName.toLowerCase();
  if (tag === "h5" || tag === "h6") {
    return 4;
  }
  const role = el.getAttribute("role")?.toLowerCase();
  if (role === "heading") {
    const rawLevel = Number(el.getAttribute("aria-level") ?? "2");
    if (Number.isInteger(rawLevel) && rawLevel >= 1) {
      return Math.min(rawLevel, 4) as 1 | 2 | 3 | 4;
    }
  }
  const className = el.getAttribute("class") ?? "";
  const msoMatch = /\bMsoHeading([1-6])\b/i.exec(className);
  if (msoMatch?.[1]) {
    return Math.min(Number(msoMatch[1]), 4) as 1 | 2 | 3 | 4;
  }
  if (/\bMsoTitle\b/i.test(className)) {
    return 1;
  }
  if (/\bMsoSubtitle\b/i.test(className)) {
    return 2;
  }
  return null;
}

/**
 * Přizpůsobí vložené HTML z Wordu, Google Docs, webu či starého intranetu formátování intrawebu:
 * - zachová nadpisy H1–H4 (H5/H6 a Word MsoHeading převede na H1–H4),
 * - zachová bezpečné odkazy <a href="...">, tučné, kurzívu, podtržení, seznamy, citace, tabulky a kód,
 * - odstraní cizí barvy, pozadí, fonty, velikosti písma a nebezpečné URL/skripty.
 */
export function normalizePastedHtmlForIntraweb(html: string): string {
  if (typeof DOMParser === "undefined") {
    return html;
  }

  const parsed = new DOMParser().parseFromString(html, "text/html");
  const root = parsed.body;
  if (!root) {
    return html;
  }

  // 1. Odstraň nebezpečné nebo neobsahové elementy
  for (const el of Array.from(
    root.querySelectorAll("script, style, meta, link, noscript, iframe, object, embed, svg"),
  )) {
    el.remove();
  }

  // 2. Rozbal Google Docs obalovací <b style="font-weight:normal" id="docs-internal-guid-...">
  for (const el of Array.from(root.querySelectorAll("b"))) {
    const id = el.getAttribute("id") ?? "";
    const style = el.getAttribute("style") ?? "";
    if (id.startsWith("docs-internal-guid-") || /font-weight\s*:\s*normal/i.test(style)) {
      unwrapElement(el);
    }
  }

  // 3. Přemapuj H5/H6, Word MsoHeading a ARIA heading na H1–H4
  for (const el of Array.from(root.querySelectorAll("*"))) {
    if (!el.isConnected) {
      continue;
    }
    const mappedLevel = headingLevelFromElement(el);
    if (mappedLevel) {
      replaceTagName(parsed, el, `h${mappedLevel}`);
    }
  }

  // 4. Rozbal zastaralé <font> tagy se zachováním obsahu
  for (const el of Array.from(root.querySelectorAll("font"))) {
    unwrapElement(el);
  }

  // 5. Prověř odkazy a obrázky
  for (const anchor of Array.from(root.querySelectorAll("a"))) {
    const href = anchor.getAttribute("href")?.trim() ?? "";
    if (!href || !isSafeLinkUrl(href)) {
      unwrapElement(anchor);
      continue;
    }
    anchor.setAttribute("href", href);
  }

  for (const img of Array.from(root.querySelectorAll("img"))) {
    const src = img.getAttribute("src")?.trim() ?? "";
    if (!src.startsWith("/api/v1/media/") || !isSafeContentUrl(src)) {
      img.remove();
    }
  }

  // 6. Vyčisti styly a cizí barevné atributy ze všech zbývajících elementů
  for (const el of Array.from(root.querySelectorAll("*"))) {
    const style = el.getAttribute("style");
    if (style) {
      const cleanedStyle = stripDisallowedInlineCss(style);
      if (cleanedStyle) {
        el.setAttribute("style", cleanedStyle);
      } else {
        el.removeAttribute("style");
      }
    }

    el.removeAttribute("color");
    el.removeAttribute("bgcolor");
    el.removeAttribute("face");
    el.removeAttribute("size");

    const dataTextColor = el.getAttribute("data-text-color");
    if (dataTextColor && !isProseTextColor(dataTextColor)) {
      el.removeAttribute("data-text-color");
    }
    const dataBgColor = el.getAttribute("data-background-color");
    if (dataBgColor && !isProseBgColor(dataBgColor)) {
      el.removeAttribute("data-background-color");
    }
  }

  return root.innerHTML;
}
