"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { ratingBounds, semanticSteps, type FormFieldDefinition } from "@/features/forms/form-schema";

type FillValue = string | boolean | number | string[] | Record<string, number>;

function ScaleButtons({
  min,
  max,
  value,
  stars,
  onChange,
  name,
}: {
  min: number;
  max: number;
  value: number | null;
  stars: boolean;
  onChange: (value: number) => void;
  name: string;
}) {
  const items = [];
  for (let current = min; current <= max; current += 1) {
    items.push(current);
  }
  return (
    <div className="flex flex-wrap justify-center gap-1" role="radiogroup" aria-label={name}>
      {items.map((item) => {
        const selected = value === item;
        return (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${name}: ${item}`}
            className={`inline-flex h-8 min-w-8 items-center justify-center rounded-[var(--radius)] border px-2 text-[length:13px] font-semibold ${
              selected
                ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-[var(--brand-primary-foreground)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)]"
            }`}
            onClick={() => onChange(item)}
          >
            {stars ? "★" : item}
          </button>
        );
      })}
    </div>
  );
}

export function FormFill({
  slug,
  fields,
  confirmationMessage,
  alreadySubmitted,
  anonymous,
}: {
  slug: string;
  fields: FormFieldDefinition[];
  confirmationMessage: string;
  alreadySubmitted: boolean;
  anonymous: boolean;
}) {
  const [values, setValues] = useState<Record<string, FillValue>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(alreadySubmitted);
  const [pending, setPending] = useState(false);
  const [thanks, setThanks] = useState(confirmationMessage);

  async function submit() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/forms/${slug}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload: values }),
      });
      const body = (await response.json()) as {
        data?: { confirmationMessage?: string };
        error?: { message: string };
      };
      if (!response.ok) {
        setError(body.error?.message ?? "Formulář se nepodařilo odeslat.");
        return;
      }
      setThanks(body.data?.confirmationMessage ?? confirmationMessage);
      setDone(true);
    } finally {
      setPending(false);
    }
  }

  if (alreadySubmitted && done) {
    return <p className="text-[length:16px] text-[var(--text-primary)]">Tento formulář jste už odeslali.</p>;
  }

  if (done) {
    return <p className="text-[length:16px] text-[var(--status-success)]">{thanks}</p>;
  }

  return (
    <form
      className="flex max-w-[var(--article-max)] flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {anonymous ? (
        <p className="text-[length:14px] text-[var(--text-muted)]">Odpovědi se zpracují anonymně.</p>
      ) : null}
      {fields.map((field) => {
        const requiredMark = field.required ? " *" : "";
        if (field.type === "checkbox") {
          return (
            <label key={field.id} className="flex items-center gap-2 text-[length:14px]">
              <Checkbox
                checked={values[field.id] === true}
                onChange={(event) => setValues((current) => ({ ...current, [field.id]: event.target.checked }))}
              />
              {field.label}
              {requiredMark}
            </label>
          );
        }
        if (field.type === "textarea") {
          return (
            <label key={field.id} className="flex flex-col gap-1 text-[length:14px] font-medium">
              {field.label}
              {requiredMark}
              <Textarea
                value={typeof values[field.id] === "string" ? String(values[field.id]) : ""}
                onChange={(event) => setValues((current) => ({ ...current, [field.id]: event.target.value }))}
                required={field.required}
              />
            </label>
          );
        }
        if (field.type === "select") {
          return (
            <label key={field.id} className="flex flex-col gap-1 text-[length:14px] font-medium">
              {field.label}
              {requiredMark}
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
        if (field.type === "radio") {
          return (
            <fieldset key={field.id} className="flex flex-col gap-2">
              <legend className="text-[length:14px] font-medium">
                {field.label}
                {requiredMark}
              </legend>
              {field.options.map((option) => (
                <label key={option} className="flex items-center gap-2 text-[length:14px]">
                  <input
                    type="radio"
                    name={field.id}
                    checked={values[field.id] === option}
                    onChange={() => setValues((current) => ({ ...current, [field.id]: option }))}
                    required={field.required}
                  />
                  {option}
                </label>
              ))}
            </fieldset>
          );
        }
        if (field.type === "checkbox_group") {
          const selected = Array.isArray(values[field.id]) ? (values[field.id] as string[]) : [];
          return (
            <fieldset key={field.id} className="flex flex-col gap-2">
              <legend className="text-[length:14px] font-medium">
                {field.label}
                {requiredMark}
              </legend>
              {field.options.map((option) => (
                <label key={option} className="flex items-center gap-2 text-[length:14px]">
                  <Checkbox
                    checked={selected.includes(option)}
                    onChange={(event) =>
                      setValues((current) => {
                        const next = event.target.checked
                          ? [...selected, option]
                          : selected.filter((item) => item !== option);
                        return { ...current, [field.id]: next };
                      })
                    }
                  />
                  {option}
                </label>
              ))}
            </fieldset>
          );
        }
        if (field.type === "rating_scale") {
          const { min, max } = ratingBounds(field);
          const current = typeof values[field.id] === "number" ? (values[field.id] as number) : null;
          return (
            <fieldset key={field.id} className="flex min-w-0 flex-col gap-2">
              <legend className="text-[length:14px] font-medium">
                {field.label}
                {requiredMark}
              </legend>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[length:13px] text-[var(--text-muted)]">{field.leftLabel}</p>
                <ScaleButtons
                  min={min}
                  max={max}
                  value={current}
                  stars={field.displayStyle === "stars"}
                  name={field.label}
                  onChange={(value) => setValues((state) => ({ ...state, [field.id]: value }))}
                />
                <p className="text-[length:13px] text-[var(--text-muted)] sm:text-right">{field.rightLabel}</p>
              </div>
            </fieldset>
          );
        }
        if (field.type === "semantic_differential") {
          const steps = semanticSteps(field);
          const answers =
            values[field.id] && typeof values[field.id] === "object" && !Array.isArray(values[field.id])
              ? (values[field.id] as Record<string, number>)
              : {};
          return (
            <fieldset key={field.id} className="flex min-w-0 flex-col gap-3">
              <legend className="text-[length:14px] font-medium">
                {field.label}
                {requiredMark}
              </legend>
              {(field.pairs ?? []).map((pair) => (
                <div
                  key={pair.id}
                  className="grid min-w-0 gap-2 rounded-[var(--radius)] border border-[var(--border)] p-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-center"
                >
                  <p className="min-w-0 break-words text-[length:13px] font-medium">{pair.leftLabel}</p>
                  <ScaleButtons
                    min={1}
                    max={steps}
                    value={typeof answers[pair.id] === "number" ? answers[pair.id]! : null}
                    stars={false}
                    name={`${pair.leftLabel} až ${pair.rightLabel}`}
                    onChange={(value) =>
                      setValues((state) => ({
                        ...state,
                        [field.id]: { ...answers, [pair.id]: value },
                      }))
                    }
                  />
                  <p className="min-w-0 break-words text-[length:13px] font-medium md:text-right">{pair.rightLabel}</p>
                </div>
              ))}
            </fieldset>
          );
        }
        const inputType = field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "email" ? "email" : "text";
        return (
          <label key={field.id} className="flex flex-col gap-1 text-[length:14px] font-medium">
            {field.label}
            {requiredMark}
            <Input
              type={inputType}
              value={typeof values[field.id] === "string" || typeof values[field.id] === "number" ? String(values[field.id]) : ""}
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
