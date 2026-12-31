import { apiError } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { generateAuditArchiveZip } from "@/features/audit/audit-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }

  const url = new URL(req.url);
  const archive = await generateAuditArchiveZip({
    actor: user,
    from: url.searchParams.get("from"),
    to: url.searchParams.get("to"),
  });

  return new Response(new Uint8Array(archive.zipBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${archive.fileName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "X-Archive-Sha256": archive.archiveSha256,
    },
  });
}
