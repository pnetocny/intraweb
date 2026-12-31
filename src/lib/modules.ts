import { prisma } from "@/lib/db";
import { isModuleKey, type ModuleKey } from "@/lib/module-keys";

export { MODULE_KEYS, MODULE_LABELS, isModuleKey, type ModuleKey } from "@/lib/module-keys";

export async function isModuleEnabled(moduleKey: ModuleKey): Promise<boolean> {
  const row = await prisma.moduleConfig.findUnique({
    where: { moduleKey },
    select: { enabled: true },
  });
  return row?.enabled === true;
}

export async function isPagesModuleEnabled(): Promise<boolean> {
  const row = await prisma.moduleConfig.findUnique({
    where: { moduleKey: "pages" },
    select: { enabled: true },
  });
  return row ? row.enabled === true : true;
}

export async function listEnabledModules(): Promise<ModuleKey[]> {
  const rows = await prisma.moduleConfig.findMany({
    where: { enabled: true },
    orderBy: { sortOrder: "asc" },
    select: { moduleKey: true },
  });

  return rows
    .map((row) => row.moduleKey)
    .filter((moduleKey): moduleKey is ModuleKey => isModuleKey(moduleKey));
}

export type ModuleConfigRow = {
  moduleKey: ModuleKey;
  enabled: boolean;
  sortOrder: number;
};

export async function listModuleConfigs(): Promise<ModuleConfigRow[]> {
  const rows = await prisma.moduleConfig.findMany({
    orderBy: { sortOrder: "asc" },
    select: { moduleKey: true, enabled: true, sortOrder: true },
  });

  return rows
    .filter((row): row is ModuleConfigRow => isModuleKey(row.moduleKey))
    .map((row) => ({
      moduleKey: row.moduleKey,
      enabled: row.enabled,
      sortOrder: row.sortOrder,
    }));
}
