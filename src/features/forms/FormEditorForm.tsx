"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DynamicEditor } from "@/features/editor/DynamicEditor";
import { AudiencePicker } from "@/features/taxonomy/AudiencePicker";
import { EMPTY_BLOCKNOTE_BODY, type BlockNoteBlock, type FormFieldDefinition } from "@/lib/blocknote-content";

export function FormEditorForm({ canPublish }: { canPublish: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [blocks, setBlocks] = useState<BlockNoteBlock[]>(EMPTY_BLOCKNOTE_BODY);
  const [fields, setFields] = useState<FormFieldDefinition[]>([
    { id: "jmeno", type: "text", label: "Jméno", required: true, options: [] },
  ]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function save(status?: "PUBLISHED") {
    const response = await fetch("/api/v1/forms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, body: { blocks, fields }, groupIds }),
    });
    const payload = (await response.json()) as { data?: { id: string }; error?: { message: string } };
    if (!response.ok || !payload.data) {
      setError(payload.error?.message ?? "Formulář se nepodařilo uložit.");
      return;
    }
    if (status === "PUBLISHED") {
      await fetch(`/api/v1/forms/${payload.data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      });
    }
    router.push("/sprava/dokumenty");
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
      <DynamicEditor initialContent={blocks} onChange={setBlocks} entityType="FORM" />
      <div className="flex flex-col gap-2">
        <p className="text-[length:14px] font-medium">Pole formuláře</p>
        {fields.map((field, index) => (
          <div key={field.id} className="grid gap-2 md:grid-cols-3">
            <Input
              value={field.label}
              onChange={(event) =>
                setFields((current) =>
                  current.map((item, itemIndex) => (itemIndex === index ? { ...item, label: event.target.value } : item)),
                )
              }
            />
            <select
              className="h-8 rounded-lg border border-[var(--border)] px-2"
              value={field.type}
              onChange={(event) =>
                setFields((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, type: event.target.value as FormFieldDefinition["type"] }
                      : item,
                  ),
                )
              }
            >
              <option value="text">Text</option>
              <option value="checkbox">Zaškrtávátko</option>
              <option value="select">Výběr</option>
            </select>
            <Input
              value={field.options.join(", ")}
              placeholder="Možnosti výběru oddělené čárkou"
              onChange={(event) =>
                setFields((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, options: event.target.value.split(",").map((option) => option.trim()).filter(Boolean) }
                      : item,
                  ),
                )
              }
            />
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setFields((current) => [
              ...current,
              { id: `pole-${current.length + 1}`, type: "text", label: "Nové pole", required: false, options: [] },
            ])
          }
        >
          Přidat pole
        </Button>
      </div>
      <AudiencePicker value={groupIds} onChange={setGroupIds} />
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
