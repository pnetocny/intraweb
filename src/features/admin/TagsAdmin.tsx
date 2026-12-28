"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type TagRow = {
  id: string;
  name: string;
  slug: string;
  _count: { articles: number; documents: number };
};

export function TagsAdmin({ tags }: { tags: TagRow[] }) {
  const router = useRouter();
  const [sourceTagId, setSourceTagId] = useState(tags[0]?.id ?? "");
  const [targetTagId, setTargetTagId] = useState(tags[1]?.id ?? tags[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);

  async function merge() {
    setError(null);
    const response = await fetch("/api/v1/admin/tags/merge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sourceTagId, targetTagId }),
    });
    const body = (await response.json()) as { error?: { message: string } };
    if (!response.ok) {
      setError(body.error?.message ?? "Štítky se nepodařilo sloučit.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
        <table className="w-full text-left text-[length:14px]">
          <thead className="bg-[var(--surface-muted)]">
            <tr>
              <th className="px-3 py-2">Název</th>
              <th className="px-3 py-2">Slug</th>
              <th className="px-3 py-2">Použití</th>
            </tr>
          </thead>
          <tbody>
            {tags.map((tag) => (
              <tr key={tag.id} className="border-t border-[var(--border)]">
                <td className="px-3 py-2">{tag.name}</td>
                <td className="px-3 py-2">{tag.slug}</td>
                <td className="px-3 py-2">
                  {tag._count.articles} článků, {tag._count.documents} dokumentů
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[length:14px]">
          Sloučit štítek
          <select
            className="h-8 rounded-lg border border-[var(--border)] px-2"
            value={sourceTagId}
            onChange={(event) => setSourceTagId(event.target.value)}
          >
            {tags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[length:14px]">
          do štítku
          <select
            className="h-8 rounded-lg border border-[var(--border)] px-2"
            value={targetTagId}
            onChange={(event) => setTargetTagId(event.target.value)}
          >
            {tags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.name}
              </option>
            ))}
          </select>
        </label>
        <Button type="button" onClick={() => void merge()}>
          Sloučit
        </Button>
      </div>
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
    </div>
  );
}
