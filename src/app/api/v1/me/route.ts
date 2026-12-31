import { NextResponse } from "next/server";
import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { parseThemePreference, THEME_COOKIE } from "@/lib/theme";
import { setInAppNotificationsEnabled } from "@/features/notifications/notification-service";
import { revalidateHomeSurfaces } from "@/lib/revalidate-portal";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const prefs = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      themePreference: true,
      inAppNotificationsEnabled: true,
      hideReadNewsOnHome: true,
    },
  });

  return apiSuccess(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      groups: user.groups,
      themePreference: parseThemePreference(prefs?.themePreference),
      inAppNotificationsEnabled: prefs?.inAppNotificationsEnabled !== false,
      hideReadNewsOnHome: prefs?.hideReadNewsOnHome === true,
    },
    { cacheControl: NO_STORE_CACHE },
  );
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

  const data: {
    themePreference?: string;
    inAppNotificationsEnabled?: boolean;
    hideReadNewsOnHome?: boolean;
  } = {};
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
  if ("hideReadNewsOnHome" in body) {
    if (typeof body.hideReadNewsOnHome !== "boolean") {
      return apiError("VALIDATION_ERROR", {
        details: [{ field: "hideReadNewsOnHome", issue: "invalid" }],
      });
    }
    data.hideReadNewsOnHome = body.hideReadNewsOnHome;
  }
  if (Object.keys(data).length === 0) {
    return apiError("VALIDATION_ERROR");
  }

  if (typeof data.inAppNotificationsEnabled === "boolean") {
    await setInAppNotificationsEnabled(user, data.inAppNotificationsEnabled);
  }
  const updateData: { themePreference?: string; hideReadNewsOnHome?: boolean } = {};
  if (data.themePreference) {
    updateData.themePreference = data.themePreference;
  }
  if (typeof data.hideReadNewsOnHome === "boolean") {
    updateData.hideReadNewsOnHome = data.hideReadNewsOnHome;
  }
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: updateData,
    select: {
      themePreference: true,
      inAppNotificationsEnabled: true,
      hideReadNewsOnHome: true,
    },
  });

  if (typeof data.hideReadNewsOnHome === "boolean") {
    revalidateHomeSurfaces();
  }

  const response = NextResponse.json(
    {
      data: {
        themePreference: parseThemePreference(updated.themePreference),
        inAppNotificationsEnabled: updated.inAppNotificationsEnabled,
        hideReadNewsOnHome: updated.hideReadNewsOnHome,
      },
    },
    { headers: { "Cache-Control": NO_STORE_CACHE } },
  );
  if (data.themePreference) {
    response.cookies.set(THEME_COOKIE, data.themePreference, {
      path: "/",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return response;
}
