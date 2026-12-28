"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import type { FormFieldDefinition } from "@/lib/blocknote-content";

export function FormFill({ slug, fields }: { slug: string; fields: FormFieldDefinition[] }) {
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/forms/${slug}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload: values }),
      });
      const body = (await response.json()) as { error?: { message: string } };
      if (!response.ok) {
        setError(body.error?.message ?? "Formulář se nepodařilo odeslat.");
        return;
      }
      setDone(true);
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return <p className="text-[length:16px] text-[var(--status-success)]">Formulář byl odeslán.</p>;
  }

  return (
    <form
      className="flex max-w-[var(--article-max)] flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {fields.map((field) => {
        if (field.type === "checkbox") {
          return (
            <label key={field.id} className="flex items-center gap-2 text-[length:14px]">
              <Checkbox
                checked={values[field.id] === true}
                onChange={(event) => setValues((current) => ({ ...current, [field.id]: event.target.checked }))}
              />
              {field.label}
              {field.required ? " *" : ""}
            </label>
          );
        }
        if (field.type === "select") {
          return (
            <label key={field.id} className="flex flex-col gap-1 text-[length:14px] font-medium">
              {field.label}
              {field.required ? " *" : ""}
              <select
                className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
                value={typeof values[field.id] === "string" ? String(values[field.id]) : ""}
                onChange={(event) => setValues((current) => ({ ...current, [field.id]: event.target.value }))}
                required={field.required}
              >
                <option value="">Vyberte…</option>
                {field.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          );
        }
        return (
          <label key={field.id} className="flex flex-col gap-1 text-[length:14px] font-medium">
            {field.label}
            {field.required ? " *" : ""}
            <Input
              value={typeof values[field.id] === "string" ? String(values[field.id]) : ""}
              onChange={(event) => setValues((current) => ({ ...current, [field.id]: event.target.value }))}
              required={field.required}
            />
          </label>
        );
      })}
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Odesílám…" : "Odeslat"}
      </Button>
    </form>
  );
}
