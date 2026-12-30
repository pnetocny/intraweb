import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { writeAuditLog } from "@/lib/audit";
import { revalidateQuickLinksSurfaces } from "@/lib/revalidate-portal";
import { createQuickLink, listQuickLinksForUser } from "@/features/dashboard/quick-link-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("dashboard");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const links = await listQuickLinksForUser(user);
  return apiSuccess({ data: links }, { cacheControl: NO_STORE_CACHE });
}

export async function POST(req: Request) {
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
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  const created = await createQuickLink(user, body);
  if (!created.ok) {
    if (created.code === "FORBIDDEN") {
      return apiError("FORBIDDEN");
    }
    return apiError("VALIDATION_ERROR", {
      details: created.field ? [{ field: created.field, issue: created.issue ?? "invalid" }] : [],
    });
  }
  await writeAuditLog({
    actorId: user.id,
    action: "QUICK_LINK_CREATE",
    entityType: "QuickLink",
    entityId: created.link.id,
    payload: { scope: created.link.scope, title: created.link.title, url: created.link.url },
  });
  revalidateQuickLinksSurfaces();
  return apiSuccess({ data: created.link }, { status: 201, cacheControl: NO_STORE_CACHE });
}
