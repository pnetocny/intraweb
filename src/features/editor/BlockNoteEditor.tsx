"use client";

import { useCallback } from "react";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";
import type { BlockNoteBlock } from "@/lib/blocknote-content";
import { EMPTY_BLOCKNOTE_BODY } from "@/lib/blocknote-content";
import { isSafeLinkUrl } from "@/lib/safe-url";
import type { MediaEntityType } from "@/features/media/media-service";
import { intrawebEditorSchema } from "@/features/editor/editor-schema";
import { EditorToolbar } from "@/features/editor/EditorToolbar";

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

  const editor = useCreateBlockNote({
    schema: intrawebEditorSchema,
    initialContent: (initialContent.length > 0 ? initialContent : EMPTY_BLOCKNOTE_BODY) as never,
    isValidLink: isSafeLinkUrl,
    uploadFile,
    tables: {
      headers: true,
      splitCells: false,
      cellBackgroundColor: false,
      cellTextColor: false,
    },
  });

  return (
    <div className="intraweb-editor-surface overflow-clip rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
      {editable ? <EditorToolbar editor={editor} entityType={entityType} entityId={entityId} /> : null}
      <BlockNoteView
        editor={editor}
        editable={editable}
        theme="light"
        formattingToolbar={false}
        linkToolbar={false}
        filePanel={false}
        onChange={() => {
          onChange?.(editor.document as unknown as BlockNoteBlock[]);
        }}
      />
    </div>
  );
}
