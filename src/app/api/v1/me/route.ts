import { NextResponse } from "next/server";
import { apiError, apiSuccess } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { parseThemePreference, THEME_COOKIE } from "@/lib/theme";
import { setInAppNotificationsEnabled } from "@/features/notifications/notification-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const prefs = await prisma.user.findUnique({
    where: { id: user.id },
    select: { themePreference: true, inAppNotificationsEnabled: true },
  });

  return apiSuccess({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    groups: user.groups,
    themePreference: parseThemePreference(prefs?.themePreference),
    inAppNotificationsEnabled: prefs?.inAppNotificationsEnabled !== false,
  });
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

  const data: { themePreference?: string; inAppNotificationsEnabled?: boolean } = {};
  if ("themePreference" in body) {
    if (body.themePreference !== "light" && body.themePreference !== "dark" && body.themePreference !== "default") {
      return apiError("VALIDATION_ERROR", {
        details: [{ field: "themePreference", issue: "invalid" }],
      });
    }
    data.themePreference = parseThemePreference(body.themePreference);
  }
  if ("inAppNotificationsEnabled" in body) {
    if (typeof body.inAppNotificationsEnabled !== "boolean") {
      return apiError("VALIDATION_ERROR", {
        details: [{ field: "inAppNotificationsEnabled", issue: "invalid" }],
      });
    }
    data.inAppNotificationsEnabled = body.inAppNotificationsEnabled;
  }
  if (Object.keys(data).length === 0) {
    return apiError("VALIDATION_ERROR");
  }

  if (typeof data.inAppNotificationsEnabled === "boolean") {
    await setInAppNotificationsEnabled(user, data.inAppNotificationsEnabled);
  }
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: data.themePreference ? { themePreference: data.themePreference } : {},
    select: { themePreference: true, inAppNotificationsEnabled: true },
  });

  const response = NextResponse.json({
    data: {
      themePreference: parseThemePreference(updated.themePreference),
      inAppNotificationsEnabled: updated.inAppNotificationsEnabled,
    },
  });
  if (data.themePreference) {
    response.cookies.set(THEME_COOKIE, data.themePreference, {
      path: "/",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return response;
}
