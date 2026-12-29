import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { requireAdmin } from "@/lib/require-editor";
import { mergeTags } from "@/lib/tag-store";
import { revalidateTagSurfaces } from "@/lib/revalidate-portal";
import { canManageGlobalTags, canMergeGlobalTags } from "@/lib/tags";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (!canMergeGlobalTags(user.role) || !canManageGlobalTags(user.role)) {
    return apiError("FORBIDDEN");
  }
  const admin = requireAdmin(user);
  if (isErrorResponse(admin)) {
    return admin;
  }

  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || typeof body.sourceTagId !== "string" || typeof body.targetTagId !== "string") {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "sourceTagId", issue: "required" }],
    });
  }

  const result = await mergeTags({
    sourceTagId: body.sourceTagId,
    targetTagId: body.targetTagId,
    actorId: user.id,
  });
  if (!result.ok) {
    if (result.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    return apiError("VALIDATION_ERROR", { details: [{ field: "sourceTagId", issue: result.issue }] });
  }
  revalidateTagSurfaces();
  return apiSuccess({ data: { merged: true } });
}
