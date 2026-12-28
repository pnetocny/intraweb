import { prisma } from "@/lib/db";
import { parseCreditToCzkRate } from "@/features/merch/merch-pricing";

export async function getMerchCreditToCzkRate(): Promise<number> {
  const row = await prisma.moduleConfig.findUnique({
    where: { moduleKey: "merch" },
    select: { settings: true },
  });
  return parseCreditToCzkRate(row?.settings ?? {});
}

export async function setMerchCreditToCzkRate(rate: number, updatedById: string): Promise<number> {
  const parsed = parseCreditToCzkRate({ creditToCzkRate: rate });
  const current = await prisma.moduleConfig.findUnique({
    where: { moduleKey: "merch" },
    select: { settings: true },
  });
  const settings =
    current?.settings && typeof current.settings === "object" && !Array.isArray(current.settings)
      ? { ...(current.settings as Record<string, unknown>), creditToCzkRate: parsed }
      : { creditToCzkRate: parsed };
  await prisma.moduleConfig.update({
    where: { moduleKey: "merch" },
    data: { settings, updatedById },
  });
  return parsed;
}
