"use client";

import {
  BlockNoteSchema,
  addDefaultPropsExternalHTML,
  createBlockSpec,
  createHeadingBlockSpec,
  createStyleSpec,
  defaultBlockSpecs,
  defaultProps,
  defaultStyleSpecs,
  parseDefaultProps,
} from "@blocknote/core";
import { createReactBlockSpec } from "@blocknote/react";
import { AlertTriangle, BellRing, ImageIcon, Info, Lightbulb, Trash2 } from "lucide-react";
import {
  CALLOUT_BORDER_COLORS,
  CALLOUT_BORDER_OPTIONS,
  CALLOUT_VARIANTS,
  CALLOUT_VARIANT_OPTIONS,
  IMAGE_ALIGNMENTS,
  IMAGE_ALIGNMENT_OPTIONS,
  IMAGE_SIZES,
  IMAGE_SIZE_OPTIONS,
  PARAGRAPH_INDENT_LEVELS,
  calloutVariantLabel,
  isCalloutBorderColor,
  isCalloutVariant,
  isImageAlignment,
  isImageSize,
  isParagraphIndentLevel,
  isProseBgColor,
  isProseTextColor,
  type CalloutVariant,
} from "@/lib/prose-tokens";
import { isSafeContentUrl } from "@/lib/safe-url";
import {
  DOCUMENT_LIST_DEFAULT_LIMIT,
  DOCUMENT_LIST_SORT_VALUES,
} from "@/lib/document-list-block";
import { DocumentListBlockEditor } from "@/features/editor/DocumentListBlockEditor";

function CalloutVariantIcon({ variant }: { variant: CalloutVariant }) {
  if (variant === "warning") {
    return <AlertTriangle className="size-4 shrink-0" aria-hidden />;
  }
  if (variant === "tip") {
    return <Lightbulb className="size-4 shrink-0" aria-hidden />;
  }
  if (variant === "important") {
    return <BellRing className="size-4 shrink-0" aria-hidden />;
  }
  return <Info className="size-4 shrink-0" aria-hidden />;
}

