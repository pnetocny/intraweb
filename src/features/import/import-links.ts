import { isSafeLinkUrl } from "@/lib/safe-url";
import { markdownToBlockNote, sanitizeImportedBlocks } from "@/lib/blocknote-import";
import {
  validateBlockNoteContent,
  type BlockNoteBlock,
  type BlockNoteInline,
} from "@/lib/blocknote-content";
import type {
  DetectedLink,
  ImportLinkAction,
  ImportLinkKind,
  LinkDecision,
} from "@/features/import/import-schema";

const DANGEROUS_SCHEME_RE = /^\s*(javascript|data|vbscript|file|blob)\s*:/i;
const ANY_SCHEME_RE = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;
const DOWNLOADABLE_FILE_RE = /\.(pdf|docx?|xlsx?|pptx?|zip)(\?|#|$)/i;

const OLD_INTERNAL_HOST_PATTERNS = [
  /(^|\.)intranet(\.|$)/i,
  /(^|\.)intra(\.|$)/i,
  /(^|\.)old(\.|$)/i,
  /(^|\.)legacy(\.|$)/i,
  /(^|\.)sharepoint(\.|$)/i,
  /(^|\.)confluence(\.|$)/i,
  /(^|\.)wiki(\.|$)/i,
  /\.(local|lan|internal|corp|home|arpa)$/i,
  /^localhost$/i,
  /^\d{1,3}(\.\d{1,3}){3}$/,
];

function hasControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function isOldInternalHostname(hostname: string): boolean {
  const lowered = hostname.trim().toLowerCase();
  return OLD_INTERNAL_HOST_PATTERNS.some((pattern) => pattern.test(lowered));
}

function defaultActionForKind(kind: ImportLinkKind, url: string): ImportLinkAction {
  if (kind === "BLOCKED_UNSAFE") {
    return "remove";
  }
  if (kind === "GOOGLE_DRIVE_DOC" || kind === "GOOGLE_DRIVE_FOLDER") {
    return "keep_with_reminder";
  }
  if (DOWNLOADABLE_FILE_RE.test(url)) {
    return "keep_with_reminder";
  }
  return "keep";
}

function noteForKind(kind: ImportLinkKind, url: string): string {
  switch (kind) {
    case "GOOGLE_DRIVE_DOC":
      return "Odkaz na Google Dokument — zvažte stažení do sekce Dokumenty pro trvalou dostupnost a AI vyhledávání.";
    case "GOOGLE_DRIVE_FOLDER":
      return "Odkaz na složku či soubor na Google Disku — ověřte oprávnění a případně nahrajte podklady do Dokumentů.";
    case "OLD_INTERNAL":
      return "Pravděpodobně odkaz ze starého intranetu — před publikací jej přemapujte na novou stránku nebo odeberte.";
    case "BLOCKED_UNSAFE":
      return "Nebezpečné schéma URL (např. javascript:, data:, vbscript: nebo //). Uložení je zakázáno.";
    case "EXTERNAL_HTTPS":
      if (DOWNLOADABLE_FILE_RE.test(url)) {
        return "Externí soubor ke stažení — zvažte jeho nahrání přímo do sekce Dokumenty.";
      }
      return "Bezpečný externí odkaz.";
  }
}

export function classifyLinkUrl(rawUrl: string): {
  kind: ImportLinkKind;
  safe: boolean;
  defaultAction: ImportLinkAction;
  note: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed || hasControlChars(trimmed) || trimmed.includes("\\")) {
    return {
      kind: "BLOCKED_UNSAFE",
      safe: false,
      defaultAction: "remove",
      note: noteForKind("BLOCKED_UNSAFE", trimmed),
    };
  }

  if (
    DANGEROUS_SCHEME_RE.test(trimmed) ||
    trimmed.startsWith("//") ||
    trimmed.toLowerCase().includes("javascript:")
  ) {
    return {
      kind: "BLOCKED_UNSAFE",
      safe: false,
      defaultAction: "remove",
      note: noteForKind("BLOCKED_UNSAFE", trimmed),
    };
  }

  // Relative paths from old intranet (/foo, ./foo, ../foo, foo/bar.html)
  if (trimmed.startsWith("/") || trimmed.startsWith("./") || trimmed.startsWith("../")) {
    const safe = isSafeLinkUrl(trimmed);
    const kind: ImportLinkKind = safe ? "OLD_INTERNAL" : "OLD_INTERNAL";
    return {
      kind,
      safe,
      defaultAction: safe ? defaultActionForKind(kind, trimmed) : "remove",
      note: safe
        ? noteForKind("OLD_INTERNAL", trimmed)
        : "Relativní cesta mimo kořen (např. ./ nebo ../) není v novém editoru povolena — přemapujte na novou stránku nebo odeberte.",
    };
  }

  const schemeMatch = ANY_SCHEME_RE.exec(trimmed);
  if (!schemeMatch) {
    // No scheme in a markdown link like [text](benefity.aspx) -> old internal relative reference
    return {
      kind: "OLD_INTERNAL",
      safe: false,
      defaultAction: "remove",
      note: "Relativní odkaz bez počátečního lomítka — přemapujte na novou URL nebo odeberte.",
    };
  }

  const scheme = schemeMatch[1]?.toLowerCase() ?? "";
  if (scheme !== "https" && scheme !== "http" && scheme !== "mailto") {
    return {
      kind: "BLOCKED_UNSAFE",
      safe: false,
      defaultAction: "remove",
      note: noteForKind("BLOCKED_UNSAFE", trimmed),
    };
  }

  if (!isSafeLinkUrl(trimmed)) {
    return {
      kind: "BLOCKED_UNSAFE",
      safe: false,
      defaultAction: "remove",
      note: noteForKind("BLOCKED_UNSAFE", trimmed),
    };
  }

  if (scheme === "mailto") {
    return {
      kind: "EXTERNAL_HTTPS",
      safe: true,
      defaultAction: "keep",
      note: "E-mailový odkaz.",
    };
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === "docs.google.com") {
      return {
        kind: "GOOGLE_DRIVE_DOC",
        safe: true,
        defaultAction: "keep_with_reminder",
        note: noteForKind("GOOGLE_DRIVE_DOC", trimmed),
      };
    }
    if (host === "drive.google.com") {
      return {
        kind: "GOOGLE_DRIVE_FOLDER",
        safe: true,
        defaultAction: "keep_with_reminder",
        note: noteForKind("GOOGLE_DRIVE_FOLDER", trimmed),
      };
    }
    if (isOldInternalHostname(host)) {
      return {
        kind: "OLD_INTERNAL",
        safe: true,
        defaultAction: defaultActionForKind("OLD_INTERNAL", trimmed),
        note: noteForKind("OLD_INTERNAL", trimmed),
      };
    }
    return {
      kind: "EXTERNAL_HTTPS",
      safe: true,
      defaultAction: defaultActionForKind("EXTERNAL_HTTPS", trimmed),
      note: noteForKind("EXTERNAL_HTTPS", trimmed),
    };
  } catch {
    return {
      kind: "BLOCKED_UNSAFE",
      safe: false,
      defaultAction: "remove",
      note: noteForKind("BLOCKED_UNSAFE", trimmed),
    };
  }
}

