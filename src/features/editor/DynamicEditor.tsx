"use client";

import dynamic from "next/dynamic";
import type { BlockNoteBlock } from "@/lib/blocknote-content";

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
}: {
  initialContent: BlockNoteBlock[];
  onChange?: (blocks: BlockNoteBlock[]) => void;
  editable?: boolean;
}) {
  return <BlockNoteEditor initialContent={initialContent} onChange={onChange} editable={editable} />;
}
