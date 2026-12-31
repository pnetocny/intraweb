import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { createPoll, listManagedPolls, listReaderPolls } from "@/features/polls/poll-service";
import { revalidatePollSurfaces } from "@/lib/revalidate-portal";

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
  if (url.searchParams.get("view") === "adminPreview") {
    const permission = requireEditorAction(user, "news", "canView");
    if (isErrorResponse(permission)) {
      return permission;
    }
    const data = await listManagedPolls(user);
    return apiSuccess({ data }, { cacheControl: NO_STORE_CACHE });
  }

  const activeOnly = url.searchParams.get("active") === "1";
  const categorySlug = url.searchParams.get("kategorie") || undefined;
  const data = await listReaderPolls(user, { activeOnly, categorySlug });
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

  const result = await createPoll({ user, raw: body });
  if (!result.ok) {
    if (result.code === "FORBIDDEN") {
      return apiError("FORBIDDEN");
    }
    return apiError("VALIDATION_ERROR", {
      message: result.message,
      details: result.field ? [{ field: result.field, issue: "invalid" }] : [],
    });
  }

  revalidatePollSurfaces();
  return apiSuccess({ data: result.poll }, { status: 201, cacheControl: NO_STORE_CACHE });
}
