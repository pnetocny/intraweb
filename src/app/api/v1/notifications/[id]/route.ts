import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { isUuid } from "@/lib/uuid";
import { markNotificationRead } from "@/features/notifications/notification-service";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError("NOT_FOUND");
  }
  const notification = await markNotificationRead(user, id);
  if (!notification) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({ data: notification });
}
