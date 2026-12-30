import { prisma } from "@/lib/db";
import { loadAudienceMap, replaceAudience } from "@/lib/audience";
import { emptyFormBody, parseFormBody, validateBlockNoteContent, type FormBody } from "@/lib/blocknote-content";
import { validateAndAttachBodyMedia } from "@/features/media/media-service";
import { canPreviewContent, canReadPublishedContent, filterReaderContent } from "@/lib/content-access";
import { isModuleEnabled } from "@/lib/modules";
import { slugifyTitle } from "@/lib/slug";
import type { CurrentUser } from "@/lib/current-user";
import type { Prisma } from "@/generated/prisma/client";
import { isUuid } from "@/lib/uuid";
import { hasEditorPermission } from "@/lib/permissions";
import {
  DEFAULT_WORKFLOW_CONFIG,
  formWorkflowConfigSchema,
  parseFormFields,
  parseWorkflowConfig,
  validateSubmissionPayload,
  type FormWorkflowConfig,
} from "@/features/forms/form-schema";
import { notifyFormSubmissionSafe } from "@/lib/adapters/slack";
import { lifecycleDatesForStatus } from "@/lib/content-lifecycle";

export function canViewFormResponses(user: CurrentUser, form: { authorId: string }): boolean {
  if (!user.isActive) {
    return false;
  }
  if (user.role === "ADMIN") {
    return true;
  }
  if (user.role !== "EDITOR") {
    return false;
  }
  if (form.authorId === user.id) {
    return true;
  }
  return hasEditorPermission(user, "forms", "canView") || hasEditorPermission(user, "forms", "canManage");
}

export function canManageFormResponses(user: CurrentUser): boolean {
  if (!user.isActive) {
    return false;
  }
  if (user.role === "ADMIN") {
    return true;
  }
  if (user.role !== "EDITOR") {
    return false;
  }
  return hasEditorPermission(user, "forms", "canManage");
}

export async function listReaderForms(user: CurrentUser) {
  if (!(await isModuleEnabled("documents"))) {
    return [];
  }
  const forms = await prisma.formDefinition.findMany({
    where: { deletedAt: null, status: "PUBLISHED" },
    orderBy: { title: "asc" },
  });
  const audiences = await loadAudienceMap(
    "FORM",
    forms.map((form) => form.id),
  );
  return filterReaderContent({
    user,
    items: forms,
    audiences,
    moduleEnabled: true,
    moduleKey: "documents",
  });
}

export async function getReaderFormBySlug(user: CurrentUser, slug: string) {
  if (!(await isModuleEnabled("documents"))) {
    return null;
  }
  const form = await prisma.formDefinition.findFirst({ where: { slug, deletedAt: null } });
  if (!form) {
    return null;
  }
  const audiences = await loadAudienceMap("FORM", [form.id]);
  if (
    !canReadPublishedContent({
      user,
      targetGroups: audiences.get(form.id) ?? [],
      moduleEnabled: true,
      status: form.status,
      moduleKey: "documents",
    })
  ) {
    return null;
  }
  return form;
}

export async function listManagedForms(user: CurrentUser, options?: { trash?: boolean }) {
  const forms = await prisma.formDefinition.findMany({
    where: options?.trash ? { deletedAt: { not: null } } : { deletedAt: null },
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { submissions: true } } },
  });
  const audiences = await loadAudienceMap(
    "FORM",
    forms.map((form) => form.id),
  );
  return forms.filter((form) =>
    canPreviewContent({
      user,
      targetGroups: audiences.get(form.id) ?? [],
      moduleEnabled: true,
      status: form.status,
      moduleKey: "forms",
    }),
  );
}

export async function getManagedForm(user: CurrentUser, id: string) {
  if (!isUuid(id)) {
    return null;
  }
  const form = await prisma.formDefinition.findFirst({
    where: { id, deletedAt: null },
    include: { _count: { select: { submissions: true } } },
  });
  if (!form) {
    return null;
  }
  const [audiences, audienceRows] = await Promise.all([
    loadAudienceMap("FORM", [form.id]),
    prisma.contentAudience.findMany({
      where: { entityType: "FORM", entityId: form.id },
      select: { groupId: true },
    }),
  ]);
  if (
    !canPreviewContent({
      user,
      targetGroups: audiences.get(form.id) ?? [],
      moduleEnabled: true,
      status: form.status,
      moduleKey: "forms",
    })
  ) {
    return null;
  }
  return { ...form, groupIds: audienceRows.map((row) => row.groupId) };
}

