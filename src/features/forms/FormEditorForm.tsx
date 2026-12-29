"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { DynamicEditor } from "@/features/editor/DynamicEditor";
import { AudiencePicker } from "@/features/taxonomy/AudiencePicker";
import { EMPTY_BLOCKNOTE_BODY, type BlockNoteBlock } from "@/lib/blocknote-content";
import {
  CHOICE_FIELD_TYPES,
  FORM_FIELD_TYPE_LABELS,
  FORM_FIELD_TYPES,
  createEmptyField,
  newFieldId,
  type FormFieldDefinition,
  type FormFieldType,
  type FormWorkflowConfig,
  DEFAULT_WORKFLOW_CONFIG,
} from "@/features/forms/form-schema";
import { FORM_PRESETS, type FormPresetId } from "@/features/forms/form-presets";

type AssignableUser = { id: string; name: string };

function OptionsEditor({
  options,
  onChange,
}: {
  options: string[];
  onChange: (options: string[]) => void;
}) {
  function updateAt(index: number, value: string) {
    onChange(options.map((option, optionIndex) => (optionIndex === index ? value : option)));
  }

  function insertLines(index: number, raw: string) {
    const lines = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      return;
    }
    const next = [...options];
    next.splice(index, 1, ...lines);
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[length:13px] font-medium text-[var(--text-muted)]">Možnosti</p>
      {options.map((option, index) => (
        <div key={`${index}-${option}`} className="flex items-center gap-2">
          <Input
            value={option}
            aria-label={`Možnost ${index + 1}`}
            onChange={(event) => updateAt(index, event.target.value)}
            onPaste={(event) => {
              const text = event.clipboardData.getData("text");
              if (text.includes("\n")) {
                event.preventDefault();
                insertLines(index, text);
              }
            }}
          />
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label={`Odebrat možnost ${index + 1}`}
            onClick={() => onChange(options.filter((_, optionIndex) => optionIndex !== index))}
          >
            ×
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...options, ""])}>
        + Přidat možnost
      </Button>
    </div>
  );
}

