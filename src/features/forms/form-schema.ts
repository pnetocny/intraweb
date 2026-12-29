import { z } from "zod";

export const FORM_FIELD_TYPES = [
  "text",
  "textarea",
  "number",
  "date",
  "email",
  "checkbox",
  "radio",
  "checkbox_group",
  "select",
  "rating_scale",
  "semantic_differential",
] as const;

export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export const FORM_FIELD_TYPE_LABELS: Record<FormFieldType, string> = {
  text: "Krátký text",
  textarea: "Dlouhý text",
  number: "Číslo",
  date: "Datum",
  email: "E-mail",
  checkbox: "Ano / ne",
  radio: "Jedna možnost",
  checkbox_group: "Více možností",
  select: "Rozbalovací seznam",
  rating_scale: "Bodová škála",
  semantic_differential: "Sémantický diferenciál",
};

export const CHOICE_FIELD_TYPES: FormFieldType[] = ["radio", "checkbox_group", "select"];

export const FORM_WORKFLOW_STATUSES = ["NEW", "IN_PROGRESS", "RESOLVED", "REJECTED"] as const;
export type FormWorkflowStatus = (typeof FORM_WORKFLOW_STATUSES)[number];

export const FORM_WORKFLOW_STATUS_LABELS: Record<FormWorkflowStatus, string> = {
  NEW: "Nové",
  IN_PROGRESS: "V řešení",
  RESOLVED: "Vyřízeno",
  REJECTED: "Zamítnuto",
};

const semanticPairSchema = z.object({
  id: z.string().trim().min(1).max(80),
  leftLabel: z.string().trim().min(1).max(80),
  rightLabel: z.string().trim().min(1).max(80),
});

export const formFieldSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    type: z.enum(FORM_FIELD_TYPES),
    label: z.string().trim().min(1).max(200),
    required: z.boolean().default(false),
    options: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
    min: z.number().int().min(0).max(10).optional(),
    max: z.union([z.literal(5), z.literal(7), z.literal(10)]).optional(),
    leftLabel: z.string().trim().max(80).optional(),
    rightLabel: z.string().trim().max(80).optional(),
    displayStyle: z.enum(["numbers", "stars"]).optional(),
    steps: z.union([z.literal(5), z.literal(7)]).optional(),
    pairs: z.array(semanticPairSchema).max(20).optional(),
  })
  .superRefine((field, ctx) => {
    if (CHOICE_FIELD_TYPES.includes(field.type) && field.options.length < 1) {
      ctx.addIssue({ code: "custom", message: "choice_options_required", path: ["options"] });
    }
    if (field.type === "rating_scale") {
      const min = field.min ?? 1;
      const max = field.max ?? 5;
      if (min >= max) {
        ctx.addIssue({ code: "custom", message: "rating_range_invalid", path: ["max"] });
      }
    }
    if (field.type === "semantic_differential") {
      if (field.steps !== 5 && field.steps !== 7) {
        ctx.addIssue({ code: "custom", message: "semantic_steps_invalid", path: ["steps"] });
      }
      if (!field.pairs || field.pairs.length < 1) {
        ctx.addIssue({ code: "custom", message: "semantic_pairs_required", path: ["pairs"] });
      }
    }
  });

export const formFieldsSchema = z.array(formFieldSchema).max(40);

export const formWorkflowConfigSchema = z.object({
  isAnonymous: z.boolean(),
  allowMultipleSubmissions: z.boolean(),
  confirmationMessage: z.string().trim().min(1).max(500),
  notifyUserIds: z.array(z.string().uuid()).max(30),
  notifySlack: z.boolean(),
});

export type FormFieldDefinition = z.infer<typeof formFieldSchema>;
export type FormWorkflowConfig = z.infer<typeof formWorkflowConfigSchema>;
export type SemanticPair = z.infer<typeof semanticPairSchema>;

export const DEFAULT_WORKFLOW_CONFIG: FormWorkflowConfig = {
  isAnonymous: false,
  allowMultipleSubmissions: true,
  confirmationMessage: "Formulář byl odeslán.",
  notifyUserIds: [],
  notifySlack: false,
};

