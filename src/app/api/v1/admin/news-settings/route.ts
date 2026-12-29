import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { writeAuditLog } from "@/lib/audit";
import { getMandatoryReminderMinutes, setMandatoryReminderMinutes } from "@/lib/news-settings";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  const minutes = await getMandatoryReminderMinutes();
  return apiSuccess({ data: { mandatoryReminderMinutes: minutes } });
}

export async function PATCH(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  const result = await setMandatoryReminderMinutes(user, body.mandatoryReminderMinutes);
  if (!result.ok) {
    return apiError(result.code);
  }
  await writeAuditLog({
    actorId: user.id,
    action: "NEWS_REMINDER_UPDATE",
    entityType: "ModuleConfig",
    entityId: "news",
    payload: { mandatoryReminderMinutes: result.minutes },
  });
  return apiSuccess({ data: { mandatoryReminderMinutes: result.minutes } });
}
