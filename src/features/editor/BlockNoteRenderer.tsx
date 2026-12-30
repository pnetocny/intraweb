"use client";

import { Fragment, type ReactNode } from "react";
import { AlertTriangle, BellRing, Info, Lightbulb } from "lucide-react";
import { isSafeContentUrl, isSafeLinkUrl } from "@/lib/safe-url";
import {
  calloutVariantLabel,
  isCalloutBorderColor,
  isCalloutVariant,
  isImageAlignment,
  isImageSize,
  proseAlignClass,
  proseBgColorClass,
  proseIndentClass,
  proseTextColorClass,
  type CalloutVariant,
} from "@/lib/prose-tokens";
import {
  extractTableCellInline,
  isTableContent,
  inlinePlainText,
  parseBlockNoteBody,
  type BlockNoteBlock,
  type BlockNoteInline,
} from "@/lib/blocknote-content";
import { nextHeadingAnchorId } from "@/features/pages/page-outline";

type HeadingAnchorState = {
  used: Map<string, number>;
};

function joinClasses(...classes: Array<string | false | null | undefined>): string | undefined {
  const joined = classes.filter(Boolean).join(" ").trim();
  return joined || undefined;
}

function resolveLinkOpenInNewTab(inline: { href: string; openInNewTab?: unknown; content?: unknown }): boolean {
  if (typeof inline.openInNewTab === "boolean") {
    return inline.openInNewTab;
  }
  if (Array.isArray(inline.content)) {
    for (const child of inline.content) {
      if (child && typeof child === "object" && "styles" in child) {
        const styles = (child as { styles?: Record<string, unknown> }).styles;
        if (styles?.linkTarget === "blank") {
          return true;
        }
        if (styles?.linkTarget === "same") {
          return false;
        }
      }
    }
  }
  return inline.href.startsWith("https://") || inline.href.startsWith("http://");
}

function renderInline(content: unknown, keyPrefix: string): ReactNode {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return null;
  }
  return content.map((item, index) => {
    const key = `${keyPrefix}-${index}`;
    if (!item || typeof item !== "object") {
      return null;
    }
    const inline = item as BlockNoteInline;
    if (inline.type === "text" && typeof inline.text === "string") {
      const styles = (inline.styles ?? {}) as Record<string, unknown>;
      let node: ReactNode = inline.text;
      if (styles.code) {
        node = <code>{node}</code>;
      }
      if (styles.bold) {
        node = <strong>{node}</strong>;
      }
      if (styles.italic) {
        node = <em>{node}</em>;
      }
      if (styles.underline) {
        node = <u>{node}</u>;
      }
      if (styles.strike) {
        node = <s>{node}</s>;
      }
      if (styles.superscript) {
        node = <sup>{node}</sup>;
      }
      if (styles.subscript) {
        node = <sub>{node}</sub>;
      }
      const colorClass = joinClasses(
        proseTextColorClass(styles.textColor),
        proseBgColorClass(styles.backgroundColor),
      );
      return (
        <span key={key} className={colorClass}>
          {node}
        </span>
      );
    }
    if (inline.type === "link" && typeof inline.href === "string") {
      const children = renderInline(inline.content, `${key}-c`);
      if (!isSafeLinkUrl(inline.href)) {
        return <span key={key}>{children}</span>;
      }
      const openInNewTab = resolveLinkOpenInNewTab({
        href: inline.href,
        openInNewTab: "openInNewTab" in inline ? inline.openInNewTab : undefined,
        content: inline.content,
      });
      return (
        <a
          key={key}
          href={inline.href}
          {...(openInNewTab ? { rel: "noreferrer noopener", target: "_blank" } : {})}
        >
          {children}
        </a>
      );
    }
    return null;
  });
}

