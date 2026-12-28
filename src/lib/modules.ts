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
