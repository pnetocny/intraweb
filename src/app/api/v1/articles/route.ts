import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { createArticle, listManagedArticles, listReaderArticles } from "@/features/news/article-service";
import { parseCoverMediaId } from "@/features/dashboard/article-cover";
import { canMarkMandatoryArticle } from "@/lib/permissions";
import { revalidateManageSurfaces } from "@/lib/revalidate-portal";

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const url = new URL(req.url);
  const view = url.searchParams.get("view");
  const mandatoryOnly = url.searchParams.get("mandatory") === "1";

  if (view === "adminPreview") {
    const permission = requireEditorAction(user, "news", "canView");
    if (isErrorResponse(permission)) {
      return permission;
    }
    const data = await listManagedArticles(user);
    return apiSuccess({ data }, { cacheControl: NO_STORE_CACHE });
  }

  const data = await listReaderArticles(user, { mandatoryOnly });
  return apiSuccess({ data }, { cacheControl: NO_STORE_CACHE });
}

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const permission = requireEditorAction(user, "news", "canCreate");
  if (isErrorResponse(permission)) {
    return permission;
  }

  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || typeof body.title !== "string") {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "title", issue: "required" }],
    });
  }
  const categoryId =
    body.categoryId === null || body.categoryId === undefined
      ? null
      : typeof body.categoryId === "string"
        ? body.categoryId.trim() || null
        : undefined;
  if (categoryId === undefined) {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "categoryId", issue: "invalid_category" }],
    });
  }

  const isMandatory = body.isMandatory === true;
  if (isMandatory && !canMarkMandatoryArticle(user)) {
    return apiError("FORBIDDEN");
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

  const created = await createArticle({
    user,
    title: body.title,
    perex: typeof body.perex === "string" ? body.perex : "",
    body: body.body,
    categoryId,
    tags: stringArray(body.tags),
    groupIds: stringArray(body.groupIds),
    isMandatory,
    coverMediaId,
    coverVideoMediaId,
  });

  if (!created.ok) {
    if (created.issue === "invalid_category") {
      return apiError("VALIDATION_ERROR", {
        message: "Vyberte platnou kategorii nebo možnost Bez kategorie.",
        details: [{ field: "categoryId", issue: "invalid_category" }],
      });
    }
    if (created.issue === "max_tags") {
      return apiError("VALIDATION_ERROR", {
        details: [{ field: "tags", issue: "max_tags" }],
      });
    }
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "body", issue: created.issue }],
    });
  }

  revalidateManageSurfaces();
  return apiSuccess({ data: created.article }, { status: 201, cacheControl: NO_STORE_CACHE });
}
