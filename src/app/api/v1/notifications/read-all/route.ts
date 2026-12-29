import { apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { markAllNotificationsRead } from "@/features/notifications/notification-service";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const count = await markAllNotificationsRead(user);
  return apiSuccess({ data: { count } });
}
