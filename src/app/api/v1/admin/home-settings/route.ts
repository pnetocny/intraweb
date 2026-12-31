import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { getAdminHomeSettings, updateAdminHomeSettings } from "@/lib/home-settings";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { revalidateHomeSurfaces } from "@/lib/revalidate-portal";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  const data = await getAdminHomeSettings();
  return apiSuccess({ data }, { cacheControl: NO_STORE_CACHE });
}

export async function PATCH(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  const updated = await updateAdminHomeSettings(user, body);
  if (!updated.ok) {
    if (updated.code === "FORBIDDEN") {
      return apiError("FORBIDDEN");
    }
    return apiError("VALIDATION_ERROR", {
      message: updated.message,
      details: updated.field ? [{ field: updated.field, issue: "invalid" }] : [],
    });
  }
  await writeAuditLog({
    actorId: user.id,
    action: "HOME_SETTINGS_UPDATE",
    entityType: "SiteSettings",
    entityId: "1",
    payload: {
      hasHero: Boolean(updated.data.hero.mediaId),
      heroHeightPx: updated.data.hero.heightPx,
      heroPosition: updated.data.hero.position,
      latestNewsLimit: updated.data.latestNewsLimit,
      mandatoryModalCountdownSeconds: updated.data.mandatoryModalCountdownSeconds,
      mandatoryReminderMinutes: updated.data.mandatoryReminderMinutes,
    },
  });
  revalidateHomeSurfaces();
  return apiSuccess({ data: updated.data }, { cacheControl: NO_STORE_CACHE });
}