const createCalloutBlockSpec = createReactBlockSpec(
  {
    type: "callout",
    propSchema: {
      variant: {
        default: "info",
        values: CALLOUT_VARIANTS,
      },
      borderColor: {
        default: "default",
        values: CALLOUT_BORDER_COLORS,
      },
      textAlignment: {
        default: "left",
        values: ["left", "center", "right"] as const,
      },
    },
    content: "inline",
  },
  {
    render: (props) => {
      const variant = isCalloutVariant(props.block.props.variant) ? props.block.props.variant : "info";
      const borderColor = isCalloutBorderColor(props.block.props.borderColor)
        ? props.block.props.borderColor
        : "default";

      return (
        <aside
          className="intraweb-callout w-full"
          data-callout-variant={variant}
          data-callout-border={borderColor}
        >
          <div className="intraweb-callout-header flex flex-wrap items-center justify-between gap-2" contentEditable={false}>
            <span className="inline-flex items-center gap-1.5">
              <CalloutVariantIcon variant={variant} />
              <span>{calloutVariantLabel(variant)}</span>
            </span>
            {props.editor.isEditable ? (
              <div className="flex flex-wrap items-center gap-1.5 text-[length:12px] font-normal normal-case tracking-normal">
                <select
                  aria-label="Typ boxu"
                  className="h-6 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 text-[length:12px] text-[var(--text-primary)]"
                  value={variant}
                  onChange={(event) => {
                    const nextVariant = event.target.value;
                    if (isCalloutVariant(nextVariant)) {
                      props.editor.updateBlock(props.block, {
                        props: { variant: nextVariant },
                      });
                    }
                  }}
                >
                  {CALLOUT_VARIANT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Barva rámečku"
                  className="h-6 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 text-[length:12px] text-[var(--text-primary)]"
                  value={borderColor}
                  onChange={(event) => {
                    const nextBorder = event.target.value;
                    if (isCalloutBorderColor(nextBorder)) {
                      props.editor.updateBlock(props.block, {
                        props: { borderColor: nextBorder },
                      });
                    }
                  }}
                >
                  {CALLOUT_BORDER_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      Rámeček: {option.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
          <div className="intraweb-callout-body" ref={props.contentRef} />
        </aside>
      );
    },
  },
);

const createContentImageBlockSpec = createReactBlockSpec(
  {
    type: "image",
    propSchema: {
      url: { default: "" },
      caption: { default: "" },
      alt: { default: "" },
      alignment: {
        default: "center",
        values: IMAGE_ALIGNMENTS,
      },
      size: {
        default: "large",
        values: IMAGE_SIZES,
      },
    },
    content: "none",
  },
  {
    render: (props) => {
      const url = typeof props.block.props.url === "string" ? props.block.props.url : "";
      const caption = typeof props.block.props.caption === "string" ? props.block.props.caption : "";
      const alt = typeof props.block.props.alt === "string" ? props.block.props.alt : "";
      const alignment = isImageAlignment(props.block.props.alignment) ? props.block.props.alignment : "center";
      const size = isImageSize(props.block.props.size) ? props.block.props.size : "large";
      const validUrl = Boolean(url) && isSafeContentUrl(url);

      return (
        <div className="w-full" contentEditable={false}>
          <figure className="intraweb-figure" data-align={alignment} data-size={size}>
            {validUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={alt || caption || "Obrázek v obsahu"} />
              </>
            ) : (
              <div className="flex items-center justify-center gap-2 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface-muted)] px-4 py-8 text-[length:14px] text-[var(--text-muted)]">
                <ImageIcon className="size-4" aria-hidden />
                <span>Obrázek není nahraný. Použijte tlačítko Obrázek v horní liště.</span>
              </div>
            )}
            {caption ? <figcaption>{caption}</figcaption> : null}
          </figure>
          {props.editor.isEditable ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-2 text-[length:12px]">
              <label className="flex items-center gap-1 text-[var(--text-muted)]">
                <span>Zarovnání:</span>
                <select
                  aria-label="Zarovnání obrázku"
                  className="h-7 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 text-[length:12px] text-[var(--text-primary)]"
                  value={alignment}
                  onChange={(event) => {
                    const nextAlignment = event.target.value;
                    if (isImageAlignment(nextAlignment)) {
                      props.editor.updateBlock(props.block, {
                        props: {
                          alignment: nextAlignment,
                          ...(nextAlignment === "full" ? { size: "full" } : {}),
                        },
                      });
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
              <label className="flex items-center gap-1 text-[var(--text-muted)]">
                <span>Velikost:</span>
                <select
                  aria-label="Velikost obrázku"
                  className="h-7 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 text-[length:12px] text-[var(--text-primary)]"
                  value={size}
                  onChange={(event) => {
                    const nextSize = event.target.value;
                    if (isImageSize(nextSize)) {
                      props.editor.updateBlock(props.block, {
                        props: { size: nextSize },
                      });
                    }
                  }}
                >
                  {IMAGE_SIZE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <input
                type="text"
                aria-label="Alt text obrázku"
                placeholder="Alt text (přístupnost)"
                value={alt}
                onChange={(event) => {
                  props.editor.updateBlock(props.block, {
                    props: { alt: event.target.value },
                  });
                }}
                className="h-7 min-w-[140px] flex-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:12px] text-[var(--text-primary)]"
              />
              <input
                type="text"
                aria-label="Popisek obrázku"
                placeholder="Popisek pod obrázkem"
                value={caption}
                onChange={(event) => {
                  props.editor.updateBlock(props.block, {
                    props: { caption: event.target.value },
                  });
                }}
                className="h-7 min-w-[160px] flex-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:12px] text-[var(--text-primary)]"
              />
              <button
                type="button"
                aria-label="Odstranit obrázek"
                onClick={() => props.editor.removeBlocks([props.block])}
                className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:12px] text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
              >
                <Trash2 className="size-3.5" aria-hidden />
                <span>Smazat</span>
              </button>
            </div>
          ) : null}
        </div>
      );
    },
  },
);

const superscriptStyleSpec = createStyleSpec(
  {
    type: "superscript",
    propSchema: "boolean",
  },
  {
    render: () => {
      const dom = document.createElement("sup");
      return { dom, contentDOM: dom };
    },
    parse: (element) => (element.tagName === "SUP" ? true : undefined),
  },
);

const subscriptStyleSpec = createStyleSpec(
  {
    type: "subscript",
    propSchema: "boolean",
  },
  {
    render: () => {
      const dom = document.createElement("sub");
      return { dom, contentDOM: dom };
    },
    parse: (element) => (element.tagName === "SUB" ? true : undefined),
  },
);

const linkTargetStyleSpec = createStyleSpec(
  {
    type: "linkTarget",
    propSchema: "string",
  },
  {
    render: (value) => {
      const dom = document.createElement("span");
      dom.dataset.linkTarget = value;
      return { dom, contentDOM: dom };
    },
    parse: (element) => {
      const value = element.dataset.linkTarget;
      return value === "blank" || value === "same" ? value : undefined;
    },
  },
);

const brandTextColorStyleSpec = createStyleSpec(
  {
    type: "textColor",
    propSchema: "string",
  },
  {
    render: (value) => {
      const dom = document.createElement("span");
      if (isProseTextColor(value) && value !== "default") {
        dom.dataset.textColor = value;
      }
      return { dom, contentDOM: dom };
    },
    parse: (element) => {
      const raw =
        element.getAttribute("data-text-color") ??
        (element.getAttribute("data-style-type") === "textColor"
          ? element.getAttribute("data-value")
          : null);
      return raw && isProseTextColor(raw) && raw !== "default" ? raw : undefined;
    },
  },
);

const brandBgColorStyleSpec = createStyleSpec(
  {
    type: "backgroundColor",
    propSchema: "string",
  },
  {
    render: (value) => {
      const dom = document.createElement("span");
      if (isProseBgColor(value) && value !== "default") {
        dom.dataset.backgroundColor = value;
      }
      return { dom, contentDOM: dom };
    },
    parse: (element) => {
      const raw =
        element.getAttribute("data-background-color") ??
        (element.getAttribute("data-style-type") === "backgroundColor"
          ? element.getAttribute("data-value")
          : null);
      return raw && isProseBgColor(raw) && raw !== "default" ? raw : undefined;
    },
  },
);

const createIndentedParagraphBlockSpec = createBlockSpec(
  {
    type: "paragraph",
    propSchema: {
      ...defaultProps,
      indent: {
        default: 0,
        values: PARAGRAPH_INDENT_LEVELS,
      },
    },
    content: "inline",
  },
  {
    meta: { isolating: false },
    runsBefore: ["default", "heading"],
    parse: (element) => {
      if (element.tagName === "P" && element.textContent?.trim()) {
        const parsed = parseDefaultProps(element);
        const rawIndent = Number(element.getAttribute("data-indent") ?? "0");
        const indent = isParagraphIndentLevel(rawIndent) ? rawIndent : 0;
        return {
          textAlignment: parsed.textAlignment,
          textColor: parsed.textColor && isProseTextColor(parsed.textColor) ? parsed.textColor : "default",
          backgroundColor:
            parsed.backgroundColor && isProseBgColor(parsed.backgroundColor)
              ? parsed.backgroundColor
              : "default",
          indent,
        };
      }
      return undefined;
    },
    render: (block) => {
      const dom = document.createElement("p");
      if (block.props.indent > 0) {
        dom.dataset.indent = String(block.props.indent);
      }
      return { dom, contentDOM: dom };
    },
    toExternalHTML: (block) => {
      const dom = document.createElement("p");
      addDefaultPropsExternalHTML(block.props, dom);
      if (block.props.indent > 0) {
        dom.dataset.indent = String(block.props.indent);
      }
      return { dom, contentDOM: dom };
    },
  },
);

const createDocumentListBlockSpec = createReactBlockSpec(
  {
    type: "documentList",
    propSchema: {
      title: { default: "" },
      categoryId: { default: "" },
      tagSlug: { default: "" },
      tagGroupsJson: { default: "" },
      sortBy: {
        default: "title_asc",
        values: DOCUMENT_LIST_SORT_VALUES,
      },
      limit: { default: DOCUMENT_LIST_DEFAULT_LIMIT },
      showArchived: { default: false },
    },
    content: "none",
  },
  {
    render: (props) => (
      <DocumentListBlockEditor
        rawProps={props.block.props as Record<string, unknown>}
        editable={props.editor.isEditable}
        onChange={(nextProps) => {
          props.editor.updateBlock(props.block, {
            props: nextProps,
          });
        }}
        onRemove={() => props.editor.removeBlocks([props.block])}
      />
    ),
  },
);

export const intrawebEditorSchema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    paragraph: createIndentedParagraphBlockSpec(),
    heading: createHeadingBlockSpec({ levels: [1, 2, 3, 4] }),
    callout: createCalloutBlockSpec(),
    image: createContentImageBlockSpec(),
    documentList: createDocumentListBlockSpec(),
  },
  styleSpecs: {
    ...defaultStyleSpecs,
    textColor: brandTextColorStyleSpec,
    backgroundColor: brandBgColorStyleSpec,
    superscript: superscriptStyleSpec,
    subscript: subscriptStyleSpec,
    linkTarget: linkTargetStyleSpec,
  },
});

export type IntrawebEditor = typeof intrawebEditorSchema.BlockNoteEditor;
