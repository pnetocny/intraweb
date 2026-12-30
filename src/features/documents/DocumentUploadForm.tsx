"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { TagPicker } from "@/features/taxonomy/TagPicker";
import { AudiencePicker } from "@/features/taxonomy/AudiencePicker";

type CategoryOption = { id: string; name: string };

export function DocumentUploadForm({ canPublish }: { canPublish: boolean }) {
  const router = useRouter();
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [isQuickLink, setIsQuickLink] = useState(false);
  const [publish, setPublish] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void fetch("/api/v1/categories")
      .then((response) => response.json())
      .then((payload: { data?: CategoryOption[] }) => {
        const rows = payload.data ?? [];
        setCategories(rows);
        setCategoryId(rows[0]?.id ?? "");
      });
  }, []);

  async function submit() {
    if (!file) {
      setError("Vyberte soubor PDF, DOCX, XLSX nebo TXT.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("title", title || file.name);
      form.set("description", description);
      form.set("categoryId", categoryId);
      form.set("tags", JSON.stringify(tags));
      form.set("groupIds", JSON.stringify(groupIds));
      form.set("isQuickLink", isQuickLink ? "true" : "false");
      form.set("publish", publish && canPublish ? "true" : "false");
      const response = await fetch("/api/v1/documents", { method: "POST", body: form });
      const body = (await response.json()) as { error?: { message: string; details?: Array<{ issue: string }> } };
      if (!response.ok) {
        const issue = body.error?.details?.[0]?.issue;
        setError(issue === "max_tags" ? "Na dokument lze přiřadit nejvýše 5 štítků." : (body.error?.message ?? "Nahrání se nezdařilo."));
        return;
      }
      router.push("/sprava/dokumenty");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="flex max-w-[var(--article-max)] flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Název
        <Input value={title} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Popis
        <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Soubor *
        <Input
          type="file"
          accept=".pdf,.docx,.xlsx,.txt,application/pdf,text/plain"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          required
        />
      </label>
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Kategorie *
        <select
          className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </label>
      <TagPicker value={tags} onChange={setTags} />
      <label className="flex items-center gap-2 text-[length:14px]">
        <Checkbox checked={isQuickLink} onChange={(event) => setIsQuickLink(event.target.checked)} />
        Zobrazit v rychlých odkazech
      </label>
      {canPublish ? (
        <label className="flex items-center gap-2 text-[length:14px]">
          <Checkbox checked={publish} onChange={(event) => setPublish(event.target.checked)} />
          Publikovat ihned
        </label>
      ) : null}
      <AudiencePicker value={groupIds} onChange={setGroupIds} />
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Nahrávám…" : "Nahrát dokument"}
      </Button>
    </form>
  );
}
