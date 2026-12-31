import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { revalidatePageSurfaces } from "@/lib/revalidate-portal";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { hasEditorPermission } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { getReaderPageBySlug, trashPageWithChildren, updatePage } from "@/features/pages/page-service";
import { isUuid } from "@/lib/uuid";

function stringArray(value: unknown): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function parentIdFromBody(value: unknown): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === "") {
    return null;
  }
  return typeof value === "string" ? value : undefined;
}

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const { id } = await context.params;
  const page = await prisma.page.findFirst({
    where: isUuid(id) ? { OR: [{ id }, { slug: id }], deletedAt: null } : { slug: id, deletedAt: null },
  });
  if (!page) {
    return apiError("NOT_FOUND");
  }
  const visible = await getReaderPageBySlug(user, page.slug);
  if (!visible) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({ data: visible }, { cacheControl: NO_STORE_CACHE });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const permission = requireEditorAction(user, "pages", "canEdit");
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
  if (body.status === "PUBLISHED" && user.role !== "ADMIN" && !hasEditorPermission(user, "pages", "canPublish")) {
    return apiError("FORBIDDEN");
  }
  const updated = await updatePage({
    user,
    id,
    title: typeof body.title === "string" ? body.title : undefined,
    body: body.body,
    groupIds: stringArray(body.groupIds),
    status: body.status === "DRAFT" || body.status === "PUBLISHED" || body.status === "ARCHIVED" ? body.status : undefined,
    parentId: parentIdFromBody(body.parentId),
    sortOrder: body.sortOrder,
    isHub: typeof body.isHub === "boolean" ? body.isHub : undefined,
    heroMediaId: parentIdFromBody(body.heroMediaId),
    heroHeightPx: body.heroHeightPx,
    heroPosition: body.heroPosition,
    heroAlt: body.heroAlt,
    heroTitle: body.heroTitle,
    heroSubtitle: body.heroSubtitle,
  });
  if (!updated.ok) {
    if (updated.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    const field =
      updated.issue === "invalid_sort_order"
        ? "sortOrder"
        : updated.issue === "invalid_hero_height"
          ? "heroHeightPx"
          : updated.issue === "invalid_hero_position"
            ? "heroPosition"
            : updated.issue === "invalid_media" || updated.issue === "forbidden_media"
              ? "heroMediaId"
              : "page";
    const message =
      updated.issue === "invalid_sort_order"
        ? "Pořadí musí být celé číslo od 1 do 9999 (záporné hodnoty ani nula nejsou povoleny)."
        : updated.issue === "invalid_hero_height"
          ? "Výška hero banneru musí být celé číslo od 120 do 420 px."
          : updated.issue === "invalid_hero_position"
            ? "Pozice výřezu musí být top, center nebo bottom."
            : updated.issue === "invalid_media" || updated.issue === "forbidden_media"
              ? "Vybraný obrázek hero banneru není platný nebo k němu nemáte oprávnění."
              : undefined;
    return apiError("VALIDATION_ERROR", {
      details: [{ field, issue: updated.issue }],
      message,
    });
  }
  revalidatePageSurfaces();
  return apiSuccess({ data: updated.page }, { cacheControl: NO_STORE_CACHE });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const permission = requireEditorAction(user, "pages", "canDelete");
  if (isErrorResponse(permission)) {
    return permission;
  }
  const { id } = await context.params;
  let childrenAction: "detach" | "reparent" | undefined;
  let reparentToId: string | null | undefined;
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await readJsonBody(req);
    if (!(body instanceof Response) && isRecord(body)) {
      if (body.childrenAction === "detach" || body.childrenAction === "reparent") {
        childrenAction = body.childrenAction;
      }
      if (typeof body.reparentToId === "string" || body.reparentToId === null) {
        reparentToId = body.reparentToId;
      }
    }
  }
  const deleted = await trashPageWithChildren({
    user,
    id,
    childrenAction,
    reparentToId,
  });
  if (!deleted.ok) {
    if (deleted.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    if (deleted.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "childrenAction", issue: deleted.issue }],
      message:
        deleted.issue === "children_action_required"
          ? "Rozcestník má podstránky. Zvolte, zda je uvolnit, nebo přeřadit."
          : undefined,
    });
  }
  revalidatePageSurfaces();
  return apiSuccess({ data: { id } }, { cacheControl: NO_STORE_CACHE });
}
