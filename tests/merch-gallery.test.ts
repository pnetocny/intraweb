import "dotenv/config";
import { access } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { proxy } from "@/proxy";
import { deleteMerchImage, resolveMerchImagePath } from "@/features/merch/merch-uploads";
import { createMerchProduct } from "@/features/merch/merch-admin";
import { getReaderMerchProductBySlug, listReaderMerchProducts } from "@/features/merch/merch-catalog";
import { PATCH as patchProductRoute } from "@/app/api/v1/merch/products/[id]/route";
import { POST as reorderMerchProductRoute } from "@/app/api/v1/merch/admin/products/reorder/route";
import {
  POST as uploadGalleryImageRoute,
  PATCH as reorderGalleryImagesRoute,
} from "@/app/api/v1/merch/admin/products/[id]/images/route";
import {
  PATCH as patchGalleryImageRoute,
  DELETE as deleteGalleryImageRoute,
} from "@/app/api/v1/merch/admin/products/[id]/images/[imageId]/route";
import { GET as getGalleryImageRoute } from "@/app/api/v1/merch/products/[id]/images/[imageId]/route";
import { GET as getPrimaryImageRoute } from "@/app/api/v1/merch/products/[id]/image/route";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xff, 0xff, 0x3f,
  0x00, 0x05, 0xfe, 0x02, 0xfe, 0xdc, 0xcc, 0x59, 0xe7, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

const VALID_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);

const TEST_SLUG_PREFIX = "merch-gallery-test-";
const createdProductIds: string[] = [];
const uploadedFiles: string[] = [];

async function requireIdentity(email: string): Promise<CurrentUser> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    throw new Error(`Seed identita ${email} chybí. Spusťte prisma db seed.`);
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

async function fileExists(pathOnDisk: string): Promise<boolean> {
  try {
    await access(pathOnDisk);
    return true;
  } catch {
    return false;
  }
}

afterEach(async () => {
  authState.user = null;
  if (createdProductIds.length > 0) {
    const imgs = await prisma.merchProductImage.findMany({
      where: { productId: { in: createdProductIds } },
      select: { storagePath: true },
    });
    for (const img of imgs) {
      uploadedFiles.push(img.storagePath);
    }
    await prisma.contentAudience.deleteMany({
      where: { entityType: "MERCH_PRODUCT", entityId: { in: createdProductIds } },
    });
    await prisma.merchProduct.deleteMany({
      where: { id: { in: createdProductIds } },
    });
    createdProductIds.length = 0;
  }
  for (const storagePath of [...new Set(uploadedFiles)]) {
    await deleteMerchImage(storagePath);
  }
  uploadedFiles.length = 0;
});

