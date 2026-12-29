import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { writeAuditLog } from "@/lib/audit";
import { getPeopleDirectoryView, setPeopleDirectoryView } from "@/lib/people-settings";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  return apiSuccess({ data: { directoryView: await getPeopleDirectoryView() } });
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
  const result = await setPeopleDirectoryView(user, body.directoryView);
  if (!result.ok) {
    return apiError(result.code);
  }
  await writeAuditLog({
    actorId: user.id,
    action: "PEOPLE_DIRECTORY_VIEW_UPDATE",
    entityType: "ModuleConfig",
    entityId: "people",
    payload: { directoryView: result.view },
  });
  return apiSuccess({ data: { directoryView: result.view } });
}
