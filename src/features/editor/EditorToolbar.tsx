"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Files,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  MessageSquareQuote,
  Minimize2,
  Minus,
  Palette,
  Quote,
  Strikethrough,
  Subscript,
  Superscript,
  Table2,
  Underline,
  Unlink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  CALLOUT_BORDER_OPTIONS,
  CALLOUT_VARIANT_OPTIONS,
  IMAGE_ALIGNMENT_OPTIONS,
  IMAGE_SIZE_OPTIONS,
  PROSE_BG_COLOR_OPTIONS,
  PROSE_TEXT_COLOR_OPTIONS,
  isParagraphIndentLevel,
  type CalloutBorderColor,
  type CalloutVariant,
  type ImageAlignment,
  type ImageSize,
  type ParagraphIndentLevel,
  type ProseBgColor,
  type ProseTextColor,
  type TextAlignment,
} from "@/lib/prose-tokens";
import { isSafeLinkUrl } from "@/lib/safe-url";
import { DEFAULT_DOCUMENT_LIST_PROPS } from "@/lib/document-list-block";
import type { MediaEntityType } from "@/features/media/media-service";
import type { IntrawebEditor } from "@/features/editor/editor-schema";

type ToolbarSnapshot = {
  blockType: string;
  headingLevel: number;
  textAlignment: string;
  indentLevel: ParagraphIndentLevel;
  canIndent: boolean;
  canOutdent: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  superscript: boolean;
  subscript: boolean;
  textColor: string;
  backgroundColor: string;
  hasLink: boolean;
};

const INITIAL_SNAPSHOT: ToolbarSnapshot = {
  blockType: "paragraph",
  headingLevel: 2,
  textAlignment: "left",
  indentLevel: 0,
  canIndent: true,
  canOutdent: false,
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  code: false,
  superscript: false,
  subscript: false,
  textColor: "default",
  backgroundColor: "default",
  hasLink: false,
};

function readToolbarSnapshot(editor: IntrawebEditor): ToolbarSnapshot {
  try {
    const position = editor.getTextCursorPosition();
    const block = position.block;
    const props = (block.props ?? {}) as Record<string, unknown>;
    const styles = editor.getActiveStyles() as Record<string, unknown>;
    const linkUrl = editor.getSelectedLinkUrl();
    const indentLevel: ParagraphIndentLevel =
      block.type === "paragraph" && isParagraphIndentLevel(props.indent) ? props.indent : 0;
    const canNest = editor.canNestBlock();
    const canUnnest = editor.canUnnestBlock();
    const canIndent = block.type === "paragraph" ? indentLevel < 4 : canNest;
    const canOutdent = block.type === "paragraph" ? indentLevel > 0 || canUnnest : canUnnest;
    return {
      blockType: block.type,
      headingLevel: typeof props.level === "number" ? props.level : 2,
      textAlignment: typeof props.textAlignment === "string" ? props.textAlignment : "left",
      indentLevel,
      canIndent,
      canOutdent,
      bold: styles.bold === true,
      italic: styles.italic === true,
      underline: styles.underline === true,
      strike: styles.strike === true,
      code: styles.code === true,
      superscript: styles.superscript === true,
      subscript: styles.subscript === true,
      textColor: typeof styles.textColor === "string" ? styles.textColor : "default",
      backgroundColor: typeof styles.backgroundColor === "string" ? styles.backgroundColor : "default",
      hasLink: Boolean(linkUrl),
    };
  } catch {
    return INITIAL_SNAPSHOT;
  }
}

function activeBtnClass(active: boolean): string {
  return active
    ? "bg-[var(--prose-highlight-primary)] text-[var(--brand-primary)] border-[var(--brand-primary)]"
    : "text-[var(--text-primary)]";
}

