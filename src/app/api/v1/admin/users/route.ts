import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { listManagedUsers } from "@/features/admin/users-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  return apiSuccess({ data: await listManagedUsers() });
}
