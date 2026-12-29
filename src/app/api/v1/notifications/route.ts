import { apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { listNotificationsForUser } from "@/features/notifications/notification-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const payload = await listNotificationsForUser(user);
  return apiSuccess(payload);
}