function stripTrailingPunctuation(url: string): string {
  return url.replace(/[.,;:!?)]+$/, "");
}

export function extractAndClassifyLinks(markdown: string): DetectedLink[] {
  const found = new Map<string, DetectedLink>();
  let counter = 1;

  const addLink = (rawUrl: string, rawLabel: string) => {
    const url = rawUrl.trim();
    if (!url) {
      return;
    }
    if (found.has(url)) {
      return;
    }
    const classification = classifyLinkUrl(url);
    found.set(url, {
      id: `link-${counter}`,
      url,
      label: rawLabel.trim() || url,
      kind: classification.kind,
      safe: classification.safe,
      defaultAction: classification.defaultAction,
      note: classification.note,
    });
    counter += 1;
  };

  // 1. Markdown links [label](url) (ignore image syntax ![alt](url))
  const mdLinkRe = /(?<!!)\[([^\]]+)\]\(([^)\n]+)\)/g;
  let match = mdLinkRe.exec(markdown);
  while (match) {
    const label = match[1] ?? "";
    const target = (match[2] ?? "").trim().split(/\s+/)[0] ?? "";
    addLink(target, label);
    match = mdLinkRe.exec(markdown);
  }

  // 2. HTML <a href="...">label</a>
  const htmlLinkRe = /<a\s+[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  match = htmlLinkRe.exec(markdown);
  while (match) {
    addLink(match[1] ?? "", (match[2] ?? "").replace(/<[^>]+>/g, ""));
    match = htmlLinkRe.exec(markdown);
  }

  // 3. Bare URLs & dangerous inline schemes outside markdown link targets
  const withoutMdLinks = markdown.replace(/(?<!!)\[([^\]]+)\]\(([^)\n]+)\)/g, " $1 ");
  const bareUrlRe =
    /(?:https?:\/\/[^\s<>"')]+|mailto:[^\s<>"')]+|(?:javascript|data|vbscript):[^\s<>"')]+|(?<!:)\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}[^\s<>"')]*)/gi;
  match = bareUrlRe.exec(withoutMdLinks);
  while (match) {
    const candidate = stripTrailingPunctuation(match[0] ?? "");
    addLink(candidate, candidate);
    match = bareUrlRe.exec(withoutMdLinks);
  }

  // 4. Bare relative intranet paths mentioned explicitly in prose (e.g., "na /intranet/benefity")
  const bareRelativeRe = /(?:^|[\s(])(\/[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)+)/g;
  match = bareRelativeRe.exec(withoutMdLinks);
  while (match) {
    const candidate = stripTrailingPunctuation(match[1] ?? "");
    if (!candidate.startsWith("//") && !found.has(candidate)) {
      addLink(candidate, candidate);
    }
    match = bareRelativeRe.exec(withoutMdLinks);
  }

  return [...found.values()];
}

export function detectAttachmentHints(text: string): string[] {
  const hints: string[] = [];
  const seen = new Set<string>();
  const addHint = (key: string, message: string) => {
    if (!seen.has(key)) {
      seen.add(key);
      hints.push(message);
    }
  };

  // Explicit file names like smernice.pdf, formular_2026.docx, tabulka.xlsx
  const fileNameRe = /\b([\p{L}0-9._-]{2,80}\.(pdf|docx|doc|xlsx|xls|pptx|ppt|zip))\b/giu;
  let match = fileNameRe.exec(text);
  while (match) {
    const name = match[1] ?? "";
    const ext = (match[2] ?? "").toUpperCase();
    addHint(
      `file:${name.toLowerCase()}`,
      `Zmínka o souboru ${ext}: „${name}“ — nahrajte jej jako přílohu do Dokumentů a po uložení konceptu doplňte odkaz.`,
    );
    match = fileNameRe.exec(text);
  }

  // Generic attachment mentions in Czech
  if (/\b(viz\s+příloh\w*|v\s+příloze|přiložen\w*|ke\s+stažení|stáhněte\s+si|příloh[ay]\b)/iu.test(text)) {
    addHint(
      "phrase:priloha",
      "Text odkazuje na přílohu ke stažení — zkontrolujte, zda jsou všechny soubory nahrané v sekci Dokumenty.",
    );
  }

  // Generic .pdf / .docx / .xlsx mention without filename
  if (/(?:^|\s)\.(pdf|docx|xlsx)\b|\b(pdf\s+(?:soubor|dokument|příloh\w*|ceník|formulář|návod))\b/iu.test(text)) {
    addHint(
      "phrase:pdf-mention",
      "Text zmiňuje PDF nebo kancelářský dokument — nezapomeňte soubor přiložit jako koncept do Dokumentů.",
    );
  }

  // Image markers & mentions
  if (
    /!\[[^\]]*\]\([^)]+\)|<img\b|\[IMG\]|\[OBR[AÁ]ZEK\]/i.test(text) ||
    /\b(obráz[ek]\w*|fotografi\w*|screenshot\w*|snímek\s+obrazovky|schéma|infografik\w*|plakát\w*)\b/iu.test(text)
  ) {
    addHint(
      "phrase:image",
      "Text zmiňuje obrázek nebo grafiku — obrázky ze starého intranetu se nepřenášejí a je třeba je nahrát v editoru konceptu.",
    );
  }

  return hints;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function applyLinkDecisionsToMarkdown(input: {
  markdown: string;
  linkDecisions: LinkDecision[];
}): { markdown: string; reminderLinks: Array<{ url: string; label: string }>; removedCount: number } {
  const decisionByUrl = new Map<string, LinkDecision>();
  for (const decision of input.linkDecisions) {
    decisionByUrl.set(decision.url.trim(), decision);
  }

  const reminderLinks: Array<{ url: string; label: string }> = [];
  const seenReminders = new Set<string>();
  let removedCount = 0;

  // Strip Markdown image syntax into a readable placeholder note so no external/unsafe image URL sneaks in
  let output = input.markdown.replace(/!\[([^\]]*)\]\(([^)\n]+)\)/g, (_full, alt: string) => {
    const cleanAlt = alt.trim();
    return cleanAlt ? `[Obrázek k doplnění v editoru: ${cleanAlt}]` : "[Obrázek k doplnění v editoru]";
  });

  // Process Markdown links [label](url)
  output = output.replace(/(?<!!)\[([^\]]+)\]\(([^)\n]+)\)/g, (full, label: string, rawTarget: string) => {
    const url = rawTarget.trim().split(/\s+/)[0] ?? "";
    const classification = classifyLinkUrl(url);
    const decision = decisionByUrl.get(url);
    const action: ImportLinkAction =
      !classification.safe || classification.kind === "BLOCKED_UNSAFE"
        ? "remove"
        : (decision?.action ?? classification.defaultAction);

    if (action === "remove" || !isSafeLinkUrl(url)) {
      removedCount += 1;
      return label;
    }

    if (action === "keep_with_reminder" && !seenReminders.has(url)) {
      seenReminders.add(url);
      reminderLinks.push({ url, label: label.trim() || url });
    }
    return `[${label}](${url})`;
  });

  // Process bare URLs & unsafe schemes outside markdown links
  const detected = extractAndClassifyLinks(output);
  for (const link of detected) {
    const decision = decisionByUrl.get(link.url);
    const action: ImportLinkAction =
      !link.safe || link.kind === "BLOCKED_UNSAFE"
        ? "remove"
        : (decision?.action ?? link.defaultAction);

    if (action === "remove" || !isSafeLinkUrl(link.url)) {
      // Remove bare occurrences not inside ](url)
      const barePattern = new RegExp(`(?<!\\]\\()${escapeRegExp(link.url)}`, "g");
      if (barePattern.test(output)) {
        output = output.replace(barePattern, "");
        removedCount += 1;
      }
      continue;
    }

    if (action === "keep_with_reminder" && !seenReminders.has(link.url)) {
      seenReminders.add(link.url);
      reminderLinks.push({ url: link.url, label: decision?.label || link.label || link.url });
    }

    // Wrap bare http(s):// or mailto: or /old/path URLs in markdown link syntax if not already inside ](...)
    const alreadyMarkdownPattern = new RegExp(`\\]\\(${escapeRegExp(link.url)}\\)`);
    if (!alreadyMarkdownPattern.test(output)) {
      const bareSafePattern = new RegExp(`(?<![(\\]\\w])${escapeRegExp(link.url)}`, "g");
      output = output.replace(bareSafePattern, `[${link.url}](${link.url})`);
    }
  }

  return {
    markdown: output.replace(/[ \t]+\n/g, "\n").trim(),
    reminderLinks,
    removedCount,
  };
}

