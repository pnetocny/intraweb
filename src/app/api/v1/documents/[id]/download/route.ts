import { apiError } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { getDocumentForDownload } from "@/features/documents/document-service";
import { contentDispositionHeader } from "@/lib/content-query";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("documents");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const { id } = await context.params;
  const url = new URL(req.url);
  const view = url.searchParams.get("view") === "adminPreview" ? "adminPreview" : "reader";
  if (view === "adminPreview") {
    const permission = requireEditorAction(user, "documents", "canView");
    if (isErrorResponse(permission)) {
      return permission;
    }
  }

  const result = await getDocumentForDownload({ user, id, view });
  if (!result) {
    return apiError("NOT_FOUND");
  }

  const requested = url.searchParams.get("disposition") === "attachment" ? "attachment" : "inline";
  return new Response(Uint8Array.from(result.bytes), {
    status: 200,
    headers: {
      "Content-Type": result.document.mimeType,
      "Content-Length": String(result.document.byteSize),
      "Content-Disposition": contentDispositionHeader({
        mimeType: result.document.mimeType,
        fileName: result.document.fileName,
        requested,
      }),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
