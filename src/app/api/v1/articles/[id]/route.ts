import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { getManagedArticle, getReaderArticleBySlug, softDeleteArticle, updateArticle } from "@/features/news/article-service";
import { parseCoverMediaId } from "@/features/dashboard/article-cover";
import { prisma } from "@/lib/db";
import { canMarkMandatoryArticle, hasEditorPermission } from "@/lib/permissions";
import { isUuid } from "@/lib/uuid";
import { revalidateManageSurfaces } from "@/lib/revalidate-portal";

function stringArray(value: unknown): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const { id } = await context.params;
  const url = new URL(req.url);
  if (url.searchParams.get("view") === "adminPreview") {
    const permission = requireEditorAction(user, "news", "canView");
    if (isErrorResponse(permission)) {
      return permission;
    }
    const article = await getManagedArticle(user, id);
    if (!article) {
      return apiError("NOT_FOUND");
    }
    return apiSuccess({ data: article }, { cacheControl: NO_STORE_CACHE });
  }

  const byId = isUuid(id)
    ? await prisma.article.findFirst({ where: { id, deletedAt: null }, select: { slug: true } })
    : null;
  const slug = byId?.slug ?? id;
  const article = await getReaderArticleBySlug(user, slug);
  if (!article) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({ data: article }, { cacheControl: NO_STORE_CACHE });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const permission = requireEditorAction(user, "news", "canEdit");
  if (isErrorResponse(permission)) {
    return permission;
  }

  const { id } = await context.params;
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }

  if (body.status === "PUBLISHED") {
    if (user.role !== "ADMIN" && !hasEditorPermission(user, "news", "canPublish")) {
      return apiError("FORBIDDEN");
    }
  }
  if (typeof body.isMandatory === "boolean" || body.requireNewConfirmation === true) {
    if (!canMarkMandatoryArticle(user)) {
      return apiError("FORBIDDEN");
    }
  }

  const rawCover = body.coverMediaId !== undefined ? body.coverMediaId : body.coverPath;
  let coverMediaId: string | null | undefined;
  if (rawCover !== undefined) {
    const parsedCover = parseCoverMediaId(rawCover);
    if (!parsedCover.ok) {
      return apiError("VALIDATION_ERROR", {
        details: [{ field: "coverMediaId", issue: "invalid_media" }],
      });
    }
    coverMediaId = parsedCover.mediaId;
  }

  let coverVideoMediaId: string | null | undefined;
  if (body.coverVideoMediaId !== undefined) {
    const parsedVideo = parseCoverMediaId(body.coverVideoMediaId);
    if (!parsedVideo.ok) {
      return apiError("VALIDATION_ERROR", {
        details: [{ field: "coverVideoMediaId", issue: "invalid_media" }],
      });
    }
    coverVideoMediaId = parsedVideo.mediaId;
  }

  const categoryId =
    body.categoryId === undefined
      ? undefined
      : body.categoryId === null
        ? null
        : typeof body.categoryId === "string"
          ? body.categoryId
          : "__invalid__";
  if (categoryId === "__invalid__") {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "categoryId", issue: "invalid_category" }],
    });
  }

  const updated = await updateArticle({
    user,
    id,
    title: typeof body.title === "string" ? body.title : undefined,
    perex: typeof body.perex === "string" ? body.perex : undefined,
    body: body.body,
    categoryId,
    tags: stringArray(body.tags),
    groupIds: stringArray(body.groupIds),
    isMandatory: typeof body.isMandatory === "boolean" ? body.isMandatory : undefined,
    coverMediaId,
    coverVideoMediaId,
    status: body.status === "DRAFT" || body.status === "PUBLISHED" || body.status === "ARCHIVED" ? body.status : undefined,
    requireNewConfirmation: body.requireNewConfirmation === true,
  });

  if (!updated.ok) {
    if (updated.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    if (updated.issue === "invalid_category") {
      return apiError("VALIDATION_ERROR", {
        message: "Vyberte platnou kategorii nebo možnost Bez kategorie.",
        details: [{ field: "categoryId", issue: "invalid_category" }],
      });
    }
    if (updated.issue === "max_tags") {
      return apiError("VALIDATION_ERROR", { details: [{ field: "tags", issue: "max_tags" }] });
    }
    return apiError("VALIDATION_ERROR", { details: [{ field: "body", issue: updated.issue }] });
  }

  revalidateManageSurfaces();
  return apiSuccess({ data: updated.article }, { cacheControl: NO_STORE_CACHE });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const permission = requireEditorAction(user, "news", "canDelete");
  if (isErrorResponse(permission)) {
    return permission;
  }
  const { id } = await context.params;
  const deleted = await softDeleteArticle(user, id);
  if (!deleted) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({ data: { id } }, { cacheControl: NO_STORE_CACHE });
}
