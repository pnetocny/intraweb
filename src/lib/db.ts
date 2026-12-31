import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const PRISMA_CACHE_KEY = "20261231210000_audit_retention_and_restrict";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaCacheKey?: string;
};

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL není nastavená.");
  }

  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

export function getPrisma(): PrismaClient {
  const existing = globalForPrisma.prisma;
  if (
    !existing ||
    globalForPrisma.prismaCacheKey !== PRISMA_CACHE_KEY ||
    typeof (existing as unknown as Record<string, unknown>).mediaAsset === "undefined" ||
    typeof (existing as unknown as Record<string, unknown>).quickLink === "undefined" ||
    typeof (existing as unknown as Record<string, unknown>).merchProductImage === "undefined" ||
    typeof (existing as unknown as Record<string, unknown>).articleRead === "undefined" ||
    typeof (existing as unknown as Record<string, unknown>).poll === "undefined"
  ) {
    const fresh = createPrismaClient();
    globalForPrisma.prisma = fresh;
    globalForPrisma.prismaCacheKey = PRISMA_CACHE_KEY;
    return fresh;
  }
  return existing;
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property, receiver) {
    const client = getPrisma();
    const value = Reflect.get(client, property, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export async function pingDatabase(): Promise<boolean> {
  try {
    await getPrisma().$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
