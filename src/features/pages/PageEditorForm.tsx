"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DynamicEditor } from "@/features/editor/DynamicEditor";
import { AudiencePicker } from "@/features/taxonomy/AudiencePicker";
import { EMPTY_BLOCKNOTE_BODY, parseBlockNoteBody, type BlockNoteBlock } from "@/lib/blocknote-content";

export function PageEditorForm({ pageId, canPublish }: { pageId?: string; canPublish: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState<BlockNoteBlock[]>(EMPTY_BLOCKNOTE_BODY);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pageId) {
      return;
    }
    void fetch(`/api/v1/pages?view=adminPreview`)
      .then((response) => response.json())
      .then((payload: { data?: Array<Record<string, unknown>> }) => {
        const page = payload.data?.find((item) => item.id === pageId);
        if (!page) {
          return;
        }
        setTitle(String(page.title ?? ""));
        setBody(parseBlockNoteBody(page.body) ?? EMPTY_BLOCKNOTE_BODY);
      });
  }, [pageId]);

  async function save(status?: "PUBLISHED") {
    const response = await fetch(pageId ? `/api/v1/pages/${pageId}` : "/api/v1/pages", {
      method: pageId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, body, groupIds, status }),
    });
    const payload = (await response.json()) as { error?: { message: string } };
    if (!response.ok) {
      setError(payload.error?.message ?? "Stránku se nepodařilo uložit.");
      return;
    }
    router.push("/sprava/aktuality");
    router.refresh();
  }

  return (
    <form
      className="flex max-w-[var(--article-max)] flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Název *
        <Input value={title} onChange={(event) => setTitle(event.target.value)} required />
      </label>
      <AudiencePicker value={groupIds} onChange={setGroupIds} />
      <DynamicEditor initialContent={body} onChange={setBody} />
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit">Uložit koncept</Button>
        {canPublish ? (
          <Button type="button" variant="outline" onClick={() => void save("PUBLISHED")}>
            Publikovat
          </Button>
        ) : null}
      </div>
    </form>
  );
}