export function FormEditorForm({
  canPublish,
  assignableUsers,
  initial,
}: {
  canPublish: boolean;
  assignableUsers: AssignableUser[];
  initial?: {
    id: string;
    title: string;
    blocks: BlockNoteBlock[];
    fields: FormFieldDefinition[];
    groupIds: string[];
    workflowConfig: FormWorkflowConfig;
  };
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [blocks, setBlocks] = useState<BlockNoteBlock[]>(initial?.blocks ?? EMPTY_BLOCKNOTE_BODY);
  const [fields, setFields] = useState<FormFieldDefinition[]>(initial?.fields ?? []);
  const [groupIds, setGroupIds] = useState<string[]>(initial?.groupIds ?? []);
  const [workflow, setWorkflow] = useState<FormWorkflowConfig>(initial?.workflowConfig ?? DEFAULT_WORKFLOW_CONFIG);
  const [editorKey, setEditorKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function applyPreset(id: FormPresetId) {
    const preset = FORM_PRESETS.find((item) => item.id === id) ?? FORM_PRESETS[0]!;
    setTitle(preset.formTitle);
    setBlocks(preset.body.blocks);
    setFields(preset.body.fields);
    setWorkflow(preset.workflowConfig);
    setEditorKey((current) => current + 1);
  }

  function updateField(index: number, patch: Partial<FormFieldDefinition>) {
    setFields((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  }

  function changeType(index: number, type: FormFieldType) {
    const next = createEmptyField(type);
    setFields((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...next, id: item.id, label: item.label, required: item.required } : item,
      ),
    );
  }

  async function save(status?: "PUBLISHED") {
    setPending(true);
    setError(null);
    try {
      const cleanedFields = fields.map((field) => ({
        ...field,
        options: field.options.map((option) => option.trim()).filter(Boolean),
        pairs: field.pairs?.map((pair) => ({
          ...pair,
          leftLabel: pair.leftLabel.trim(),
          rightLabel: pair.rightLabel.trim(),
        })),
      }));
      const payload = {
        title,
        body: { blocks, fields: cleanedFields },
        groupIds,
        workflowConfig: workflow,
      };
      const response = await fetch(initial ? `/api/v1/forms/${initial.id}` : "/api/v1/forms", {
        method: initial ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as { data?: { id: string }; error?: { message: string } } | null;
      if (!response.ok || !body?.data) {
        setError(body?.error?.message ?? "Formulář se nepodařilo uložit.");
        return;
      }
      if (status === "PUBLISHED") {
        const published = await fetch(`/api/v1/forms/${body.data.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "PUBLISHED" }),
        });
        if (!published.ok) {
          const publishedBody = (await published.json().catch(() => null)) as { error?: { message: string } } | null;
          setError(publishedBody?.error?.message ?? "Formulář se nepodařilo publikovat.");
          return;
        }
      }
      router.push("/sprava/formulare");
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
        void save();
      }}
    >
      {!initial ? (
        <div className="flex flex-col gap-2">
          <p className="text-[length:14px] font-medium">Šablona</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {FORM_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--surface-muted)]"
                onClick={() => applyPreset(preset.id)}
              >
                <span className="block text-[length:14px] font-semibold text-[var(--text-primary)]">{preset.title}</span>
                <span className="block text-[length:13px] text-[var(--text-muted)]">{preset.description}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Název *
        <Input value={title} onChange={(event) => setTitle(event.target.value)} required />
      </label>
      <DynamicEditor key={editorKey} initialContent={blocks} onChange={setBlocks} entityType="FORM" />
      <div className="flex flex-col gap-3">
        <p className="text-[length:14px] font-medium">Pole formuláře</p>
        {fields.map((field, index) => (
          <div key={field.id} className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] p-3">
            <div className="grid gap-2 md:grid-cols-[1fr_12rem_auto]">
              <Input
                value={field.label}
                aria-label="Popisek pole"
                onChange={(event) => updateField(index, { label: event.target.value })}
              />
              <select
                className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
                value={field.type}
                onChange={(event) => changeType(index, event.target.value as FormFieldType)}
              >
                {FORM_FIELD_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {FORM_FIELD_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-[length:13px]">
                <Checkbox
                  checked={field.required}
                  onChange={(event) => updateField(index, { required: event.target.checked })}
                />
                Povinné
              </label>
            </div>
            {CHOICE_FIELD_TYPES.includes(field.type) ? (
              <OptionsEditor options={field.options} onChange={(options) => updateField(index, { options })} />
            ) : null}
            {field.type === "rating_scale" ? (
              <div className="grid gap-2 md:grid-cols-2">
                <label className="flex flex-col gap-1 text-[length:13px]">
                  Maximum
                  <select
                    className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
                    value={field.max ?? 5}
                    onChange={(event) => updateField(index, { max: Number(event.target.value) as 5 | 7 | 10, min: 1 })}
                  >
                    <option value={5}>5</option>
                    <option value={7}>7</option>
                    <option value={10}>10</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[length:13px]">
                  Zobrazení
                  <select
                    className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
                    value={field.displayStyle ?? "numbers"}
                    onChange={(event) =>
                      updateField(index, { displayStyle: event.target.value === "stars" ? "stars" : "numbers" })
                    }
                  >
                    <option value="numbers">Čísla</option>
                    <option value="stars">Hvězdičky</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[length:13px]">
                  Levý popisek
                  <Input
                    value={field.leftLabel ?? ""}
                    onChange={(event) => updateField(index, { leftLabel: event.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-[length:13px]">
                  Pravý popisek
                  <Input
                    value={field.rightLabel ?? ""}
                    onChange={(event) => updateField(index, { rightLabel: event.target.value })}
                  />
                </label>
              </div>
            ) : null}
            {field.type === "semantic_differential" ? (
              <div className="flex flex-col gap-2">
                <label className="flex max-w-xs flex-col gap-1 text-[length:13px]">
                  Počet stupňů
                  <select
                    className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
                    value={field.steps ?? 5}
                    onChange={(event) => updateField(index, { steps: Number(event.target.value) === 7 ? 7 : 5 })}
                  >
                    <option value={5}>5</option>
                    <option value={7}>7</option>
                  </select>
                </label>
                {(field.pairs ?? []).map((pair, pairIndex) => (
                  <div key={pair.id} className="grid gap-2 md:grid-cols-[1fr_auto_1fr_auto] md:items-center">
                    <Input
                      value={pair.leftLabel}
                      aria-label="Levý pól"
                      onChange={(event) =>
                        updateField(index, {
                          pairs: (field.pairs ?? []).map((item, itemIndex) =>
                            itemIndex === pairIndex ? { ...item, leftLabel: event.target.value } : item,
                          ),
                        })
                      }
                    />
                    <span className="text-center text-[var(--text-muted)]">↔</span>
                    <Input
                      value={pair.rightLabel}
                      aria-label="Pravý pól"
                      onChange={(event) =>
                        updateField(index, {
                          pairs: (field.pairs ?? []).map((item, itemIndex) =>
                            itemIndex === pairIndex ? { ...item, rightLabel: event.target.value } : item,
                          ),
                        })
                      }
                    />
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="outline"
                      aria-label="Odebrat dvojici"
                      onClick={() =>
                        updateField(index, {
                          pairs: (field.pairs ?? []).filter((_, itemIndex) => itemIndex !== pairIndex),
                        })
                      }
                    >
                      ×
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    updateField(index, {
                      pairs: [
                        ...(field.pairs ?? []),
                        { id: newFieldId("par"), leftLabel: "Levý pól", rightLabel: "Pravý pól" },
                      ],
                    })
                  }
                >
                  + Přidat dvojici pojmů
                </Button>
              </div>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFields((current) => current.filter((_, itemIndex) => itemIndex !== index))}
            >
              Odebrat pole
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" onClick={() => setFields((current) => [...current, createEmptyField()])}>
          Přidat pole
        </Button>
      </div>
      <div className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] p-3">
        <p className="text-[length:14px] font-medium">Zpracování odpovědí</p>
        <label className="flex items-center justify-between gap-3 text-[length:14px]">
          Anonymní průzkum
          <Switch
            checked={workflow.isAnonymous}
            onCheckedChange={(checked) => setWorkflow((current) => ({ ...current, isAnonymous: checked === true }))}
          />
        </label>
        <label className="flex items-center justify-between gap-3 text-[length:14px]">
          Povolit více odeslání od jednoho uživatele
          <Switch
            checked={workflow.allowMultipleSubmissions}
            onCheckedChange={(checked) =>
              setWorkflow((current) => ({ ...current, allowMultipleSubmissions: checked === true }))
            }
          />
        </label>
        <label className="flex items-center justify-between gap-3 text-[length:14px]">
          Upozornit Slack
          <Switch
            checked={workflow.notifySlack}
            onCheckedChange={(checked) => setWorkflow((current) => ({ ...current, notifySlack: checked === true }))}
          />
        </label>
        <label className="flex flex-col gap-1 text-[length:14px] font-medium">
          Zpráva po odeslání
          <Textarea
            value={workflow.confirmationMessage}
            onChange={(event) => setWorkflow((current) => ({ ...current, confirmationMessage: event.target.value }))}
          />
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-[length:14px] font-medium">Řešitelé k notifikaci</legend>
          {assignableUsers.map((person) => {
            const checked = workflow.notifyUserIds.includes(person.id);
            return (
              <label key={person.id} className="flex items-center gap-2 text-[length:14px]">
                <Checkbox
                  checked={checked}
                  onChange={(event) =>
                    setWorkflow((current) => ({
                      ...current,
                      notifyUserIds: event.target.checked
                        ? [...current.notifyUserIds, person.id]
                        : current.notifyUserIds.filter((id) => id !== person.id),
                    }))
                  }
                />
                {person.name}
              </label>
            );
          })}
        </fieldset>
      </div>
      <AudiencePicker value={groupIds} onChange={setGroupIds} />
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {initial ? "Uložit změny" : "Uložit koncept"}
        </Button>
        {canPublish ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => void save("PUBLISHED")}>
            Publikovat
          </Button>
        ) : null}
      </div>
    </form>
  );
}