export function EditorToolbar({
  editor,
  entityType,
  entityId,
  expanded = false,
  onToggleExpanded,
}: {
  editor: IntrawebEditor;
  entityType?: MediaEntityType;
  entityId?: string;
  expanded?: boolean;
  onToggleExpanded?: () => void;
}) {
  const [snap, setSnap] = useState<ToolbarSnapshot>(INITIAL_SNAPSHOT);
  const [textColorOpen, setTextColorOpen] = useState(false);
  const [bgColorOpen, setBgColorOpen] = useState(false);
  const [calloutOpen, setCalloutOpen] = useState(false);
  const [calloutVariant, setCalloutVariant] = useState<CalloutVariant>("info");
  const [calloutBorder, setCalloutBorder] = useState<CalloutBorderColor>("default");

  const [linkOpen, setLinkOpen] = useState(false);
  const [linkText, setLinkText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkNewTab, setLinkNewTab] = useState(true);
  const [linkError, setLinkError] = useState<string | null>(null);

  const [imageOpen, setImageOpen] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [imageUrl, setImageUrl] = useState("");
  const [imageAlt, setImageAlt] = useState("");
  const [imageCaption, setImageCaption] = useState("");
  const [imageAlignment, setImageAlignment] = useState<ImageAlignment>("center");
  const [imageSize, setImageSize] = useState<ImageSize>("large");
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const savedColorRangeRef = useRef<{ from: number; to: number } | null>(null);

  function captureColorSelection() {
    try {
      const range = editor.transact((tr) => ({
        from: tr.selection.from,
        to: tr.selection.to,
      }));
      savedColorRangeRef.current = range;
    } catch {
      savedColorRangeRef.current = null;
    }
  }

  useEffect(() => {
    const sync = () => setSnap(readToolbarSnapshot(editor));
    sync();
    const offSelection = editor.onSelectionChange(sync);
    const offChange = editor.onChange(sync);
    return () => {
      offSelection();
      offChange();
    };
  }, [editor]);

  const blockSelectValue =
    snap.blockType === "heading" && snap.headingLevel >= 1 && snap.headingLevel <= 4
      ? `h${snap.headingLevel}`
      : "paragraph";

  function applyBlockHeading(value: string) {
    const { block } = editor.getTextCursorPosition();
    if (value === "paragraph") {
      editor.updateBlock(block, { type: "paragraph" });
    } else if (value === "h1" || value === "h2" || value === "h3" || value === "h4") {
      const level = Number(value.slice(1)) as 1 | 2 | 3 | 4;
      editor.updateBlock(block, { type: "heading", props: { level } });
    }
    editor.focus();
  }

  function toggleInlineStyle(style: "bold" | "italic" | "underline" | "strike" | "code" | "superscript" | "subscript") {
    if (style === "superscript" && snap.subscript) {
      editor.removeStyles({ subscript: true });
    }
    if (style === "subscript" && snap.superscript) {
      editor.removeStyles({ superscript: true });
    }
    editor.toggleStyles({ [style]: true } as never);
    editor.focus();
  }

  function applyColorMark(kind: "textColor" | "backgroundColor", color: string) {
    editor.transact((tr) => {
      const docSize = tr.doc.content.size;
      const saved = savedColorRangeRef.current;
      const hasCurrentSelection = tr.selection.from !== tr.selection.to;
      const from = hasCurrentSelection
        ? tr.selection.from
        : saved
          ? Math.max(0, Math.min(saved.from, docSize))
          : tr.selection.from;
      const to = hasCurrentSelection
        ? tr.selection.to
        : saved
          ? Math.max(from, Math.min(saved.to, docSize))
          : tr.selection.to;

      // Vyčisti blokovou barvu (např. ze starého/vloženého HTML), aby nebránila přebarvení
      tr.doc.nodesBetween(from, to, (node, pos) => {
        const attrs = node.attrs as Record<string, unknown> | undefined;
        if (attrs && kind in attrs && attrs[kind] !== "default") {
          tr.setNodeAttribute(pos, kind, "default");
        }
        return true;
      });
      const resolved = tr.doc.resolve(from);
      for (let depth = resolved.depth; depth >= 1; depth -= 1) {
        const ancestor = resolved.node(depth);
        const attrs = ancestor.attrs as Record<string, unknown> | undefined;
        if (attrs && kind in attrs && attrs[kind] !== "default") {
          tr.setNodeAttribute(resolved.before(depth), kind, "default");
        }
      }

      const markType = editor.pmSchema.marks[kind];
      if (!markType) {
        return;
      }

      if (from < to) {
        tr.removeMark(from, to, markType);
        if (color !== "default") {
          tr.addMark(from, to, markType.create({ stringValue: color }));
        }
      } else {
        tr.removeStoredMark(markType);
        if (color !== "default") {
          tr.addStoredMark(markType.create({ stringValue: color }));
        }
      }
    });
    savedColorRangeRef.current = null;
  }

  function applyTextColor(color: ProseTextColor) {
    applyColorMark("textColor", color);
    setTextColorOpen(false);
    editor.focus();
  }

  function applyBgColor(color: ProseBgColor) {
    applyColorMark("backgroundColor", color);
    setBgColorOpen(false);
    editor.focus();
  }

  function applyAlignment(alignment: TextAlignment) {
    const { block } = editor.getTextCursorPosition();
    if (
      block.type === "paragraph" ||
      block.type === "heading" ||
      block.type === "bulletListItem" ||
      block.type === "numberedListItem" ||
      block.type === "callout"
    ) {
      editor.updateBlock(block, { props: { textAlignment: alignment } as never });
    }
    editor.focus();
  }

  function adjustIndent(delta: 1 | -1) {
    const selectionBlocks = editor.getSelection()?.blocks;
    const blocks =
      selectionBlocks && selectionBlocks.length > 0
        ? selectionBlocks
        : [editor.getTextCursorPosition().block];

    const allParagraphs = blocks.every((entry) => entry.type === "paragraph");
    if (allParagraphs) {
      for (const entry of blocks) {
        const currentProps = (entry.props ?? {}) as Record<string, unknown>;
        const currentIndent = isParagraphIndentLevel(currentProps.indent) ? currentProps.indent : 0;
        if (delta === -1 && currentIndent === 0 && editor.canUnnestBlock()) {
          editor.unnestBlock();
          continue;
        }
        const nextIndent = Math.max(0, Math.min(4, currentIndent + delta)) as ParagraphIndentLevel;
        if (nextIndent !== currentIndent) {
          editor.updateBlock(entry, { props: { indent: nextIndent } as never });
        }
      }
      editor.focus();
      return;
    }

    if (delta === 1 && editor.canNestBlock()) {
      editor.nestBlock();
    } else if (delta === -1 && editor.canUnnestBlock()) {
      editor.unnestBlock();
    }
    editor.focus();
  }

  function toggleBlockType(type: "bulletListItem" | "numberedListItem" | "quote") {
    const { block } = editor.getTextCursorPosition();
    if (block.type === type) {
      editor.updateBlock(block, { type: "paragraph" });
    } else {
      editor.updateBlock(block, { type } as never);
    }
    editor.focus();
  }

  function insertCallout() {
    const { block } = editor.getTextCursorPosition();
    if (block.type === "callout") {
      editor.updateBlock(block, {
        props: { variant: calloutVariant, borderColor: calloutBorder },
      });
    } else {
      const inserted = editor.insertBlocks(
        [
          {
            type: "callout",
            props: { variant: calloutVariant, borderColor: calloutBorder, textAlignment: "left" },
            content: [{ type: "text", text: "Text zvýrazněného boxu…", styles: {} }],
          },
        ],
        block,
        "after",
      );
      const target = inserted[0];
      if (target) {
        editor.setTextCursorPosition(target, "end");
      }
    }
    setCalloutOpen(false);
    editor.focus();
  }

  function insertDivider() {
    const { block } = editor.getTextCursorPosition();
    editor.insertBlocks([{ type: "divider" }, { type: "paragraph", content: [] }], block, "after");
    editor.focus();
  }

  function insertTable() {
    const { block } = editor.getTextCursorPosition();
    editor.insertBlocks(
      [
        {
          type: "table",
          content: {
            type: "tableContent",
            headerRows: 1,
            rows: [
              { cells: ["Sloupec 1", "Sloupec 2", "Sloupec 3"] },
              { cells: ["Hodnota 1", "Hodnota 2", "Hodnota 3"] },
            ],
          },
        },
        { type: "paragraph", content: [] },
      ] as never,
      block,
      "after",
    );
    editor.focus();
  }

  function openLinkDialog() {
    const currentUrl = editor.getSelectedLinkUrl() ?? "";
    const selectedText = editor.getSelectedText() ?? "";
    const styles = editor.getActiveStyles() as Record<string, unknown>;
    setLinkUrl(currentUrl);
    setLinkText(selectedText);
    setLinkNewTab(
      styles.linkTarget === "same"
        ? false
        : styles.linkTarget === "blank"
          ? true
          : !currentUrl || currentUrl.startsWith("https://") || currentUrl.startsWith("http://"),
    );
    setLinkError(null);
    setLinkOpen(true);
  }

  function saveLink() {
    const trimmedUrl = linkUrl.trim();
    if (!isSafeLinkUrl(trimmedUrl)) {
      setLinkError("Povolené jsou pouze odkazy začínající https://, http://, mailto: nebo relativní cestou /.");
      return;
    }
    const label = linkText.trim() || trimmedUrl;
    const targetValue = linkNewTab ? "blank" : "same";
    editor.transact((tr) => {
      const { from, to } = tr.selection;
      const linkMark = editor.pmSchema.mark("link", { href: trimmedUrl });
      const targetMark = editor.pmSchema.mark("linkTarget", { stringValue: targetValue });
      const nextTo = from + label.length;
      tr.insertText(label, from, to);
      tr.addMark(from, nextTo, linkMark);
      tr.addMark(from, nextTo, targetMark);
    });
    setLinkOpen(false);
    setLinkError(null);
    editor.focus();
  }

  function removeCurrentLink() {
    editor.deleteLink();
    editor.removeStyles({ linkTarget: "blank" } as never);
    editor.removeStyles({ linkTarget: "same" } as never);
    setLinkOpen(false);
    editor.focus();
  }

  function openImageDialog() {
    setImageUrl("");
    setImageAlt("");
    setImageCaption("");
    setImageAlignment("center");
    setImageSize("large");
    setImageError(null);
    setImageOpen(true);
  }

  async function handleImageFileSelected(file: File) {
    setImageUploading(true);
    setImageError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (entityType) {
        formData.append("entityType", entityType);
      }
      if (entityId) {
        formData.append("entityId", entityId);
      }
      const response = await fetch("/api/v1/media", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json()) as {
        data?: { url: string; fileName: string };
        error?: { message: string };
      };
      if (!response.ok || !payload.data?.url) {
        setImageError(payload.error?.message ?? "Obrázek se nepodařilo nahrát.");
        return;
      }
      setImageUrl(payload.data.url);
      if (!imageAlt.trim()) {
        setImageAlt(payload.data.fileName.replace(/\.[^.]+$/, ""));
      }
    } catch {
      setImageError("Obrázek se nepodařilo nahrát.");
    } finally {
      setImageUploading(false);
    }
  }

  function insertImageBlock() {
    if (!imageUrl) {
      setImageError("Nejprve nahrajte obrázek ve formátu JPEG, PNG nebo WebP.");
      return;
    }
    let anchorBlock = editor.document[editor.document.length - 1];
    try {
      anchorBlock = editor.getTextCursorPosition().block;
    } catch {
      // Editor nebyl fokusovaný — vložíme obrázek na konec dokumentu.
    }
    if (!anchorBlock) {
      setImageError("Obrázek se nepodařilo vložit do obsahu.");
      return;
    }
    editor.insertBlocks(
      [
        {
          type: "image",
          props: {
            url: imageUrl,
            alt: imageAlt.trim(),
            caption: imageCaption.trim(),
            alignment: imageAlignment,
            size: imageAlignment === "full" ? "full" : imageSize,
          },
        },
        { type: "paragraph", content: [] },
      ] as never,
      anchorBlock,
      "after",
    );
    setImageOpen(false);
    editor.focus();
  }

  function insertDocumentListBlock() {
    let anchorBlock = editor.document[editor.document.length - 1];
    try {
      anchorBlock = editor.getTextCursorPosition().block;
    } catch {
      // Editor nebyl fokusovaný — vložíme blok na konec dokumentu.
    }
    if (!anchorBlock) {
      return;
    }
    editor.insertBlocks(
      [
        {
          type: "documentList",
          props: { ...DEFAULT_DOCUMENT_LIST_PROPS },
        },
        { type: "paragraph", content: [] },
      ] as never,
      anchorBlock,
      "after",
    );
  }

  return (
    <>
      <div
        role="toolbar"
        aria-label="Formátovací lišta editoru"
        className="shrink-0 flex flex-wrap items-center gap-1 border-b border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2"
      >
        <select
          aria-label="Styl nadpisu nebo odstavce"
          className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:13px] font-medium text-[var(--text-primary)]"
          value={blockSelectValue}
          onChange={(event) => applyBlockHeading(event.target.value)}
        >
          <option value="paragraph">Odstavec</option>
          <option value="h1">Nadpis H1</option>
          <option value="h2">Nadpis H2</option>
          <option value="h3">Nadpis H3</option>
          <option value="h4">Nadpis H4</option>
        </select>

        <span className="mx-1 h-5 w-px bg-[var(--border)]" aria-hidden />

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Tučné"
          title="Tučné"
          aria-pressed={snap.bold}
          className={activeBtnClass(snap.bold)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => toggleInlineStyle("bold")}
        >
          <Bold className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Kurzíva"
          title="Kurzíva"
          aria-pressed={snap.italic}
          className={activeBtnClass(snap.italic)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => toggleInlineStyle("italic")}
        >
          <Italic className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Podtržení"
          title="Podtržení"
          aria-pressed={snap.underline}
          className={activeBtnClass(snap.underline)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => toggleInlineStyle("underline")}
        >
          <Underline className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Přeškrtnutí"
          title="Přeškrtnutí"
          aria-pressed={snap.strike}
          className={activeBtnClass(snap.strike)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => toggleInlineStyle("strike")}
        >
          <Strikethrough className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Horní index"
          title="Horní index (x²)"
          aria-pressed={snap.superscript}
          className={activeBtnClass(snap.superscript)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => toggleInlineStyle("superscript")}
        >
          <Superscript className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Dolní index"
          title="Dolní index (H₂O)"
          aria-pressed={snap.subscript}
          className={activeBtnClass(snap.subscript)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => toggleInlineStyle("subscript")}
        >
          <Subscript className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Inline kód"
          title="Inline kód"
          aria-pressed={snap.code}
          className={activeBtnClass(snap.code)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => toggleInlineStyle("code")}
        >
          <Code className="size-4" aria-hidden />
        </Button>

        <span className="mx-1 h-5 w-px bg-[var(--border)]" aria-hidden />

        <Popover
          open={textColorOpen}
          onOpenChange={(open) => {
            if (open) {
              captureColorSelection();
            }
            setTextColorOpen(open);
          }}
        >
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Barva textu"
                title="Barva textu (brand paleta)"
                className={activeBtnClass(snap.textColor !== "default")}
                onMouseDown={(event) => {
                  event.preventDefault();
                  captureColorSelection();
                }}
              />
            }
          >
            <Palette className="size-4" aria-hidden />
          </PopoverTrigger>
          <PopoverContent align="start" className="w-60">
            <p className="text-[length:12px] font-semibold text-[var(--text-muted)]">Barva textu</p>
            <div className="grid grid-cols-1 gap-1">
              {PROSE_TEXT_COLOR_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => applyTextColor(option.value)}
                  className={`flex items-center gap-2 rounded px-2 py-1 text-left text-[length:13px] hover:bg-[var(--surface-muted)] ${
                    snap.textColor === option.value ? "bg-[var(--prose-highlight-primary)] font-semibold" : ""
                  }`}
                >
                  <span
                    className="size-3.5 shrink-0 rounded-full border border-[var(--border)]"
                    style={{ backgroundColor: option.token }}
                    aria-hidden
                  />
                  <span>{option.label}</span>
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>

        <Popover
          open={bgColorOpen}
          onOpenChange={(open) => {
            if (open) {
              captureColorSelection();
            }
            setBgColorOpen(open);
          }}
        >
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Podbarvení textu"
                title="Zvýraznění / podbarvení textu"
                className={activeBtnClass(snap.backgroundColor !== "default")}
                onMouseDown={(event) => {
                  event.preventDefault();
                  captureColorSelection();
                }}
              />
            }
          >
            <Highlighter className="size-4" aria-hidden />
          </PopoverTrigger>
          <PopoverContent align="start" className="w-60">
            <p className="text-[length:12px] font-semibold text-[var(--text-muted)]">Podbarvení textu</p>
            <div className="grid grid-cols-1 gap-1">
              {PROSE_BG_COLOR_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => applyBgColor(option.value)}
                  className={`flex items-center gap-2 rounded px-2 py-1 text-left text-[length:13px] hover:bg-[var(--surface-muted)] ${
                    snap.backgroundColor === option.value ? "bg-[var(--prose-highlight-primary)] font-semibold" : ""
                  }`}
                >
                  <span
                    className="size-3.5 shrink-0 rounded border border-[var(--border)]"
                    style={{ backgroundColor: option.token }}
                    aria-hidden
                  />
                  <span>{option.label}</span>
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>

        <span className="mx-1 h-5 w-px bg-[var(--border)]" aria-hidden />

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Zarovnat vlevo"
          title="Zarovnat vlevo"
          aria-pressed={snap.textAlignment === "left"}
          className={activeBtnClass(snap.textAlignment === "left")}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyAlignment("left")}
        >
          <AlignLeft className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Zarovnat na střed"
          title="Zarovnat na střed"
          aria-pressed={snap.textAlignment === "center"}
          className={activeBtnClass(snap.textAlignment === "center")}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyAlignment("center")}
        >
          <AlignCenter className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Zarovnat vpravo"
          title="Zarovnat vpravo"
          aria-pressed={snap.textAlignment === "right"}
          className={activeBtnClass(snap.textAlignment === "right")}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyAlignment("right")}
        >
          <AlignRight className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Zmenšit odsazení zleva"
          title="Zmenšit odsazení zleva"
          disabled={!snap.canOutdent}
          className={activeBtnClass(false)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => adjustIndent(-1)}
        >
          <IndentDecrease className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Zvětšit odsazení zleva"
          title="Zvětšit odsazení zleva"
          disabled={!snap.canIndent}
          aria-pressed={snap.indentLevel > 0}
          className={activeBtnClass(snap.indentLevel > 0)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => adjustIndent(1)}
        >
          <IndentIncrease className="size-4" aria-hidden />
        </Button>

        <span className="mx-1 h-5 w-px bg-[var(--border)]" aria-hidden />

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Odrážkový seznam"
          title="Odrážkový seznam"
          aria-pressed={snap.blockType === "bulletListItem"}
          className={activeBtnClass(snap.blockType === "bulletListItem")}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => toggleBlockType("bulletListItem")}
        >
          <List className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Číslovaný seznam"
          title="Číslovaný seznam"
          aria-pressed={snap.blockType === "numberedListItem"}
          className={activeBtnClass(snap.blockType === "numberedListItem")}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => toggleBlockType("numberedListItem")}
        >
          <ListOrdered className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Citace"
          title="Citace (blockquote)"
          aria-pressed={snap.blockType === "quote"}
          className={activeBtnClass(snap.blockType === "quote")}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => toggleBlockType("quote")}
        >
          <Quote className="size-4" aria-hidden />
        </Button>

        <Popover open={calloutOpen} onOpenChange={setCalloutOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Vložit zvýrazněný box"
                title="Orámovaný box / callout"
                className={activeBtnClass(snap.blockType === "callout")}
              />
            }
          >
            <MessageSquareQuote className="size-4" aria-hidden />
            <span className="hidden sm:inline">Box</span>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72">
            <p className="text-[length:13px] font-semibold text-[var(--text-primary)]">Orámovaný box (Callout)</p>
            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-1 text-[length:12px] text-[var(--text-muted)]">
                Varianta
                <select
                  className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:13px] text-[var(--text-primary)]"
                  value={calloutVariant}
                  onChange={(event) => setCalloutVariant(event.target.value as CalloutVariant)}
                >
                  {CALLOUT_VARIANT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[length:12px] text-[var(--text-muted)]">
                Barva rámečku (brand tokeny)
                <select
                  className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:13px] text-[var(--text-primary)]"
                  value={calloutBorder}
                  onChange={(event) => setCalloutBorder(event.target.value as CalloutBorderColor)}
                >
                  {CALLOUT_BORDER_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="button" size="sm" onClick={insertCallout}>
                {snap.blockType === "callout" ? "Upravit box" : "Vložit box"}
              </Button>
            </div>
          </PopoverContent>
        </Popover>

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Oddělovač"
          title="Vodorovný oddělovač"
          onMouseDown={(event) => event.preventDefault()}
          onClick={insertDivider}
        >
          <Minus className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Vložit tabulku"
          title="Vložit tabulku"
          onMouseDown={(event) => event.preventDefault()}
          onClick={insertTable}
        >
          <Table2 className="size-4" aria-hidden />
        </Button>

        <span className="mx-1 h-5 w-px bg-[var(--border)]" aria-hidden />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Vložit odkaz"
          title="Vložit nebo upravit odkaz"
          className={activeBtnClass(snap.hasLink)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={openLinkDialog}
        >
          <Link2 className="size-4" aria-hidden />
          <span className="hidden sm:inline">Odkaz</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Vložit obrázek"
          title="Nahrát a vložit obrázek"
          onMouseDown={(event) => event.preventDefault()}
          onClick={openImageDialog}
        >
          <ImagePlus className="size-4" aria-hidden />
          <span className="hidden sm:inline">Obrázek</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Vložit seznam dokumentů"
          title="Vložit dynamický seznam dokumentů"
          onMouseDown={(event) => event.preventDefault()}
          onClick={insertDocumentListBlock}
        >
          <Files className="size-4" aria-hidden />
          <span>+ Seznam dokumentů</span>
        </Button>

        {onToggleExpanded ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={expanded ? "Zmenšit okno editoru" : "Zvětšit okno editoru"}
            title={expanded ? "Zmenšit okno editoru" : "Zvětšit okno editoru"}
            aria-pressed={expanded}
            className={`ml-auto ${activeBtnClass(expanded)}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={onToggleExpanded}
          >
            {expanded ? (
              <Minimize2 className="size-4" aria-hidden />
            ) : (
              <Maximize2 className="size-4" aria-hidden />
            )}
            <span className="hidden sm:inline">{expanded ? "Zmenšit" : "Zvětšit"}</span>
          </Button>
        ) : null}
      </div>

      {/* Dialog pro vložení / úpravu odkazu */}
      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Vložit nebo upravit odkaz</DialogTitle>
            <DialogDescription>
              Povolené jsou pouze bezpečné adresy: https://, http://, mailto: nebo relativní cesta /.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editor-link-text">Text odkazu</Label>
              <Input
                id="editor-link-text"
                value={linkText}
                placeholder="Např. Interní směrnice"
                onChange={(event) => setLinkText(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editor-link-url">URL odkazu *</Label>
              <Input
                id="editor-link-url"
                value={linkUrl}
                placeholder="https://monetplus.cz nebo /dokumenty"
                onChange={(event) => {
                  setLinkUrl(event.target.value);
                  setLinkError(null);
                }}
              />
            </div>
            <label className="flex items-center gap-2 text-[length:14px]">
              <Checkbox checked={linkNewTab} onChange={(event) => setLinkNewTab(event.target.checked)} />
              Otevřít v novém okně
            </label>
            {linkError ? <p className="text-[length:13px] text-[var(--status-danger)]">{linkError}</p> : null}
          </div>
          <DialogFooter>
            {snap.hasLink ? (
              <Button type="button" variant="outline" onClick={removeCurrentLink}>
                <Unlink className="size-4" aria-hidden />
                Odebrat odkaz
              </Button>
            ) : null}
            <Button type="button" variant="outline" onClick={() => setLinkOpen(false)}>
              Zrušit
            </Button>
            <Button type="button" onClick={saveLink}>
              Uložit odkaz
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog pro bezpečné nahrání a vložení obrázku */}
      <Dialog open={imageOpen} onOpenChange={setImageOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Vložit obrázek</DialogTitle>
            <DialogDescription>
              Nahrajte obrázek JPEG, PNG nebo WebP. Soubor se uloží bezpečně mimo public/ a zobrazí se jen oprávněným čtenářům.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editor-image-file">Soubor obrázku (JPEG, PNG, WebP) *</Label>
              <input
                ref={fileInputRef}
                id="editor-image-file"
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                disabled={imageUploading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void handleImageFileSelected(file);
                  }
                }}
                className="block w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[length:13px] text-[var(--text-primary)]"
              />
              {imageUploading ? (
                <p className="text-[length:12px] text-[var(--text-muted)]">Nahrávám a ověřuji obrázek…</p>
              ) : null}
            </div>

            {imageUrl ? (
              <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt={imageAlt || "Náhled nahraného obrázku"}
                  className="max-h-44 w-auto rounded-[var(--radius)] object-contain"
                />
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[length:13px] font-medium">
                Zarovnání
                <select
                  className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:13px]"
                  value={imageAlignment}
                  onChange={(event) => {
                    const next = event.target.value as ImageAlignment;
                    setImageAlignment(next);
                    if (next === "full") {
                      setImageSize("full");
                    }
                  }}
                >
                  {IMAGE_ALIGNMENT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[length:13px] font-medium">
                Velikost
                <select
                  className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:13px]"
                  value={imageSize}
                  onChange={(event) => setImageSize(event.target.value as ImageSize)}
                >
                  {IMAGE_SIZE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editor-image-alt">Alternativní text (alt)</Label>
              <Input
                id="editor-image-alt"
                value={imageAlt}
                placeholder="Stručný popis obrázku pro čtečky obrazovky"
                onChange={(event) => setImageAlt(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editor-image-caption">Popisek pod obrázkem (volitelný)</Label>
              <Input
                id="editor-image-caption"
                value={imageCaption}
                placeholder="Např. Obr. 1 — Nové pracoviště ve Zlíně"
                onChange={(event) => setImageCaption(event.target.value)}
              />
            </div>

            {imageError ? <p className="text-[length:13px] text-[var(--status-danger)]">{imageError}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setImageOpen(false)}>
              Zrušit
            </Button>
            <Button type="button" disabled={imageUploading || !imageUrl} onClick={insertImageBlock}>
              Vložit do obsahu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
