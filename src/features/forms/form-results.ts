import { prisma } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { formatPragueDateTime } from "@/lib/prague-time";
import { formatDirectoryName } from "@/lib/people-directory";
import { writeAuditLog } from "@/lib/audit";
import type { CurrentUser } from "@/lib/current-user";
import { isUuid } from "@/lib/uuid";
import { emptyFormBody, parseFormBody } from "@/lib/blocknote-content";
import {
  FORM_WORKFLOW_STATUSES,
  FORM_WORKFLOW_STATUS_LABELS,
  formatPayloadValue,
  parseWorkflowConfig,
  ratingBounds,
  semanticSteps,
  type FormFieldDefinition,
  type FormWorkflowStatus,
} from "@/features/forms/form-schema";
import { canManageFormResponses, canViewFormResponses } from "@/features/forms/form-service";

export type FormRespondentView = {
  label: string;
  email: string | null;
};

export type FormSubmissionView = {
  id: string;
  createdAt: string;
  workflowStatus: FormWorkflowStatus;
  assignedToId: string | null;
  assignedToName: string | null;
  internalNote: string | null;
  respondent: FormRespondentView;
  payload: Record<string, unknown>;
};

export type RatingStat = {
  fieldId: string;
  label: string;
  average: number | null;
  counts: Array<{ value: number; count: number }>;
};

export type SemanticStat = {
  fieldId: string;
  label: string;
  steps: number;
  pairs: Array<{ id: string; leftLabel: string; rightLabel: string; average: number | null }>;
};

export type ChoiceStat = {
  fieldId: string;
  label: string;
  options: Array<{ option: string; count: number; percent: number }>;
};

export type FormResultsSummary = {
  formId: string;
  title: string;
  total: number;
  anonymous: boolean;
  ratings: RatingStat[];
  semantics: SemanticStat[];
  choices: ChoiceStat[];
};

function respondentView(
  anonymous: boolean,
  user: { name: string; email: string; lastName: string | null; firstName: string | null },
): FormRespondentView {
  if (anonymous) {
    return { label: "Anonymní respondent", email: null };
  }
  return { label: formatDirectoryName(user), email: user.email };
}

function payloadRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

function average(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100;
}

export function buildFormStats(fields: FormFieldDefinition[], payloads: Array<Record<string, unknown>>): Omit<FormResultsSummary, "formId" | "title" | "anonymous"> {
  const ratings: RatingStat[] = [];
  const semantics: SemanticStat[] = [];
  const choices: ChoiceStat[] = [];

  for (const field of fields) {
    if (field.type === "rating_scale") {
      const { min, max } = ratingBounds(field);
      const values = payloads
        .map((payload) => payload[field.id])
        .filter((value): value is number => typeof value === "number");
      const counts = [];
      for (let value = min; value <= max; value += 1) {
        counts.push({ value, count: values.filter((item) => item === value).length });
      }
      ratings.push({ fieldId: field.id, label: field.label, average: average(values), counts });
    }
    if (field.type === "semantic_differential") {
      const steps = semanticSteps(field);
      semantics.push({
        fieldId: field.id,
        label: field.label,
        steps,
        pairs: (field.pairs ?? []).map((pair) => {
          const values = payloads
            .map((payload) => {
              const record = payload[field.id];
              if (!record || typeof record !== "object" || Array.isArray(record)) {
                return null;
              }
              const raw = (record as Record<string, unknown>)[pair.id];
              return typeof raw === "number" ? raw : null;
            })
            .filter((value): value is number => value != null);
          return { id: pair.id, leftLabel: pair.leftLabel, rightLabel: pair.rightLabel, average: average(values) };
        }),
      });
    }
    if (field.type === "radio" || field.type === "select" || field.type === "checkbox_group") {
      const total = payloads.length;
      choices.push({
        fieldId: field.id,
        label: field.label,
        options: field.options.map((option) => {
          const count = payloads.filter((payload) => {
            const value = payload[field.id];
            if (field.type === "checkbox_group") {
              return Array.isArray(value) && value.includes(option);
            }
            return value === option;
          }).length;
          return { option, count, percent: total === 0 ? 0 : Math.round((count / total) * 100) };
        }),
      });
    }
  }

  return { total: payloads.length, ratings, semantics, choices };
}

async function loadManagedFormForResults(user: CurrentUser, formId: string, mode: "view" | "manage" = "view") {
  if (!isUuid(formId)) {
    return { ok: false as const, issue: "not_found" as const };
  }
  const form = await prisma.formDefinition.findFirst({ where: { id: formId, deletedAt: null } });
  if (!form) {
    return { ok: false as const, issue: "not_found" as const };
  }
  const allowed = mode === "manage" ? canManageFormResponses(user) : canViewFormResponses(user, form);
  if (!allowed) {
    return { ok: false as const, issue: "forbidden" as const };
  }
  return { ok: true as const, form };
}