function CalloutIcon({ variant }: { variant: CalloutVariant }) {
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

function renderBlockList(blocks: BlockNoteBlock[], keyPrefix: string, headingState: HeadingAnchorState): ReactNode[] {
  const output: ReactNode[] = [];
  let index = 0;

  while (index < blocks.length) {
    const block = blocks[index];
    if (!block) {
      index += 1;
      continue;
    }

    if (block.type === "bulletListItem" || block.type === "numberedListItem") {
      const listType = block.type;
      const group: BlockNoteBlock[] = [];
      while (index < blocks.length && blocks[index]?.type === listType) {
        const current = blocks[index];
        if (current) {
          group.push(current);
        }
        index += 1;
      }
      const listKey = `${keyPrefix}-list-${group[0]?.id ?? index}`;
      const items = group.map((item, itemIndex) => {
        const itemKey = item.id ?? `${listKey}-item-${itemIndex}`;
        const itemClass = joinClasses(
          proseAlignClass(item.props?.textAlignment),
          proseTextColorClass(item.props?.textColor),
          proseBgColorClass(item.props?.backgroundColor),
        );
        return (
          <li key={itemKey} className={itemClass}>
            {renderInline(item.content, itemKey)}
            {item.children && item.children.length > 0 ? renderBlockList(item.children, `${itemKey}-ch`, headingState) : null}
          </li>
        );
      });
      output.push(listType === "bulletListItem" ? <ul key={listKey}>{items}</ul> : <ol key={listKey}>{items}</ol>);
      continue;
    }

    output.push(renderSingleBlock(block, `${keyPrefix}-${index}`, headingState));
    index += 1;
  }

  return output;
}

function renderSingleBlock(block: BlockNoteBlock, fallbackKey: string, headingState: HeadingAnchorState): ReactNode {
  const key = block.id ?? fallbackKey;
  const children =
    block.children && block.children.length > 0 ? renderBlockList(block.children, `${key}-ch`, headingState) : null;
  const props = block.props ?? {};
  const blockClasses = joinClasses(
    proseAlignClass(props.textAlignment),
    proseTextColorClass(props.textColor),
    proseBgColorClass(props.backgroundColor),
    proseIndentClass(props.indent),
  );
  const nestedChildren = children ? <div className="intraweb-nested">{children}</div> : null;

  if (block.type === "heading") {
    const levelRaw = typeof props.level === "number" ? props.level : 2;
    const inline = renderInline(block.content, key);
    const headingText = inlinePlainText(block.content).trim();
    const headingId =
      (levelRaw === 2 || levelRaw === 3 || levelRaw === 4) && headingText
        ? nextHeadingAnchorId(headingText, headingState.used)
        : undefined;
    const headingClass = joinClasses(blockClasses, headingId ? "scroll-mt-[calc(var(--topbar-height)+1rem)]" : null);
    const headingEl =
      levelRaw === 1 ? (
        <h1 className={blockClasses}>{inline}</h1>
      ) : levelRaw === 2 ? (
        <h2 id={headingId} className={headingClass}>
          {inline}
        </h2>
      ) : levelRaw === 3 ? (
        <h3 id={headingId} className={headingClass}>
          {inline}
        </h3>
      ) : (
        <h4 id={headingId} className={headingClass}>
          {inline}
        </h4>
      );
    return (
      <Fragment key={key}>
        {headingEl}
        {nestedChildren}
      </Fragment>
    );
  }

  if (block.type === "quote") {
    return (
      <blockquote key={key} className={blockClasses}>
        {renderInline(block.content, key)}
        {children}
      </blockquote>
    );
  }

  if (block.type === "callout") {
    const variant: CalloutVariant = isCalloutVariant(props.variant) ? props.variant : "info";
    const borderColor = isCalloutBorderColor(props.borderColor) ? props.borderColor : "default";
    return (
      <aside
        key={key}
        className="intraweb-callout"
        data-callout-variant={variant}
        data-callout-border={borderColor}
        role="note"
      >
        <div className="intraweb-callout-header">
          <CalloutIcon variant={variant} />
          <span>{calloutVariantLabel(variant)}</span>
        </div>
        <div className={joinClasses("intraweb-callout-body", proseAlignClass(props.textAlignment))}>
          {renderInline(block.content, key)}
          {children}
        </div>
      </aside>
    );
  }

  if (block.type === "divider") {
    return <hr key={key} />;
  }

  if (block.type === "table" && isTableContent(block.content)) {
    const headerRows = typeof block.content.headerRows === "number" ? block.content.headerRows : 1;
    const rows = block.content.rows;
    const headRows = headerRows > 0 ? rows.slice(0, headerRows) : [];
    const bodyRows = headerRows > 0 ? rows.slice(headerRows) : rows;
    return (
      <div key={key} className="intraweb-table-wrap">
        <table>
          {headRows.length > 0 ? (
            <thead>
              {headRows.map((row, rowIndex) => (
                <tr key={`${key}-hr-${rowIndex}`}>
                  {(row.cells ?? []).map((cell, cellIndex) => {
                    const cellProps =
                      cell && !Array.isArray(cell) && typeof cell === "object" ? cell.props : undefined;
                    const cellClass = joinClasses(
                      proseAlignClass(cellProps?.textAlignment),
                      proseTextColorClass(cellProps?.textColor),
                      proseBgColorClass(cellProps?.backgroundColor),
                    );
                    return (
                      <th key={`${key}-hc-${rowIndex}-${cellIndex}`} className={cellClass}>
                        {renderInline(extractTableCellInline(cell), `${key}-hc-${rowIndex}-${cellIndex}`)}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
          ) : null}
          <tbody>
            {bodyRows.map((row, rowIndex) => (
              <tr key={`${key}-br-${rowIndex}`}>
                {(row.cells ?? []).map((cell, cellIndex) => {
                  const cellProps =
                    cell && !Array.isArray(cell) && typeof cell === "object" ? cell.props : undefined;
                  const cellClass = joinClasses(
                    proseAlignClass(cellProps?.textAlignment),
                    proseTextColorClass(cellProps?.textColor),
                    proseBgColorClass(cellProps?.backgroundColor),
                  );
                  return (
                    <td key={`${key}-bc-${rowIndex}-${cellIndex}`} className={cellClass}>
                      {renderInline(extractTableCellInline(cell), `${key}-bc-${rowIndex}-${cellIndex}`)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (block.type === "codeBlock") {
    const text =
      typeof block.content === "string"
        ? block.content
        : Array.isArray(block.content)
          ? block.content
              .map((item) =>
                item && typeof item === "object" && "text" in item && typeof item.text === "string" ? item.text : "",
              )
              .join("")
          : "";
    return (
      <pre key={key}>
        <code>{text}</code>
      </pre>
    );
  }

  if (block.type === "checkListItem") {
    const checked = props.checked === true;
    return (
      <p key={key} className={blockClasses}>
        {checked ? "☑" : "☐"} {renderInline(block.content, key)}
      </p>
    );
  }

  if (block.type === "image" || block.type === "video" || block.type === "file" || block.type === "audio") {
    const url = typeof props.url === "string" ? props.url : "";
    const caption = typeof props.caption === "string" ? props.caption.trim() : "";
    const alt = typeof props.alt === "string" ? props.alt.trim() : "";
    if (!url || !isSafeContentUrl(url)) {
      return (
        <p key={key} className="text-[length:14px] leading-5 text-[var(--text-muted)]">
          Tento odkaz nelze zobrazit.
        </p>
      );
    }
    if (block.type === "image") {
      const alignment = isImageAlignment(props.alignment)
        ? props.alignment
        : props.textAlignment === "center" || props.textAlignment === "right"
          ? props.textAlignment
          : "center";
      const size = isImageSize(props.size) ? props.size : alignment === "full" ? "full" : "large";
      return (
        <figure key={key} className="intraweb-figure" data-align={alignment} data-size={size}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={alt || caption || "Obrázek v obsahu"} loading="lazy" />
          {caption ? <figcaption>{caption}</figcaption> : null}
        </figure>
      );
    }
    if (block.type === "video") {
      return (
        <video key={key} className="my-4 max-w-full rounded-[var(--radius)]" controls src={url}>
          Váš prohlížeč video nepřehrává.
        </video>
      );
    }
    return (
      <p key={key}>
        <a href={url}>{caption || "Stáhnout soubor"}</a>
      </p>
    );
  }

  const inline = renderInline(block.content, key);
  return (
    <Fragment key={key}>
      <p className={blockClasses}>{inline}</p>
      {nestedChildren}
    </Fragment>
  );
}

export function BlockNoteRenderer({ body }: { body: unknown }) {
  const blocks = parseBlockNoteBody(body) ?? [];
  if (blocks.length === 0) {
    return <p className="text-[length:16px] leading-6 text-[var(--text-muted)]">Obsah zatím není vyplněný.</p>;
  }
  return <div className="intraweb-prose">{renderBlockList(blocks, "root", { used: new Map() })}</div>;
}
