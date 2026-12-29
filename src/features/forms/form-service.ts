import { prisma } from "@/lib/db";
import { loadAudienceMap, replaceAudience } from "@/lib/audience";
import {
  emptyFormBody,
  parseFormBody,
  validateBlockNoteContent,
  type FormBody,
} from "@/lib/blocknote-content";
import { validateAndAttachBodyMedia } from "@/features/media/media-service";
import { canPreviewContent, canReadPublishedContent, filterReaderContent } from "@/lib/content-access";
import { isModuleEnabled } from "@/lib/modules";
import { slugifyTitle } from "@/lib/slug";
import type { CurrentUser } from "@/lib/current-user";
import type { Prisma } from "@/generated/prisma/client";
import { isUuid } from "@/lib/uuid";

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
      moduleKey: "documents",
    }),
  );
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
  const parsed = parseFormBody(value);
  if (parsed) {
    return parsed;
  }
  return null;
}

export async function createForm(input: {
  user: CurrentUser;
  title: string;
  body: unknown;
  groupIds: string[];
}) {
  const body = normalizeFormBody(input.body) ?? emptyFormBody();
  const validation = validateBlockNoteContent(body.blocks);
  if (!validation.ok) {
    return { ok: false as const, issue: validation.issue };
  }
  const form = await prisma.formDefinition.create({
    data: {
      title: input.title.trim(),
      slug: await uniqueFormSlug(input.title),
      body: body as unknown as Prisma.InputJsonValue,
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
      moduleKey: "documents",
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
    bodyJson = parsed as unknown as Prisma.InputJsonValue;
  }

  const updated = await prisma.formDefinition.update({
    where: { id: form.id },
    data: {
      title: input.title?.trim() ?? form.title,
      slug:
        input.title && input.title.trim() !== form.title
          ? await uniqueFormSlug(input.title, form.id)
          : form.slug,
      body: bodyJson ?? (form.body as Prisma.InputJsonValue),
      status: input.status ?? form.status,
    },
  });
  if (input.groupIds) {
    await replaceAudience("FORM", form.id, input.groupIds);
  }
  return { ok: true as const, form: updated };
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
  for (const field of body.fields) {
    const value = input.payload[field.id];
    if (field.required) {
      if (field.type === "checkbox" && value !== true) {
        return { ok: false as const, issue: "required_field", field: field.id };
      }
      if (field.type !== "checkbox" && (typeof value !== "string" || !value.trim())) {
        return { ok: false as const, issue: "required_field", field: field.id };
      }
    }
    if (field.type === "select" && typeof value === "string" && value && !field.options.includes(value)) {
      return { ok: false as const, issue: "invalid_option", field: field.id };
    }
  }

  const submission = await prisma.formSubmission.create({
    data: {
      formId: form.id,
      userId: input.user.id,
      payload: input.payload as Prisma.InputJsonValue,
    },
  });
  return { ok: true as const, submission };
}