export async function loadFormResults(user: CurrentUser, formId: string) {
  const loaded = await loadManagedFormForResults(user, formId);
  if (!loaded.ok) {
    return loaded;
  }
  const workflow = parseWorkflowConfig(loaded.form.workflowConfig);
  const body = parseFormBody(loaded.form.body) ?? emptyFormBody();
  const submissions = await prisma.formSubmission.findMany({
    where: { formId: loaded.form.id },
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { name: true, email: true, lastName: true, firstName: true } },
      assignedTo: { select: { id: true, name: true, lastName: true, firstName: true } },
    },
  });
  const views: FormSubmissionView[] = submissions.map((submission) => ({
    id: submission.id,
    createdAt: submission.createdAt.toISOString(),
    workflowStatus: submission.workflowStatus,
    assignedToId: submission.assignedToId,
    assignedToName: submission.assignedTo ? formatDirectoryName(submission.assignedTo) : null,
    internalNote: submission.internalNote,
    respondent: respondentView(workflow.isAnonymous, submission.user),
    payload: payloadRecord(submission.payload),
  }));
  const stats = buildFormStats(
    body.fields,
    submissions.map((submission) => payloadRecord(submission.payload)),
  );
  return {
    ok: true as const,
    form: loaded.form,
    fields: body.fields,
    workflow,
    summary: {
      formId: loaded.form.id,
      title: loaded.form.title,
      anonymous: workflow.isAnonymous,
      ...stats,
    } satisfies FormResultsSummary,
    submissions: views,
  };
}

export async function updateFormSubmissionWorkflow(input: {
  user: CurrentUser;
  formId: string;
  submissionId: string;
  workflowStatus?: FormWorkflowStatus;
  assignedToId?: string | null;
  internalNote?: string | null;
}) {
  const loaded = await loadManagedFormForResults(input.user, input.formId, "manage");
  if (!loaded.ok) {
    return loaded;
  }
  if (!isUuid(input.submissionId)) {
    return { ok: false as const, issue: "not_found" as const };
  }
  const submission = await prisma.formSubmission.findFirst({
    where: { id: input.submissionId, formId: loaded.form.id },
  });
  if (!submission) {
    return { ok: false as const, issue: "not_found" as const };
  }
  if (input.workflowStatus && !FORM_WORKFLOW_STATUSES.includes(input.workflowStatus)) {
    return { ok: false as const, issue: "invalid_status" as const };
  }
  if (input.assignedToId) {
    if (!isUuid(input.assignedToId)) {
      return { ok: false as const, issue: "invalid_assignee" as const };
    }
    const assignee = await prisma.user.findFirst({ where: { id: input.assignedToId, isActive: true } });
    if (!assignee) {
      return { ok: false as const, issue: "invalid_assignee" as const };
    }
  }

  const updated = await prisma.formSubmission.update({
    where: { id: submission.id },
    data: {
      workflowStatus: input.workflowStatus ?? submission.workflowStatus,
      assignedToId: input.assignedToId === undefined ? submission.assignedToId : input.assignedToId,
      internalNote: input.internalNote === undefined ? submission.internalNote : input.internalNote,
    },
  });
  await writeAuditLog({
    actorId: input.user.id,
    action: "FORM_SUBMISSION_WORKFLOW",
    entityType: "FormSubmission",
    entityId: updated.id,
    payload: {
      formId: loaded.form.id,
      workflowStatus: updated.workflowStatus,
      assignedToId: updated.assignedToId,
    },
  });
  return { ok: true as const, submission: updated };
}

export async function buildFormSubmissionsCsv(user: CurrentUser, formId: string) {
  const loaded = await loadFormResults(user, formId);
  if (!loaded.ok) {
    return loaded;
  }
  const headers = [
    "Odesláno",
    "Respondent",
    "E-mail",
    "Stav",
    "Řešitel",
    ...loaded.fields.map((field) => field.label),
  ];
  const rows = loaded.submissions.map((submission) => [
    formatPragueDateTime(new Date(submission.createdAt)),
    submission.respondent.label,
    submission.respondent.email ?? "",
    FORM_WORKFLOW_STATUS_LABELS[submission.workflowStatus],
    submission.assignedToName ?? "",
    ...loaded.fields.map((field) => formatPayloadValue(field, submission.payload[field.id])),
  ]);
  await writeAuditLog({
    actorId: user.id,
    action: "FORM_SUBMISSION_EXPORT",
    entityType: "FormDefinition",
    entityId: loaded.form.id,
    payload: { anonymous: loaded.workflow.isAnonymous, count: loaded.submissions.length },
  });
  return { ok: true as const, csv: toCsv(headers, rows), slug: loaded.form.slug };
}

export async function listAssignableUsers() {
  const users = await prisma.user.findMany({
    where: { isActive: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { name: "asc" }],
    select: { id: true, name: true, lastName: true, firstName: true, email: true },
  });
  return users.map((user) => ({
    id: user.id,
    name: formatDirectoryName(user),
    email: user.email,
  }));
}