export function buildImportBlockNoteBody(input: {
  markdown: string;
  linkDecisions: LinkDecision[];
}):
  | { ok: true; blocks: BlockNoteBlock[]; removedCount: number }
  | { ok: false; issue: "unsafe_url" | "invalid_color" | "invalid_block" } {
  const processed = applyLinkDecisionsToMarkdown({
    markdown: input.markdown,
    linkDecisions: input.linkDecisions,
  });

  const blocks = sanitizeImportedBlocks(markdownToBlockNote(processed.markdown));

  if (processed.reminderLinks.length > 0) {
    const inlineParts: BlockNoteInline[] = [
      {
        type: "text",
        text: "Připomenutí před publikací — zvažte ruční stažení těchto odkazovaných podkladů do sekce Dokumenty: ",
        styles: { bold: true },
      },
    ];
    processed.reminderLinks.forEach((link, index) => {
      if (index > 0) {
        inlineParts.push({ type: "text", text: ", ", styles: {} });
      }
      if (isSafeLinkUrl(link.url)) {
        inlineParts.push({
          type: "link",
          href: link.url,
          content: [{ type: "text", text: link.label || link.url, styles: {} }],
        });
      }
    });
    blocks.push({
      type: "callout",
      props: {
        variant: "warning",
        borderColor: "warning",
        textAlignment: "left",
      },
      content: inlineParts,
    });
  }

  const validation = validateBlockNoteContent(blocks);
  if (!validation.ok) {
    return { ok: false, issue: validation.issue };
  }
  return { ok: true, blocks, removedCount: processed.removedCount };
}
