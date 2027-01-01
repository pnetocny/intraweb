"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu } from "@blocknote/core";
import {
  SuggestionMenuController,
  getDefaultReactSlashMenuItems,
  useCreateBlockNote,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";
import { Files } from "lucide-react";
import { cn } from "cn";
import type { BlockNoteBlock } from "@/lib/blocknote-content";
import {
  EMPTY_BLOCKNOTE_BODY,
  sanitizeBlockNoteColors,
} from "@/lib/blocknote-content";
import { DEFAULT_DOCUMENT_LIST_PROPS } from "@/lib/document-list-block";
import { isProseBgColor, isProseTextColor } from "@/lib/prose-tokens";
import { isSafeLinkUrl } from "@/lib/safe-url";
import type { MediaEntityType } from "@/features/media/media-service";
import {
  intrawebEditorSchema,
  type IntrawebEditor,
} from "@/features/editor/editor-schema";
import {
  normalizePastedHtmlForIntraweb,
  shouldPreferHtmlOverMarkdown,
} from "@/features/editor/paste-normalize";
import { EditorToolbar } from "@/features/editor/EditorToolbar";

function sanitizeEditorProseMirrorColors(editor: IntrawebEditor): boolean {
  let changed = false;
  editor.transact((tr) => {
    const textMark = editor.pmSchema.marks.textColor;
    const bgMark = editor.pmSchema.marks.backgroundColor;

    tr.doc.descendants((node, pos) => {
      const attrs = node.attrs as Record<string, unknown> | undefined;
      if (attrs) {
        if (
          typeof attrs.textColor === "string" &&
          attrs.textColor !== "default" &&
          !isProseTextColor(attrs.textColor)
        ) {
          tr.setNodeAttribute(pos, "textColor", "default");
          changed = true;
        }
        if (
          typeof attrs.backgroundColor === "string" &&
          attrs.backgroundColor !== "default" &&
          !isProseBgColor(attrs.backgroundColor)
        ) {
          tr.setNodeAttribute(pos, "backgroundColor", "default");
          changed = true;
        }
      }

      if (node.isText && node.marks.length > 0) {
        for (const mark of node.marks) {
          if (
            textMark &&
            mark.type === textMark &&
            !isProseTextColor(mark.attrs?.stringValue)
          ) {
            tr.removeMark(pos, pos + node.nodeSize, mark);
            changed = true;
          }
          if (
            bgMark &&
            mark.type === bgMark &&
            !isProseBgColor(mark.attrs?.stringValue)
          ) {
            tr.removeMark(pos, pos + node.nodeSize, mark);
            changed = true;
          }
        }
      }
      return true;
    });

    if (textMark && tr.storedMarks) {
      for (const mark of tr.storedMarks) {
        if (mark.type === textMark && !isProseTextColor(mark.attrs?.stringValue)) {
          tr.removeStoredMark(mark);
          changed = true;
        }
      }
    }
    if (bgMark && tr.storedMarks) {
      for (const mark of tr.storedMarks) {
        if (mark.type === bgMark && !isProseBgColor(mark.attrs?.stringValue)) {
          tr.removeStoredMark(mark);
          changed = true;
        }
      }
    }
  });
  return changed;
}

export default function BlockNoteEditor({
  initialContent,
  onChange,
  editable = true,
  entityType,
  entityId,
}: {
  initialContent: BlockNoteBlock[];
  onChange?: (blocks: BlockNoteBlock[]) => void;
  editable?: boolean;
  entityType?: MediaEntityType;
  entityId?: string;
}) {
  const sanitizingRef = useRef(false);
  const [expanded, setExpanded] = useState(false);

  const safeInitialContent = useMemo(() => {
    const source = initialContent.length > 0 ? initialContent : EMPTY_BLOCKNOTE_BODY;
    return sanitizeBlockNoteColors(source).blocks;
  }, [initialContent]);

  const uploadFile = useCallback(
    async (file: File) => {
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
        data?: { url: string };
        error?: { message: string };
      };
      if (!response.ok || !payload.data?.url) {
        throw new Error(payload.error?.message ?? "Obrázek se nepodařilo nahrát.");
      }
      return payload.data.url;
    },
    [entityType, entityId],
  );

  const scheduleColorSanitize = useCallback((activeEditor: IntrawebEditor) => {
    queueMicrotask(() => {
      if (sanitizingRef.current) {
        return;
      }
      sanitizingRef.current = true;
      try {
        sanitizeEditorProseMirrorColors(activeEditor);
      } finally {
        sanitizingRef.current = false;
      }
    });
  }, []);

  const editor = useCreateBlockNote({
    schema: intrawebEditorSchema,
    initialContent: safeInitialContent as never,
    links: {
      isValidLink: isSafeLinkUrl,
    },
    uploadFile,
    pasteHandler: ({ event, editor: activeEditor, defaultPasteHandler }) => {
      const clipboard = event.clipboardData;
      const typedEditor = activeEditor as unknown as IntrawebEditor;

      if (!clipboard) {
        const handled = defaultPasteHandler();
        scheduleColorSanitize(typedEditor);
        return handled;
      }

      const types = Array.from(clipboard.types ?? []);
      if (
        types.includes("blocknote/html") ||
        types.includes("Files") ||
        types.includes("vscode-editor-data")
      ) {
        const handled = defaultPasteHandler({ prioritizeMarkdownOverHTML: false });
        scheduleColorSanitize(typedEditor);
        return handled;
      }

      const html = clipboard.getData("text/html") ?? "";
      const plain = clipboard.getData("text/plain") ?? "";

      if (shouldPreferHtmlOverMarkdown(html, plain)) {
        const normalizedHtml = normalizePastedHtmlForIntraweb(html);
        if (normalizedHtml.trim()) {
          activeEditor.pasteHTML(normalizedHtml);
          scheduleColorSanitize(typedEditor);
          return true;
        }
      }

      const handled = defaultPasteHandler({
        prioritizeMarkdownOverHTML: true,
        plainTextAsMarkdown: true,
      });
      scheduleColorSanitize(typedEditor);
      return handled;
    },
    tables: {
      headers: true,
      splitCells: false,
      cellBackgroundColor: false,
      cellTextColor: false,
    },
  });

  return (
    <div
      className={cn(
        "intraweb-editor-surface flex flex-col overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]",
        expanded && "shadow-md",
      )}
    >
      {editable ? (
        <EditorToolbar
          editor={editor}
          entityType={entityType}
          entityId={entityId}
          expanded={expanded}
          onToggleExpanded={() => setExpanded((current) => !current)}
        />
      ) : null}
      <div
        className={cn(
          "overflow-y-auto",
          editable
            ? expanded
              ? "h-[78vh] min-h-[540px] max-h-[90vh] resize-y"
              : "h-[460px] min-h-[320px] max-h-[85vh] resize-y"
            : "max-h-none",
        )}
      >
        <BlockNoteView
          editor={editor}
          editable={editable}
          theme="light"
          formattingToolbar={false}
          linkToolbar={false}
          filePanel={false}
          slashMenu={false}
          onChange={() => {
            if (!sanitizingRef.current) {
              const raw = editor.document as unknown as BlockNoteBlock[];
              const sanitized = sanitizeBlockNoteColors(raw);
              if (sanitized.changed) {
                sanitizingRef.current = true;
                try {
                  sanitizeEditorProseMirrorColors(editor);
                } finally {
                  sanitizingRef.current = false;
                }
                onChange?.(sanitized.blocks);
                return;
              }
              onChange?.(raw);
              return;
            }
            onChange?.(
              sanitizeBlockNoteColors(editor.document as unknown as BlockNoteBlock[]).blocks,
            );
          }}
        >
          {editable ? (
            <SuggestionMenuController
              triggerCharacter="/"
              getItems={async (query) =>
                filterSuggestionItems(
                  [
                    ...getDefaultReactSlashMenuItems(editor),
                    {
                      title: "Seznam dokumentů",
                      subtext: "Dynamický výpis dokumentů podle kategorie nebo štítku",
                      aliases: ["dokumenty", "seznam", "documentList", "smernice", "soubory"],
                      group: "Dynamické bloky",
                      icon: <Files className="size-4" aria-hidden />,
                      onItemClick: () => {
                        insertOrUpdateBlockForSlashMenu(editor, {
                          type: "documentList",
                          props: { ...DEFAULT_DOCUMENT_LIST_PROPS },
                        });
                      },
                    },
                  ],
                  query,
                )
              }
            />
          ) : null}
        </BlockNoteView>
      </div>
    </div>
  );
}