export function parseFormFields(value: unknown): FormFieldDefinition[] | null {
  const parsed = formFieldsSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function parseWorkflowConfig(value: unknown): FormWorkflowConfig {
  const parsed = formWorkflowConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_WORKFLOW_CONFIG;
}

export function ratingBounds(field: FormFieldDefinition): { min: number; max: number } {
  return { min: field.min ?? 1, max: field.max ?? 5 };
}

export function semanticSteps(field: FormFieldDefinition): 5 | 7 {
  return field.steps === 7 ? 7 : 5;
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function validateSubmissionPayload(
  fields: FormFieldDefinition[],
  payload: Record<string, unknown>,
): { ok: true; payload: Record<string, unknown> } | { ok: false; field: string; issue: string } {
  const normalized: Record<string, unknown> = {};
  for (const field of fields) {
    const value = payload[field.id];
    if (field.type === "checkbox") {
      const checked = value === true;
      if (field.required && !checked) {
        return { ok: false, field: field.id, issue: "required_field" };
      }
      normalized[field.id] = checked;
      continue;
    }
    if (field.type === "checkbox_group") {
      const selected = Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
      if (field.required && selected.length === 0) {
        return { ok: false, field: field.id, issue: "required_field" };
      }
      if (selected.some((item) => !field.options.includes(item))) {
        return { ok: false, field: field.id, issue: "invalid_option" };
      }
      normalized[field.id] = selected;
      continue;
    }
    if (field.type === "rating_scale") {
      const { min, max } = ratingBounds(field);
      const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
      if (!Number.isInteger(numeric)) {
        if (field.required) {
          return { ok: false, field: field.id, issue: "required_field" };
        }
        continue;
      }
      if (numeric < min || numeric > max) {
        return { ok: false, field: field.id, issue: "rating_out_of_range" };
      }
      normalized[field.id] = numeric;
      continue;
    }
    if (field.type === "semantic_differential") {
      const steps = semanticSteps(field);
      const pairs = field.pairs ?? [];
      const record = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
      const answers: Record<string, number> = {};
      for (const pair of pairs) {
        const raw = record[pair.id];
        const numeric = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
        if (!Number.isInteger(numeric)) {
          if (field.required) {
            return { ok: false, field: field.id, issue: "required_field" };
          }
          continue;
        }
        if (numeric < 1 || numeric > steps) {
          return { ok: false, field: field.id, issue: "semantic_out_of_range" };
        }
        answers[pair.id] = numeric;
      }
      if (field.required && Object.keys(answers).length !== pairs.length) {
        return { ok: false, field: field.id, issue: "required_field" };
      }
      normalized[field.id] = answers;
      continue;
    }

    const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
    if (field.required && !text) {
      return { ok: false, field: field.id, issue: "required_field" };
    }
    if (!text) {
      continue;
    }
    if ((field.type === "radio" || field.type === "select") && !field.options.includes(text)) {
      return { ok: false, field: field.id, issue: "invalid_option" };
    }
    if (field.type === "email" && !isEmail(text)) {
      return { ok: false, field: field.id, issue: "invalid_email" };
    }
    if (field.type === "date" && !isIsoDate(text)) {
      return { ok: false, field: field.id, issue: "invalid_date" };
    }
    if (field.type === "number" && !Number.isFinite(Number(text))) {
      return { ok: false, field: field.id, issue: "invalid_number" };
    }
    normalized[field.id] = field.type === "number" ? Number(text) : text;
  }
  return { ok: true, payload: normalized };
}

export function formatPayloadValue(field: FormFieldDefinition, value: unknown): string {
  if (value == null) {
    return "";
  }
  if (field.type === "checkbox") {
    return value === true ? "Ano" : "Ne";
  }
  if (field.type === "checkbox_group" && Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string").join(", ");
  }
  if (field.type === "semantic_differential" && value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    return (field.pairs ?? [])
      .map((pair) => `${pair.leftLabel} ↔ ${pair.rightLabel}: ${String(record[pair.id] ?? "")}`)
      .join(" | ");
  }
  return String(value);
}

export function newFieldId(prefix = "pole"): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function createEmptyField(type: FormFieldType = "text"): FormFieldDefinition {
  const base: FormFieldDefinition = {
    id: newFieldId(),
    type,
    label: FORM_FIELD_TYPE_LABELS[type],
    required: false,
    options: CHOICE_FIELD_TYPES.includes(type) ? ["Možnost 1"] : [],
  };
  if (type === "rating_scale") {
    return {
      ...base,
      min: 1,
      max: 5,
      leftLabel: "Rozhodně nesouhlasím",
      rightLabel: "Rozhodně souhlasím",
      displayStyle: "numbers",
    };
  }
  if (type === "semantic_differential") {
    return {
      ...base,
      steps: 5,
      pairs: [{ id: newFieldId("par"), leftLabel: "Přehledné", rightLabel: "Nepřehledné" }],
    };
  }
  return base;
}
