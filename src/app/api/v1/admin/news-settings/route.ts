import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { writeAuditLog } from "@/lib/audit";
import { getMandatoryNewsSettings, updateMandatoryNewsSettings } from "@/lib/news-settings";
import { revalidateMandatorySurfaces } from "@/lib/revalidate-portal";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  const settings = await getMandatoryNewsSettings();
  return apiSuccess({ data: settings }, { cacheControl: NO_STORE_CACHE });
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
  const result = await updateMandatoryNewsSettings(user, {
    mandatoryReminderMinutes: body.mandatoryReminderMinutes,
    mandatoryModalCountdownSeconds: body.mandatoryModalCountdownSeconds,
  });
  if (!result.ok) {
    if (result.code === "FORBIDDEN") {
      return apiError("FORBIDDEN");
    }
    return apiError("VALIDATION_ERROR", {
      details: result.field ? [{ field: result.field, issue: "out_of_range" }] : [],
      message:
        result.field === "mandatoryModalCountdownSeconds"
          ? "Odpočet před možností odložit musí být celé číslo od 3 do 20 sekund."
          : result.field === "mandatoryReminderMinutes"
            ? "Interval připomenutí musí být celé číslo od 0 do 1440 minut."
            : "Zadané nastavení povinného čtení není platné.",
    });
  }
  await writeAuditLog({
    actorId: user.id,
    action: "NEWS_REMINDER_UPDATE",
    entityType: "ModuleConfig",
    entityId: "news",
    payload: result.settings,
  });
  revalidateMandatorySurfaces();
  return apiSuccess({ data: result.settings }, { cacheControl: NO_STORE_CACHE });
}
