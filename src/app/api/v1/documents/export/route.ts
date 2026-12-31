import { apiError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { buildDocumentsCsv, canExportManagedContent } from "@/features/admin/content-csv";
import { isUuid } from "@/lib/uuid";

function parseSelectedIds(url: URL): { ok: true; ids?: string[] } | { ok: false } {
  if (!url.searchParams.has("ids")) {
    return { ok: true };
  }
  const raw = url.searchParams
    .getAll("ids")
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
  if (raw.length === 0) {
    return { ok: false };
  }
  const unique = [...new Set(raw)];
  if (!unique.every((id) => isUuid(id))) {
    return { ok: false };
  }
  return { ok: true, ids: unique };
}

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("documents");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const permission = requireEditorAction(user, "documents", "canView");
  if (isErrorResponse(permission)) {
    return permission;
  }
  if (!canExportManagedContent(user, "documents")) {
    return apiError("FORBIDDEN");
  }

  const url = new URL(req.url);
  const parsedIds = parseSelectedIds(url);
  if (!parsedIds.ok) {
    return apiError("VALIDATION_ERROR", {
      message: "Parametr vybraných dokumentů obsahuje neplatné ID.",
      details: [{ field: "ids", issue: "invalid_uuid" }],
    });
  }
  const csv = await buildDocumentsCsv({
    user,
    trash: url.searchParams.get("kos") === "1",
    status: url.searchParams.get("status") ?? undefined,
    query: url.searchParams.get("q") ?? undefined,
    ids: parsedIds.ids,
  });
  if (csv.includes("storagePath")) {
    return apiError("INTERNAL_ERROR");
  }

  await writeAuditLog({
    actorId: user.id,
    action: "DOCUMENT_EXPORT",
    entityType: "Document",
    payload: {
      trash: url.searchParams.get("kos") === "1",
      status: url.searchParams.get("status"),
      query: url.searchParams.get("q"),
      idsCount: parsedIds.ids?.length ?? null,
    },
  });

  return new Response(Buffer.from(csv, "utf8"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="dokumenty.csv"',
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
