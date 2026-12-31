import { apiError } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { canManageMerchCredits } from "@/features/merch/merch-credits";
import {
  buildCreditImportTemplateCsv,
  buildCreditImportTemplateXlsx,
} from "@/features/merch/merch-credit-import";

export async function GET(req: Request) {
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

  const url = new URL(req.url);
  const format = (url.searchParams.get("format") ?? "csv").toLowerCase();
  const prefilled = url.searchParams.get("prefilled") === "1";

  if (format !== "csv" && format !== "xlsx") {
    return apiError("VALIDATION_ERROR", {
      message: "Nepodporovaný formát šablony. Použijte csv nebo xlsx.",
      details: [{ field: "format", issue: "invalid" }],
    });
  }

  const suffix = prefilled ? "predvyplnena" : "prazdna";
  if (format === "xlsx") {
    const buffer = await buildCreditImportTemplateXlsx({ prefilled });
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="sablona-kredity-${suffix}.xlsx"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  }

  const csv = await buildCreditImportTemplateCsv({ prefilled });
  return new Response(Buffer.from(csv, "utf8"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sablona-kredity-${suffix}.csv"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
