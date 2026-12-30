import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { isUuid } from "@/lib/uuid";
import { revalidateQuickLinksSurfaces } from "@/lib/revalidate-portal";
import { setQuickLinkHidden } from "@/features/dashboard/quick-link-service";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("dashboard");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError("NOT_FOUND");
  }
  const result = await setQuickLinkHidden(user, id, true);
  if (!result.ok) {
    return apiError(result.code === "VALIDATION_ERROR" ? "VALIDATION_ERROR" : "NOT_FOUND");
  }
  revalidateQuickLinksSurfaces();
  return apiSuccess({ data: { id, hidden: true } }, { cacheControl: NO_STORE_CACHE });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("dashboard");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError("NOT_FOUND");
  }
  const result = await setQuickLinkHidden(user, id, false);
  if (!result.ok) {
    return apiError(result.code === "VALIDATION_ERROR" ? "VALIDATION_ERROR" : "NOT_FOUND");
  }
  revalidateQuickLinksSurfaces();
  return apiSuccess({ data: { id, hidden: false } }, { cacheControl: NO_STORE_CACHE });
}
