import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { updateManagedUser } from "@/features/admin/users-service";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  const { id } = await context.params;
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  const updated = await updateManagedUser({
    actor: user,
    id,
    lastName: body.lastName,
    firstName: body.firstName,
    team: body.team,
    jobTitle: body.jobTitle,
    phone: body.phone,
    managerId: body.managerId,
    role: body.role,
    isActive: body.isActive,
    groupIds: body.groupIds,
    editorPermissions: body.editorPermissions,
  });
  if (!updated.ok) {
    if (updated.code === "NOT_FOUND") {
      return apiError("NOT_FOUND");
    }
    if (updated.code === "FORBIDDEN") {
      return apiError("FORBIDDEN");
    }
    if (updated.code === "CONFLICT") {
      return apiError("CONFLICT", {
        message: "Nelze odebrat posledního aktivního správce.",
        details: [{ field: "role", issue: updated.issue ?? "last_admin" }],
      });
    }
    return apiError("VALIDATION_ERROR", {
      message:
        updated.issue === "manager_self"
          ? "Uživatel nemůže být sám sobě nadřízeným."
          : updated.issue === "manager_cycle"
            ? "Vazba nadřízeného by vytvořila cyklus."
            : undefined,
      details: updated.issue ? [{ field: "managerId", issue: updated.issue }] : undefined,
    });
  }
  return apiSuccess({ data: updated.user });
}