async function uniqueFormSlug(base: string, excludeId?: string): Promise<string> {
  let slug = slugifyTitle(base);
  let suffix = 2;
  while (true) {
    const existing = await prisma.formDefinition.findUnique({ where: { slug } });
    if (!existing || existing.id === excludeId) {
      return slug;
    }
    slug = `${slugifyTitle(base)}-${suffix}`;
    suffix += 1;
  }
}

function normalizeFormBody(value: unknown): FormBody | null {
  return parseFormBody(value);
}

function normalizeWorkflow(value: unknown): FormWorkflowConfig | null {
  if (value === undefined) {
    return DEFAULT_WORKFLOW_CONFIG;
  }
  const parsed = formWorkflowConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export async function createForm(input: {
  user: CurrentUser;
  title: string;
  body: unknown;
  groupIds: string[];
  workflowConfig?: unknown;
}) {
  const body = normalizeFormBody(input.body) ?? emptyFormBody();
  const fields = parseFormFields(body.fields);
  if (!fields) {
    return { ok: false as const, issue: "invalid_fields" };
  }
  const workflow = normalizeWorkflow(input.workflowConfig);
  if (!workflow) {
    return { ok: false as const, issue: "invalid_workflow" };
  }
  const validation = validateBlockNoteContent(body.blocks);
  if (!validation.ok) {
    return { ok: false as const, issue: validation.issue };
  }
  const form = await prisma.formDefinition.create({
    data: {
      title: input.title.trim(),
      slug: await uniqueFormSlug(input.title),
      body: { blocks: body.blocks, fields } as unknown as Prisma.InputJsonValue,
      workflowConfig: workflow as unknown as Prisma.InputJsonValue,
      authorId: input.user.id,
      status: "DRAFT",
    },
  });
  const mediaResult = await validateAndAttachBodyMedia({
    user: input.user,
    entityType: "FORM",
    entityId: form.id,
    body: body.blocks,
  });
  if (!mediaResult.ok) {
    await prisma.formDefinition.delete({ where: { id: form.id } });
    return { ok: false as const, issue: mediaResult.issue };
  }
  await replaceAudience("FORM", form.id, input.groupIds);
  return { ok: true as const, form };
}

export async function updateForm(input: {
  user: CurrentUser;
  id: string;
  title?: string;
  body?: unknown;
  groupIds?: string[];
  status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  workflowConfig?: unknown;
}) {
  if (!isUuid(input.id)) {
    return { ok: false as const, issue: "not_found" };
  }
  const form = await prisma.formDefinition.findFirst({ where: { id: input.id, deletedAt: null } });
  if (!form) {
    return { ok: false as const, issue: "not_found" };
  }
  const audiences = await loadAudienceMap("FORM", [form.id]);
  if (
    !canPreviewContent({
      user: input.user,
      targetGroups: audiences.get(form.id) ?? [],
      moduleEnabled: true,
      status: form.status,
      moduleKey: "forms",
    })
  ) {
    return { ok: false as const, issue: "not_found" };
  }

  let bodyJson: Prisma.InputJsonValue | undefined;
  if (input.body !== undefined) {
    const parsed = normalizeFormBody(input.body);
    if (!parsed) {
      return { ok: false as const, issue: "invalid_body" };
    }
    const fields = parseFormFields(parsed.fields);
    if (!fields) {
      return { ok: false as const, issue: "invalid_fields" };
    }
    const validation = validateBlockNoteContent(parsed.blocks);
    if (!validation.ok) {
      return { ok: false as const, issue: validation.issue };
    }
    const mediaResult = await validateAndAttachBodyMedia({
      user: input.user,
      entityType: "FORM",
      entityId: form.id,
      body: parsed.blocks,
    });
    if (!mediaResult.ok) {
      return { ok: false as const, issue: mediaResult.issue };
    }
    bodyJson = { blocks: parsed.blocks, fields } as unknown as Prisma.InputJsonValue;
  }

  let workflowJson: Prisma.InputJsonValue | undefined;
  if (input.workflowConfig !== undefined) {
    const workflow = normalizeWorkflow(input.workflowConfig);
    if (!workflow) {
      return { ok: false as const, issue: "invalid_workflow" };
    }
    workflowJson = workflow as unknown as Prisma.InputJsonValue;
  }

  const status = input.status ?? form.status;
  const dates = lifecycleDatesForStatus({
    nextStatus: status,
    previousStatus: form.status,
    publishedAt: form.publishedAt,
    archivedAt: form.archivedAt,
  });
  const updated = await prisma.formDefinition.update({
    where: { id: form.id },
    data: {
      title: input.title?.trim() ?? form.title,
      slug:
        input.title && input.title.trim() !== form.title
          ? await uniqueFormSlug(input.title, form.id)
          : form.slug,
      body: bodyJson ?? (form.body as Prisma.InputJsonValue),
      workflowConfig: workflowJson ?? (form.workflowConfig as Prisma.InputJsonValue),
      status,
      publishedAt: dates.publishedAt,
      archivedAt: dates.archivedAt,
    },
  });
  if (input.groupIds) {
    await replaceAudience("FORM", form.id, input.groupIds);
  }
  return { ok: true as const, form: updated };
}

async function notifyHandlers(input: {
  formId: string;
  formTitle: string;
  workflow: FormWorkflowConfig;
  actorId: string;
}) {
  const recipients = await prisma.user.findMany({
    where: {
      id: { in: input.workflow.notifyUserIds },
      isActive: true,
      inAppNotificationsEnabled: true,
    },
    select: { id: true },
  });
  if (recipients.length > 0) {
    await prisma.notification.createMany({
      data: recipients.map((recipient) => ({
        userId: recipient.id,
        type: "FORM_SUBMISSION",
        title: "Nová odpověď na formulář",
        body: `Formulář „${input.formTitle}“ má novou odpověď ke zpracování.`,
        href: `/sprava/formulare/${input.formId}/odpovedi`,
      })),
    });
  }
  if (input.workflow.notifySlack) {
    void notifyFormSubmissionSafe(
      {
        title: input.formTitle,
        url: `/sprava/formulare/${input.formId}/odpovedi`,
        anonymous: input.workflow.isAnonymous,
      },
      input.actorId,
      input.formId,
    );
  }
}

export async function submitForm(input: {
  user: CurrentUser;
  slug: string;
  payload: Record<string, unknown>;
}) {
  const form = await getReaderFormBySlug(input.user, input.slug);
  if (!form) {
    return { ok: false as const, issue: "not_found" };
  }
  const body = parseFormBody(form.body) ?? emptyFormBody();
  const validated = validateSubmissionPayload(body.fields, input.payload);
  if (!validated.ok) {
    return { ok: false as const, issue: validated.issue, field: validated.field };
  }
  const workflow = parseWorkflowConfig(form.workflowConfig);
  if (!workflow.allowMultipleSubmissions) {
    const existing = await prisma.formSubmission.findFirst({
      where: { formId: form.id, userId: input.user.id },
      select: { id: true },
    });
    if (existing) {
      return { ok: false as const, issue: "already_submitted" };
    }
  }

  const submission = await prisma.formSubmission.create({
    data: {
      formId: form.id,
      userId: input.user.id,
      payload: validated.payload as Prisma.InputJsonValue,
    },
  });
  await notifyHandlers({
    formId: form.id,
    formTitle: form.title,
    workflow,
    actorId: input.user.id,
  });
  return {
    ok: true as const,
    submission: { id: submission.id, createdAt: submission.createdAt },
    confirmationMessage: workflow.confirmationMessage,
  };
}

export async function userAlreadySubmitted(formId: string, userId: string): Promise<boolean> {
  const existing = await prisma.formSubmission.findFirst({
    where: { formId, userId },
    select: { id: true },
  });
  return Boolean(existing);
}
