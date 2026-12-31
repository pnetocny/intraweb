import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { getOwnAttendance, rejectForeignAttendanceQuery } from "@/features/attendance/attendance-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("attendance");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const url = new URL(req.url);
  const foreign = rejectForeignAttendanceQuery(user, url.searchParams);
  if (foreign) {
    return foreign;
  }
  const attendance = await getOwnAttendance(user, url.searchParams);
  if (attendance.disabled) {
    return apiError("MODULE_DISABLED");
  }
  if (attendance.invalid) {
    return apiError("VALIDATION_ERROR", {
      message: attendance.message,
      details: [{ field: attendance.field, issue: attendance.issue }],
    });
  }
  return apiSuccess(
    {
      data: {
        today: attendance.today.data,
        month: attendance.month.data,
        team: attendance.team?.data ?? null,
        degraded: attendance.today.degraded || attendance.month.degraded,
        mock: attendance.today.mock,
        message: attendance.today.message ?? attendance.month.message,
      },
    },
    { cacheControl: NO_STORE_CACHE },
  );
}
