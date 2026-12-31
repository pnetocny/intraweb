import { z } from "zod";
import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { revalidateAuditSurfaces } from "@/lib/revalidate-portal";
import {
  getAuditRetentionSettings,
  MAX_RETENTION_MONTHS,
  MIN_RETENTION_MONTHS,
  updateAuditRetentionSettings,
} from "@/features/audit/audit-service";

const retentionSchema = z.object({
  readReceiptMonths: z.number().int().min(MIN_RETENTION_MONTHS).max(MAX_RETENTION_MONTHS),
  formSubmissionMonths: z.number().int().min(MIN_RETENTION_MONTHS).max(MAX_RETENTION_MONTHS),
  merchMonths: z.number().int().min(MIN_RETENTION_MONTHS).max(MAX_RETENTION_MONTHS),
  auditLogMonths: z.number().int().min(MIN_RETENTION_MONTHS).max(MAX_RETENTION_MONTHS),
});

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  const data = await getAuditRetentionSettings();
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

  const rawBody = await readJsonBody(req);
  if (rawBody instanceof Response) {
    return rawBody;
  }

  const parsed = retentionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError("VALIDATION_ERROR", {
      message: `Doba uchovávání musí být celé číslo v rozmezí ${MIN_RETENTION_MONTHS} až ${MAX_RETENTION_MONTHS} měsíců.`,
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join(".") || "retention",
        issue: issue.message,
      })),
    });
  }

  const updated = await updateAuditRetentionSettings(user, parsed.data);
  if (!updated.ok) {
    return apiError("FORBIDDEN");
  }

  revalidateAuditSurfaces();
  return apiSuccess({ data: updated.data }, { cacheControl: NO_STORE_CACHE });
}
