import { Fragment, type ReactNode } from "react";

export type ChatInlineNode =
  | { type: "text"; value: string }
  | { type: "bold"; children: ChatInlineNode[] }
  | { type: "italic"; children: ChatInlineNode[] }
  | { type: "code"; value: string };

export type ChatMarkdownBlock =
  | { type: "heading"; level: 3 | 4; content: ChatInlineNode[] }
  | { type: "paragraph"; lines: ChatInlineNode[][] }
  | { type: "ul"; items: ChatInlineNode[][] }
  | { type: "ol"; start: number; items: ChatInlineNode[][] };

// Priorita inline tokenů: 1) inline kód, 2) tučné (**...**), 3) kurzíva (*...*) bez mezer na okrajích
const INLINE_TOKEN_RE =
  /`([^`\n]+)`|\*\*([^\s*](?:[^*\n]|\*(?!\*))*?[^\s*]|\S)\*\*|(?<!\*)\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?!\*)/g;

const UL_ITEM_RE = /^\s*(?:[-*•])\s+(.+)$/;
const OL_ITEM_RE = /^\s*(\d+)[.)]\s+(.+)$/;
const HEADING_RE = /^\s*(#{1,4})\s+(.+?)\s*#*$/;

function cleanStrayBoldMarkers(text: string): string {
  return text.replace(/\*\*/g, "");
}

export function parseChatInline(input: string, depth = 0): ChatInlineNode[] {
  if (!input) {
    return [];
  }
  if (depth > 4) {
    return [{ type: "text", value: cleanStrayBoldMarkers(input) }];
  }

  const nodes: ChatInlineNode[] = [];
  let lastIndex = 0;

  for (const match of input.matchAll(INLINE_TOKEN_RE)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      const plain = cleanStrayBoldMarkers(input.slice(lastIndex, start));
      if (plain) {
        nodes.push({ type: "text", value: plain });
      }
    }

    if (match[1] !== undefined) {
      nodes.push({ type: "code", value: match[1] });
    } else if (match[2] !== undefined) {
      nodes.push({ type: "bold", children: parseChatInline(match[2], depth + 1) });
    } else if (match[3] !== undefined) {
      nodes.push({ type: "italic", children: parseChatInline(match[3], depth + 1) });
    }

    lastIndex = start + match[0].length;
  }

  if (lastIndex < input.length) {
    const tail = cleanStrayBoldMarkers(input.slice(lastIndex));
    if (tail) {
      nodes.push({ type: "text", value: tail });
    }
  }

  return nodes;
}

export function parseChatMarkdownBlocks(rawText: string): ChatMarkdownBlock[] {
  const normalized = rawText.replace(/\r\n?/g, "\n").trim();
  if (!normalized) {
    return [];
  }

  const lines = normalized.split("\n");
  const blocks: ChatMarkdownBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const headingMatch = HEADING_RE.exec(line);
    if (headingMatch?.[1] && headingMatch[2]) {
      blocks.push({
        type: "heading",
        level: headingMatch[1].length <= 2 ? 3 : 4,
        content: parseChatInline(headingMatch[2].trim()),
      });
      index += 1;
      continue;
    }

    if (UL_ITEM_RE.test(line)) {
      const items: ChatInlineNode[][] = [];
      while (index < lines.length) {
        const ulMatch = UL_ITEM_RE.exec(lines[index] ?? "");
        if (!ulMatch?.[1]) {
          break;
        }
        items.push(parseChatInline(ulMatch[1].trim()));
        index += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    const olFirstMatch = OL_ITEM_RE.exec(line);
    if (olFirstMatch?.[1] && olFirstMatch[2]) {
      const start = Math.max(1, Number(olFirstMatch[1]) || 1);
      const items: ChatInlineNode[][] = [];
      while (index < lines.length) {
        const olMatch = OL_ITEM_RE.exec(lines[index] ?? "");
        if (!olMatch?.[2]) {
          break;
        }
        items.push(parseChatInline(olMatch[2].trim()));
        index += 1;
      }
      blocks.push({ type: "ol", start, items });
      continue;
    }

    const paragraphLines: ChatInlineNode[][] = [];
    while (index < lines.length) {
      const current = lines[index] ?? "";
      if (
        !current.trim() ||
        HEADING_RE.test(current) ||
        UL_ITEM_RE.test(current) ||
        OL_ITEM_RE.test(current)
      ) {
        break;
      }
      paragraphLines.push(parseChatInline(current));
      index += 1;
    }
    if (paragraphLines.length > 0) {
      blocks.push({ type: "paragraph", lines: paragraphLines });
    }
  }

  return blocks;
}

function renderInlineNodes(nodes: ReadonlyArray<ChatInlineNode>, keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case "text":
        return <Fragment key={key}>{node.value}</Fragment>;
      case "code":
        return (
          <code
            key={key}
            className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1 py-0.5 font-mono text-[length:12px] text-[var(--text-primary)]"
          >
            {node.value}
          </code>
        );
      case "bold":
        return (
          <strong key={key} className="font-semibold text-[var(--text-primary)]">
            {renderInlineNodes(node.children, key)}
          </strong>
        );
      case "italic":
        return (
          <em key={key} className="italic">
            {renderInlineNodes(node.children, key)}
          </em>
        );
    }
  });
}

/**
 * Bezpečný renderer základního Markdownu pro odpovědi asistenta.
 * Vykresluje výhradně čisté React elementy bez dangerouslySetInnerHTML (ochrana proti XSS).
 */
export function ChatMessageContent({ text }: { text: string }) {
  const blocks = parseChatMarkdownBlocks(text);
  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2 text-[length:14px] leading-5 text-[var(--text-primary)]">
      {blocks.map((block, blockIndex) => {
        const key = `b-${blockIndex}`;
        switch (block.type) {
          case "heading":
            return block.level === 3 ? (
              <h3 key={key} className="text-[length:15px] font-semibold leading-5 text-[var(--text-primary)]">
                {renderInlineNodes(block.content, key)}
              </h3>
            ) : (
              <h4 key={key} className="text-[length:14px] font-semibold leading-5 text-[var(--text-primary)]">
                {renderInlineNodes(block.content, key)}
              </h4>
            );
          case "ul":
            return (
              <ul key={key} className="list-disc space-y-1 pl-5">
                {block.items.map((item, itemIndex) => (
                  <li key={`${key}-li-${itemIndex}`}>{renderInlineNodes(item, `${key}-li-${itemIndex}`)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={key} start={block.start} className="list-decimal space-y-1 pl-5">
                {block.items.map((item, itemIndex) => (
                  <li key={`${key}-li-${itemIndex}`}>{renderInlineNodes(item, `${key}-li-${itemIndex}`)}</li>
                ))}
              </ol>
            );
          case "paragraph":
            return (
              <p key={key} className="break-words">
                {block.lines.map((lineNodes, lineIndex) => (
                  <Fragment key={`${key}-l-${lineIndex}`}>
                    {lineIndex > 0 ? <br /> : null}
                    {renderInlineNodes(lineNodes, `${key}-l-${lineIndex}`)}
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
