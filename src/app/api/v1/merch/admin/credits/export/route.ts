import { apiError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import {
  buildCreditBalancesCsv,
  canManageMerchCredits,
  listCreditBalances,
} from "@/features/merch/merch-credits";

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
  const onlyActive = url.searchParams.get("aktivni") !== "0";
  const query = (url.searchParams.get("q") ?? "").trim().toLocaleLowerCase("cs-CZ");
  const division = (url.searchParams.get("divize") ?? "").trim();
  const location = (url.searchParams.get("lokace") ?? "").trim();
  const position = (url.searchParams.get("pozice") ?? "").trim();

  const allRows = await listCreditBalances({ includeInactive: !onlyActive });
  const filtered = allRows.filter((row) => {
    if (onlyActive && !row.isActive) {
      return false;
    }
    if (
      query &&
      !`${row.name} ${row.email}`.toLocaleLowerCase("cs-CZ").includes(query)
    ) {
      return false;
    }
    if (division && !row.groups.some((group) => group.category === "division" && group.code === division)) {
      return false;
    }
    if (location && !row.groups.some((group) => group.category === "location" && group.code === location)) {
      return false;
    }
    if (position && !row.groups.some((group) => group.category === "position" && group.code === position)) {
      return false;
    }
    return true;
  });

  const csv = buildCreditBalancesCsv(filtered);

  await writeAuditLog({
    actorId: user.id,
    action: "MERCH_CREDITS_EXPORT",
    entityType: "MerchCreditLedger",
    payload: {
      format: "csv",
      onlyActive,
      rowCount: filtered.length,
    },
  });

  return new Response(Buffer.from(csv, "utf8"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="merch-kredity.csv"',
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
