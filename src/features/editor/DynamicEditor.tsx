"use client";

import dynamic from "next/dynamic";
import type { BlockNoteBlock } from "@/lib/blocknote-content";
import type { MediaEntityType } from "@/features/media/media-service";

const BlockNoteEditor = dynamic(() => import("@/features/editor/BlockNoteEditor"), {
  ssr: false,
  loading: () => (
    <p className="rounded-[var(--radius)] border border-[var(--border)] px-3 py-6 text-[length:14px] text-[var(--text-muted)]">
      Načítám editor…
    </p>
  ),
});

export function DynamicEditor({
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
  return (
    <BlockNoteEditor
      initialContent={initialContent}
      onChange={onChange}
      editable={editable}
      entityType={entityType}
      entityId={entityId}
    />
  );
}