describe("Merch PATCH globálních polí a galerie obrázků", () => {
  it("PATCH /api/v1/merch/products/[id] upraví globální údaje, zapíše AuditLog a vrátí 403 pro USER", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const reader = await requireIdentity("t1@intraweb.local");
    const didGroup = await prisma.groupDefinition.findFirstOrThrow({
      where: { category: "division", code: "DID" },
    });

    const created = await createMerchProduct({
      actor: admin,
      name: `${TEST_SLUG_PREFIX}puvodni`,
      description: "Původní popis",
      creditPrice: 120,
      status: "DRAFT",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    createdProductIds.push(created.product.id);

    // USER dostane striktně 403 FORBIDDEN
    authState.user = reader;
    const userRes = await patchProductRoute(
      new Request(`http://localhost:3000/api/v1/merch/products/${created.product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Pokus o změnu", creditPrice: 1 }),
      }),
      { params: Promise.resolve({ id: created.product.id }) },
    );
    expect(userRes.status).toBe(403);

    // ADMIN upraví název, popis, cenu, stav i cílovou skupinu
    authState.user = admin;
    const adminRes = await patchProductRoute(
      new Request(`http://localhost:3000/api/v1/merch/products/${created.product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${TEST_SLUG_PREFIX}upraveny`,
          description: "Nový detailní popis produktu",
          creditPrice: 250,
          status: "ACTIVE",
          groupIds: [didGroup.id],
        }),
      }),
      { params: Promise.resolve({ id: created.product.id }) },
    );
    expect(adminRes.status).toBe(200);

    const updated = await prisma.merchProduct.findUniqueOrThrow({ where: { id: created.product.id } });
    expect(updated.name).toBe(`${TEST_SLUG_PREFIX}upraveny`);
    expect(updated.description).toBe("Nový detailní popis produktu");
    expect(updated.creditPrice).toBe(250);
    expect(updated.status).toBe("ACTIVE");

    const audiences = await prisma.contentAudience.findMany({
      where: { entityType: "MERCH_PRODUCT", entityId: created.product.id },
    });
    expect(audiences.map((row) => row.groupId)).toEqual([didGroup.id]);

    const audit = await prisma.auditLog.findFirst({
      where: { action: "MERCH_PRODUCT_UPDATE", entityId: created.product.id },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).not.toBeNull();
  });

  it("nahraje více PNG/JPEG obrázků, odmítne SVG i podvržené magic bytes, umí řadit, nastavit hlavní a smazat včetně souboru", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const readerAllowed = await requireIdentity("t1@intraweb.local"); // DID
    const readerDenied = await requireIdentity("t2@intraweb.local"); // EPA
    const didGroup = await prisma.groupDefinition.findFirstOrThrow({
      where: { category: "division", code: "DID" },
    });

    const created = await createMerchProduct({
      actor: admin,
      name: `${TEST_SLUG_PREFIX}galerie`,
      description: "Produkt s galerií",
      creditPrice: 300,
      status: "DRAFT",
      groupIds: [didGroup.id],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    createdProductIds.push(created.product.id);
    const productId = created.product.id;

    authState.user = admin;

    // 1. Odmítnutí SVG
    const svgForm = new FormData();
    svgForm.append("file", new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], "xss.svg", { type: "image/svg+xml" }));
    const svgRes = await uploadGalleryImageRoute(
      new Request(`http://localhost:3000/api/v1/merch/admin/products/${productId}/images`, { method: "POST", body: svgForm }),
      { params: Promise.resolve({ id: productId }) },
    );
    expect(svgRes.status).toBe(422);

    // 2. Odmítnutí podvržených magic bytes (.png s HTML obsahem)
    const fakeForm = new FormData();
    fakeForm.append("file", new File([new TextEncoder().encode("<html>not a png</html>")], "fake.png", { type: "image/png" }));
    const fakeRes = await uploadGalleryImageRoute(
      new Request(`http://localhost:3000/api/v1/merch/admin/products/${productId}/images`, { method: "POST", body: fakeForm }),
      { params: Promise.resolve({ id: productId }) },
    );
    expect(fakeRes.status).toBe(422);

    // 3. Nahrání PNG (sortOrder 0) a JPEG (sortOrder 1)
    const pngForm = new FormData();
    pngForm.append("file", new File([VALID_PNG], "predni.png", { type: "image/png" }));
    pngForm.append("altText", "Přední pohled");
    const pngRes = await uploadGalleryImageRoute(
      new Request(`http://localhost:3000/api/v1/merch/admin/products/${productId}/images`, { method: "POST", body: pngForm }),
      { params: Promise.resolve({ id: productId }) },
    );
    expect(pngRes.status).toBe(201);
    const img1 = ((await pngRes.json()) as { data: { id: string; sortOrder: number; altText: string | null } }).data;
    expect(img1.sortOrder).toBe(0);
    expect(img1.altText).toBe("Přední pohled");

    const jpgForm = new FormData();
    jpgForm.append("file", new File([VALID_JPEG], "zadni.jpg", { type: "image/jpeg" }));
    const jpgRes = await uploadGalleryImageRoute(
      new Request(`http://localhost:3000/api/v1/merch/admin/products/${productId}/images`, { method: "POST", body: jpgForm }),
      { params: Promise.resolve({ id: productId }) },
    );
    expect(jpgRes.status).toBe(201);
    const img2 = ((await jpgRes.json()) as { data: { id: string; sortOrder: number } }).data;
    expect(img2.sortOrder).toBe(1);

    // 4. DRAFT izolace: čtenář v audience dostane 404, adminPreview 200 s sandbox CSP a nosniff
    authState.user = readerAllowed;
    const draftReaderRes = await getGalleryImageRoute(
      new Request(`http://localhost:3000/api/v1/merch/products/${productId}/images/${img1.id}`),
      { params: Promise.resolve({ id: productId, imageId: img1.id }) },
    );
    expect(draftReaderRes.status).toBe(404);

    authState.user = admin;
    const draftAdminRes = await getGalleryImageRoute(
      new Request(`http://localhost:3000/api/v1/merch/products/${productId}/images/${img1.id}?view=adminPreview`),
      { params: Promise.resolve({ id: productId, imageId: img1.id }) },
    );
    expect(draftAdminRes.status).toBe(200);
    expect(draftAdminRes.headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
    expect(draftAdminRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(draftAdminRes.headers.get("Cache-Control")).toBe("private, no-store");

    // proxy nepřepíše sandbox CSP na nové cestě /images/[imageId]
    const proxyRes = proxy(
      new NextRequest(`http://localhost:3000/api/v1/merch/products/${productId}/images/${img1.id}`),
    );
    expect(proxyRes.headers.get("Content-Security-Policy")).toBeNull();

    // 5. Aktivace produktu + změna hlavního obrázku na img2 (JPEG) + úprava altText
    await prisma.merchProduct.update({ where: { id: productId }, data: { status: "ACTIVE" } });
    const reorderRes = await reorderGalleryImagesRoute(
      new Request(`http://localhost:3000/api/v1/merch/admin/products/${productId}/images`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ primaryImageId: img2.id }),
      }),
      { params: Promise.resolve({ id: productId }) },
    );
    expect(reorderRes.status).toBe(200);

    const altRes = await patchGalleryImageRoute(
      new Request(`http://localhost:3000/api/v1/merch/admin/products/${productId}/images/${img2.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ altText: "Zadní pohled" }),
      }),
      { params: Promise.resolve({ id: productId, imageId: img2.id }) },
    );
    expect(altRes.status).toBe(200);

    // 6. ABAC izolace pro ACTIVE produkt: T1 (DID) vidí galerii + hlavní /image vrací JPEG (img2), T2 (EPA) dostane 404
    const readerProduct = await getReaderMerchProductBySlug(readerAllowed, created.product.slug);
    expect(readerProduct?.images.map((item) => item.id)).toEqual([img2.id, img1.id]);
    expect(readerProduct?.images[0]?.altText).toBe("Zadní pohled");

    authState.user = readerAllowed;
    const primaryRes = await getPrimaryImageRoute(
      new Request(`http://localhost:3000/api/v1/merch/products/${productId}/image`),
      { params: Promise.resolve({ id: productId }) },
    );
    expect(primaryRes.status).toBe(200);
    expect(primaryRes.headers.get("Content-Type")).toBe("image/jpeg");
    expect(primaryRes.headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");

    authState.user = readerDenied;
    const deniedRes = await getGalleryImageRoute(
      new Request(`http://localhost:3000/api/v1/merch/products/${productId}/images/${img2.id}`),
      { params: Promise.resolve({ id: productId, imageId: img2.id }) },
    );
    expect(deniedRes.status).toBe(404);

    // 7. Smazání obrázku img2 smaže záznam z DB, odstraní soubor z UPLOAD_DIR a přepne hlavní imagePath na img1
    const img2Row = await prisma.merchProductImage.findUniqueOrThrow({ where: { id: img2.id } });
    const img2DiskPath = resolveMerchImagePath(img2Row.storagePath);
    expect(img2DiskPath).not.toBeNull();
    expect(await fileExists(img2DiskPath!)).toBe(true);

    authState.user = admin;
    const delRes = await deleteGalleryImageRoute(
      new Request(`http://localhost:3000/api/v1/merch/admin/products/${productId}/images/${img2.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: productId, imageId: img2.id }) },
    );
    expect(delRes.status).toBe(200);
    expect(await fileExists(img2DiskPath!)).toBe(false);

    const remaining = await prisma.merchProductImage.findMany({
      where: { productId },
      orderBy: { sortOrder: "asc" },
    });
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.id).toBe(img1.id);
    expect(remaining[0]?.sortOrder).toBe(0);
    const refreshedProduct = await prisma.merchProduct.findUniqueOrThrow({ where: { id: productId } });
    expect(refreshedProduct.imagePath).toBe(remaining[0]?.storagePath);
  });

  it("POST /api/v1/merch/admin/products/reorder změní pořadí produktů v katalogu a vrátí 403 pro USER", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const reader = await requireIdentity("t1@intraweb.local");

    const first = await createMerchProduct({
      actor: admin,
      name: `${TEST_SLUG_PREFIX}poradi-a`,
      description: "První produkt",
      creditPrice: 100,
      status: "ACTIVE",
      sortOrder: 9010,
    });
    const second = await createMerchProduct({
      actor: admin,
      name: `${TEST_SLUG_PREFIX}poradi-b`,
      description: "Druhý produkt",
      creditPrice: 100,
      status: "ACTIVE",
      sortOrder: 9020,
    });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) {
      return;
    }
    createdProductIds.push(first.product.id, second.product.id);

    // USER nesmí měnit pořadí
    authState.user = reader;
    const forbiddenRes = await reorderMerchProductRoute(
      new Request("http://localhost:3000/api/v1/merch/admin/products/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: second.product.id, direction: "up" }),
      }),
    );
    expect(forbiddenRes.status).toBe(403);

    // Před prohozením je first před second
    const before = (await listReaderMerchProducts(reader))
      .filter((item) => item.id === first.product.id || item.id === second.product.id)
      .map((item) => item.id);
    expect(before).toEqual([first.product.id, second.product.id]);

    // ADMIN posune second nad first
    authState.user = admin;
    const reorderRes = await reorderMerchProductRoute(
      new Request("http://localhost:3000/api/v1/merch/admin/products/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: second.product.id,
          direction: "up",
          swapWithId: first.product.id,
        }),
      }),
    );
    expect(reorderRes.status).toBe(200);

    const after = (await listReaderMerchProducts(reader))
      .filter((item) => item.id === first.product.id || item.id === second.product.id)
      .map((item) => item.id);
    expect(after).toEqual([second.product.id, first.product.id]);
  });
});
