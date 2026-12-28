import { apiSuccess } from "@/lib/api-error";
import { requireUser, isErrorResponse } from "@/lib/require-user";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  return apiSuccess({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    groups: user.groups,
  });
}
