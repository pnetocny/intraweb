import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { revalidatePageSurfaces } from "@/lib/revalidate-portal";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { createPage, listManagedPages, listReaderPages } from "@/features/pages/page-service";

function stringArray(value: unknown): string[] {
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

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const url = new URL(req.url);
  if (url.searchParams.get("view") === "adminPreview") {
    const permission = requireEditorAction(user, "pages", "canView");
    if (isErrorResponse(permission)) {
      return permission;
    }
    return apiSuccess({ data: await listManagedPages(user) }, { cacheControl: NO_STORE_CACHE });
  }
  return apiSuccess({ data: await listReaderPages(user) }, { cacheControl: NO_STORE_CACHE });
}

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const permission = requireEditorAction(user, "pages", "canCreate");
  if (isErrorResponse(permission)) {
    return permission;
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || typeof body.title !== "string") {
    return apiError("VALIDATION_ERROR", { details: [{ field: "title", issue: "required" }] });
  }
  const created = await createPage({
    user,
    title: body.title,
    body: body.body,
    groupIds: stringArray(body.groupIds),
    parentId: parentIdFromBody(body.parentId) ?? null,
    sortOrder: body.sortOrder,
    isHub: body.isHub === true,
    heroMediaId: parentIdFromBody(body.heroMediaId),
    heroHeightPx: body.heroHeightPx,
    heroPosition: body.heroPosition,
    heroAlt: body.heroAlt,
    heroTitle: body.heroTitle,
    heroSubtitle: body.heroSubtitle,
  });
  if (!created.ok) {
    const field =
      created.issue === "invalid_sort_order"
        ? "sortOrder"
        : created.issue === "invalid_hero_height"
          ? "heroHeightPx"
          : created.issue === "invalid_hero_position"
            ? "heroPosition"
            : created.issue === "invalid_media" || created.issue === "forbidden_media"
              ? "heroMediaId"
              : "page";
    const message =
      created.issue === "invalid_sort_order"
        ? "Pořadí musí být celé číslo od 1 do 9999 (záporné hodnoty ani nula nejsou povoleny)."
        : created.issue === "invalid_hero_height"
          ? "Výška hero banneru musí být celé číslo od 120 do 420 px."
          : created.issue === "invalid_hero_position"
            ? "Pozice výřezu musí být top, center nebo bottom."
            : created.issue === "invalid_media" || created.issue === "forbidden_media"
              ? "Vybraný obrázek hero banneru není platný nebo k němu nemáte oprávnění."
              : undefined;
    return apiError("VALIDATION_ERROR", {
      details: [{ field, issue: created.issue }],
      message,
    });
  }
  revalidatePageSurfaces();
  return apiSuccess({ data: created.page }, { status: 201, cacheControl: NO_STORE_CACHE });
}
