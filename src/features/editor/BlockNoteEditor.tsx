"use client";

import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";
import type { BlockNoteBlock } from "@/lib/blocknote-content";
import { EMPTY_BLOCKNOTE_BODY } from "@/lib/blocknote-content";

export default function BlockNoteEditor({
  initialContent,
  onChange,
  editable = true,
}: {
  initialContent: BlockNoteBlock[];
  onChange?: (blocks: BlockNoteBlock[]) => void;
  editable?: boolean;
}) {
  const editor = useCreateBlockNote({
    initialContent: (initialContent.length > 0 ? initialContent : EMPTY_BLOCKNOTE_BODY) as never,
  });

  return (
    <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
      <BlockNoteView
        editor={editor}
        editable={editable}
        theme="light"
        onChange={() => {
          onChange?.(editor.document as unknown as BlockNoteBlock[]);
        }}
      />
    </div>
  );
}
