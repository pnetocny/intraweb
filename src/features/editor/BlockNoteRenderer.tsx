"use client";

import type { ReactNode } from "react";
import { isSafeContentUrl } from "@/lib/safe-url";
import type { BlockNoteBlock, BlockNoteInline } from "@/lib/blocknote-content";
import { parseBlockNoteBody } from "@/lib/blocknote-content";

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
      if (styles.bold) {
        node = <strong>{node}</strong>;
      }
      if (styles.italic) {
        node = <em>{node}</em>;
      }
      if (styles.underline) {
        node = <u>{node}</u>;
      }
      return <span key={key}>{node}</span>;
    }
    if (inline.type === "link" && typeof inline.href === "string") {
      const children = renderInline(inline.content, `${key}-c`);
      if (!isSafeContentUrl(inline.href)) {
        return <span key={key}>{children}</span>;
      }
      const external = inline.href.startsWith("https://");
      return (
        <a
          key={key}
          href={inline.href}
          className="text-[var(--brand-primary)] underline underline-offset-4"
          {...(external ? { rel: "noreferrer noopener", target: "_blank" } : {})}
        >
          {children}
        </a>
      );
    }
    return null;
  });
}

function renderBlock(block: BlockNoteBlock, index: number): ReactNode {
  const key = block.id ?? `block-${index}`;
  const children = block.children?.map((child, childIndex) => renderBlock(child, childIndex));
  const inline = renderInline(block.content, key);

  if (block.type === "heading") {
    const level = typeof block.props?.level === "number" ? block.props.level : 2;
    if (level === 1) {
      return (
        <h2 key={key} className="mt-6 text-[length:22px] font-[650] leading-[30px] text-[var(--text-primary)]">
          {inline}
        </h2>
      );
    }
    return (
      <h3 key={key} className="mt-5 text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">
        {inline}
      </h3>
    );
  }

  if (block.type === "bulletListItem") {
    return (
      <li key={key} className="ml-5 list-disc text-[length:17px] leading-7 text-[var(--text-primary)]">
        {inline}
        {children}
      </li>
    );
  }

  if (block.type === "numberedListItem") {
    return (
      <li key={key} className="ml-5 list-decimal text-[length:17px] leading-7 text-[var(--text-primary)]">
        {inline}
        {children}
      </li>
    );
  }

  if (block.type === "checkListItem") {
    const checked = block.props?.checked === true;
    return (
      <p key={key} className="text-[length:17px] leading-7 text-[var(--text-primary)]">
        {checked ? "☑" : "☐"} {inline}
      </p>
    );
  }

  if (block.type === "image" || block.type === "video" || block.type === "file" || block.type === "audio") {
    const url = typeof block.props?.url === "string" ? block.props.url : "";
    const caption = typeof block.props?.caption === "string" ? block.props.caption : "";
    if (!url || !isSafeContentUrl(url)) {
      return (
        <p key={key} className="text-[length:14px] leading-5 text-[var(--text-muted)]">
          Tento odkaz nelze zobrazit.
        </p>
      );
    }
    if (block.type === "image") {
      return (
        <figure key={key} className="my-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={caption || "Obrázek v obsahu"} className="max-w-full rounded-[var(--radius)]" />
          {caption ? <figcaption className="mt-1 text-[length:12px] text-[var(--text-muted)]">{caption}</figcaption> : null}
        </figure>
      );
    }
    if (block.type === "video") {
      return (
        <video key={key} className="my-4 max-w-full" controls src={url}>
          Váš prohlížeč video nepřehrává.
        </video>
      );
    }
    return (
      <p key={key}>
        <a href={url} className="text-[var(--brand-primary)] underline underline-offset-4">
          {caption || "Stáhnout soubor"}
        </a>
      </p>
    );
  }

  return (
    <p key={key} className="text-[length:17px] leading-7 text-[var(--text-primary)]">
      {inline}
      {children}
    </p>
  );
}

export function BlockNoteRenderer({ body }: { body: unknown }) {
  const blocks = parseBlockNoteBody(body) ?? [];
  if (blocks.length === 0) {
    return <p className="text-[length:16px] leading-6 text-[var(--text-muted)]">Obsah zatím není vyplněný.</p>;
  }
  return <div className="flex max-w-[var(--article-max)] flex-col gap-3">{blocks.map((block, index) => renderBlock(block, index))}</div>;
}
