import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { getOwnCalendar } from "@/features/calendar/calendar-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("calendar");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const url = new URL(req.url);
  const calendar = await getOwnCalendar(user, url.searchParams);
  if (calendar.disabled) {
    return apiError("MODULE_DISABLED");
  }
  return apiSuccess({
    data: {
      events: calendar.data,
      upcoming: calendar.upcoming,
      degraded: calendar.degraded,
      mock: calendar.mock,
      message: calendar.message,
    },
  });
}
