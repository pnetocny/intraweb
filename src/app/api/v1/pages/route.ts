import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { createPage, listManagedPages, listReaderPages } from "@/features/pages/page-service";

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const url = new URL(req.url);
  if (url.searchParams.get("view") === "adminPreview") {
    const permission = requireEditorAction(user, "pages", "canView");
    if (isErrorResponse(permission)) {
      return permission;
    }
    return apiSuccess({ data: await listManagedPages(user) });
  }
  return apiSuccess({ data: await listReaderPages(user) });
}

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const permission = requireEditorAction(user, "pages", "canCreate");
  if (isErrorResponse(permission)) {
    return permission;
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || typeof body.title !== "string") {
    return apiError("VALIDATION_ERROR", { details: [{ field: "title", issue: "required" }] });
  }
  const created = await createPage({
    user,
    title: body.title,
    body: body.body,
    groupIds: stringArray(body.groupIds),
  });
  if (!created.ok) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "body", issue: created.issue }] });
  }
  return apiSuccess({ data: created.page }, { status: 201 });
}
