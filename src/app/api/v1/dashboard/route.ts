import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { resolveDashboardLayout, saveUserDashboardLayout } from "@/lib/dashboard-layout";
import { parseWidgets } from "@/lib/dashboard-widgets";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("dashboard");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  return apiSuccess({ data: await resolveDashboardLayout(user) });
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
  return apiSuccess({ data: saved });
}
