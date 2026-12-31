import { z } from "zod";
import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { revalidateMerchSurfaces } from "@/lib/revalidate-portal";
import { canManageMerchCredits } from "@/features/merch/merch-credits";
import {
  commitCreditImport,
  CREDIT_IMPORT_MODES,
  MAX_CREDIT_IMPORT_ROWS,
} from "@/features/merch/merch-credit-import";

const commitRowSchema = z.object({
  rowNumber: z.number().int().min(1).max(MAX_CREDIT_IMPORT_ROWS + 100),
  email: z.string().max(320),
  nameHint: z.string().max(200).optional().default(""),
  amountRaw: z.string().max(64),
  reason: z.string().max(500),
});

const commitPayloadSchema = z.object({
  importBatchId: z.string().uuid(),
  mode: z.enum(CREDIT_IMPORT_MODES),
  allowNegativeBalance: z.boolean().optional().default(false),
  rows: z.array(commitRowSchema).min(1).max(MAX_CREDIT_IMPORT_ROWS),
});

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  if (!canManageMerchCredits(user)) {
    return apiError("FORBIDDEN");
  }

  const rawBody = await readJsonBody(req);
  if (rawBody instanceof Response) {
    return rawBody;
  }

  const parsed = commitPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError("VALIDATION_ERROR", {
      message: "Neplatná data pro potvrzení hromadného importu kreditů.",
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join(".") || "payload",
        issue: issue.message,
      })),
    });
  }

  const result = await commitCreditImport({
    actor: user,
    importBatchId: parsed.data.importBatchId,
    mode: parsed.data.mode,
    allowNegativeBalance: parsed.data.allowNegativeBalance,
    rows: parsed.data.rows,
  });

  if (!result.ok) {
    if (result.issue === "forbidden") {
      return apiError("FORBIDDEN", { message: result.message });
    }
    if (result.issue === "duplicate_batch") {
      return apiError("CONFLICT", {
        message: result.message,
        details: [{ field: "importBatchId", issue: "duplicate_batch" }],
      });
    }
    return apiError("VALIDATION_ERROR", {
      message: result.message,
      details: [{ field: "rows", issue: result.issue }],
    });
  }

  revalidateMerchSurfaces();
  return apiSuccess(
    {
      data: {
        importBatchId: result.importBatchId,
        mode: result.mode,
        allowNegativeBalance: result.allowNegativeBalance,
        summary: result.summary,
        appliedCount: result.appliedCount,
        rows: result.rows,
        protocolCsv: result.protocolCsv,
      },
    },
    { cacheControl: NO_STORE_CACHE },
  );
}
