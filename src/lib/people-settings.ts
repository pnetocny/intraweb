import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import type { Prisma } from "@/generated/prisma/client";
import { parsePeopleDirectoryView, type PeopleDirectoryView } from "@/lib/people-directory";

export const DEFAULT_PEOPLE_DIRECTORY_VIEW: PeopleDirectoryView = "cards";

function settingsRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>) };
  }
  return {};
}

export async function getPeopleDirectoryView(): Promise<PeopleDirectoryView> {
  const row = await prisma.moduleConfig.findUnique({
    where: { moduleKey: "people" },
    select: { settings: true },
  });
  return parsePeopleDirectoryView(settingsRecord(row?.settings).directoryView) ?? DEFAULT_PEOPLE_DIRECTORY_VIEW;
}

export async function setPeopleDirectoryView(
  user: CurrentUser,
  view: unknown,
): Promise<{ ok: true; view: PeopleDirectoryView } | { ok: false; code: "FORBIDDEN" | "VALIDATION_ERROR" }> {
  if (user.role !== "ADMIN") {
    return { ok: false, code: "FORBIDDEN" };
  }
  const parsed = parsePeopleDirectoryView(view);
  if (!parsed) {
    return { ok: false, code: "VALIDATION_ERROR" };
  }
  const current = await prisma.moduleConfig.findUnique({
    where: { moduleKey: "people" },
    select: { settings: true },
  });
  const settings = settingsRecord(current?.settings);
  settings.directoryView = parsed;
  await prisma.moduleConfig.update({
    where: { moduleKey: "people" },
    data: { settings: settings as Prisma.InputJsonValue, updatedById: user.id },
  });
  return { ok: true, view: parsed };
}
