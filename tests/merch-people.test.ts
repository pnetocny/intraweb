import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { compareMerchSizes } from "@/features/merch/merch-pricing";
import { upsertMerchVariant } from "@/features/merch/merch-admin";
import { updateManagedUser } from "@/features/admin/users-service";
import { GET as usersRoute } from "@/app/api/v1/admin/users/route";
import { PATCH as userPatchRoute } from "@/app/api/v1/admin/users/[id]/route";
import { PATCH as peopleSettingsRoute } from "@/app/api/v1/admin/people-settings/route";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

async function loadIdentity(email: string): Promise<CurrentUser | null> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    return null;
  }
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    groups: user.groups.map((membership) => ({
      category: membership.group.category,
      code: membership.group.code,
      isActive: membership.group.isActive,
    })),
    editorPermissions: user.editorPermissions,
  };
}

describe("řazení velikostí a objemů merche", () => {
  it("řadí UNI a objemy za konfekcí", () => {
    expect(["500 ml", "UNI", "350 ml", "1 l", "M"].sort(compareMerchSizes)).toEqual([
      "M",
      "UNI",
      "350 ml",
      "500 ml",
      "1 l",
    ]);
  });
});

describe("Merch varianty s objemem a UNI", () => {
  const createdSkus: string[] = [];

  afterEach(async () => {
    if (createdSkus.length > 0) {
      await prisma.merchProductVariant.deleteMany({ where: { sku: { in: createdSkus } } });
      createdSkus.length = 0;
    }
  });

  it("uloží variantu s objemem 350 ml i velikostí UNI", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const mug = await prisma.merchProduct.findUnique({ where: { slug: "firemni-termohrnek" } });
    const lanyard = await prisma.merchProduct.findUnique({ where: { slug: "firemni-snurka" } });
    if (!admin || !mug || !lanyard) {
      throw new Error("Chybí T5 nebo seedované merch produkty.");
    }

    const volume = await upsertMerchVariant({
      actor: admin,
      productId: mug.id,
      sku: "TEST-HRNEK-350-SEDA",
      size: "350 ml",
      color: "šedá",
      stock: 3,
    });
    expect(volume.ok).toBe(true);
    if (volume.ok) {
      createdSkus.push(volume.variant.sku);
      expect(volume.variant.size).toBe("350 ml");
      expect(volume.variant.color).toBe("šedá");
    }

    const uni = await upsertMerchVariant({
      actor: admin,
      productId: lanyard.id,
      sku: "TEST-SNURKA-UNI-SEDA",
      size: "UNI",
      color: "šedá",
      stock: 4,
    });
    expect(uni.ok).toBe(true);
    if (uni.ok) {
      createdSkus.push(uni.variant.sku);
      expect(uni.variant.size).toBe("UNI");
    }

    const seededMug = await prisma.merchProductVariant.findMany({
      where: { productId: mug.id, isActive: true },
    });
    expect(seededMug.some((variant) => variant.size === "350 ml" && variant.color === "černá")).toBe(true);
    expect(seededMug.some((variant) => variant.size === "500 ml" && variant.color === "bílá")).toBe(true);

    const seededUni = await prisma.merchProductVariant.findMany({
      where: { productId: lanyard.id, isActive: true },
    });
    expect(seededUni.every((variant) => variant.size === "UNI")).toBe(true);
  });

  it("odmítne variantu bez barvy nebo velikosti", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const mug = await prisma.merchProduct.findUnique({ where: { slug: "firemni-termohrnek" } });
    if (!admin || !mug) {
      throw new Error("Chybí T5 nebo termohrnek.");
    }
    const denied = await upsertMerchVariant({
      actor: admin,
      productId: mug.id,
      sku: "TEST-HRNEK-PRAZDNY",
      size: "",
      color: "černá",
      stock: 1,
    });
    expect(denied.ok).toBe(false);
  });
});

describe("Adresář a správa uživatelů", () => {
  afterEach(() => {
    authState.user = null;
  });

  it("odmítne managerId shodné s uživatelem", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const employee = await prisma.user.findUnique({ where: { email: "t1@intraweb.local" } });
    if (!admin || !employee) {
      throw new Error("Chybí T5 nebo T1.");
    }
    const denied = await updateManagedUser({
      actor: admin,
      id: employee.id,
      managerId: employee.id,
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.issue).toBe("manager_self");
    }
  });

  it("T1 nemá přístup ke správě uživatelů", async () => {
    const reader = await loadIdentity("t1@intraweb.local");
    if (!reader) {
      throw new Error("Chybí T1.");
    }
    authState.user = reader;
    const list = await usersRoute(new Request("http://localhost/api/v1/admin/users"));
    expect(list.status).toBe(403);
    const patch = await userPatchRoute(new Request(`http://localhost/api/v1/admin/users/${reader.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ team: "Ne" }),
    }), { params: Promise.resolve({ id: reader.id }) });
    expect(patch.status).toBe(403);
    const settings = await peopleSettingsRoute(
      new Request("http://localhost/api/v1/admin/people-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ directoryView: "table" }),
      }),
    );
    expect(settings.status).toBe(403);
  });

  it("ADMIN smí číst správu uživatelů", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    if (!admin) {
      throw new Error("Chybí T5.");
    }
    authState.user = admin;
    const list = await usersRoute(new Request("http://localhost/api/v1/admin/users"));
    expect(list.status).toBe(200);
  });

  it("ochrání posledního aktivního ADMIN", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const target = await prisma.user.findUnique({ where: { email: "t5@intraweb.local" } });
    if (!admin || !target) {
      throw new Error("Chybí T5.");
    }
    const activeAdmins = await prisma.user.count({ where: { role: "ADMIN", isActive: true } });
    expect(activeAdmins).toBeGreaterThanOrEqual(1);
    if (activeAdmins !== 1) {
      return;
    }
    const deniedRole = await updateManagedUser({
      actor: admin,
      id: target.id,
      role: "USER",
    });
    expect(deniedRole.ok).toBe(false);
    if (!deniedRole.ok) {
      expect(deniedRole.code).toBe("CONFLICT");
    }
    const deniedActive = await updateManagedUser({
      actor: admin,
      id: target.id,
      isActive: false,
    });
    expect(deniedActive.ok).toBe(false);
    const stillAdmin = await prisma.user.findUnique({ where: { id: target.id } });
    expect(stillAdmin?.role).toBe("ADMIN");
    expect(stillAdmin?.isActive).toBe(true);
  });
});
