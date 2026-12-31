import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import {
  resetUserDashboardLayout,
  resolveDashboardLayout,
  saveUserDashboardLayout,
} from "@/lib/dashboard-layout";
import { parseWidgets } from "@/lib/dashboard-widgets";
import { revalidateHomeSurfaces } from "@/lib/revalidate-portal";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("dashboard");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  return apiSuccess({ data: await resolveDashboardLayout(user) }, { cacheControl: NO_STORE_CACHE });
}

export async function PUT(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("dashboard");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || !Array.isArray(body.widgets)) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "widgets", issue: "required" }] });
  }

  const saved = await saveUserDashboardLayout(user, parseWidgets(body.widgets));
  revalidateHomeSurfaces();
  return apiSuccess({ data: saved }, { cacheControl: NO_STORE_CACHE });
}

export async function DELETE(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("dashboard");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const widgets = await resetUserDashboardLayout(user);
  revalidateHomeSurfaces();
  return apiSuccess({ data: widgets }, { cacheControl: NO_STORE_CACHE });
}
