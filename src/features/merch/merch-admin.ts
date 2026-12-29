import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { replaceAudience, loadAudienceMap } from "@/lib/audience";
import { slugifyTitle } from "@/lib/slug";
import { hasEditorPermission } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/current-user";
import { isUuid } from "@/lib/uuid";
import {
  MERCH_DEFAULT_COLOR,
  MERCH_DEFAULT_SIZE,
  requireFilledMerchLabel,
  sortMerchVariants,
  variantCombinationKey,
} from "@/features/merch/merch-pricing";
import {
  buildMerchImageFileName,
  saveMerchImage,
  validateMerchImage,
} from "@/features/merch/merch-uploads";
import { isMerchProductStatus, type MerchProductStatus } from "@/features/merch/merch-status";

export function canManageMerchCatalog(user: CurrentUser): boolean {
  return user.role === "ADMIN" || hasEditorPermission(user, "merch", "canManage");
}

export function canViewMerchAdmin(user: CurrentUser): boolean {
  return (
    user.role === "ADMIN" ||
    hasEditorPermission(user, "merch", "canView") ||
    hasEditorPermission(user, "merch", "canManage")
  );
}

async function uniqueProductSlug(base: string, excludeId?: string): Promise<string> {
  let slug = slugifyTitle(base);
  let suffix = 2;
  while (true) {
    const existing = await prisma.merchProduct.findUnique({ where: { slug } });
    if (!existing || existing.id === excludeId) {
      return slug;
    }
    slug = `${slugifyTitle(base)}-${suffix}`;
    suffix += 1;
  }
}

export async function listManagedMerchProducts() {
  const products = await prisma.merchProduct.findMany({
    orderBy: { name: "asc" },
    include: {
      variants: {
        include: { _count: { select: { orderItems: true } } },
      },
    },
  });
  const audiences = await loadAudienceMap(
    "MERCH_PRODUCT",
    products.map((product) => product.id),
  );
  return products.map((product) => ({
    ...product,
    variants: sortMerchVariants(product.variants).map((variant) => ({
      ...variant,
      orderCount: variant._count.orderItems,
    })),
    groupIds: [] as string[],
    audience: audiences.get(product.id) ?? [],
    stockTotal: product.variants.reduce((sum, variant) => sum + variant.stock, 0),
  }));
}

export async function createMerchProduct(input: {
  actor: CurrentUser;
  name: string;
  description: string;
  creditPrice: number;
  status?: MerchProductStatus;
  isActive?: boolean;
  groupIds?: string[];
  defaultStock?: number;
  defaultSize?: string | null;
  defaultColor?: string | null;
}) {
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  const name = input.name.trim();
  if (!name) {
    return { ok: false as const, issue: "name_required" };
  }
  if (!Number.isInteger(input.creditPrice) || input.creditPrice < 0) {
    return { ok: false as const, issue: "invalid_price" };
  }
  const stock = input.defaultStock ?? 0;
  if (!Number.isInteger(stock) || stock < 0) {
    return { ok: false as const, issue: "invalid_stock" };
  }
  const size = requireFilledMerchLabel(input.defaultSize ?? MERCH_DEFAULT_SIZE);
  const color = requireFilledMerchLabel(input.defaultColor ?? MERCH_DEFAULT_COLOR);
  if (!size || !color) {
    return { ok: false as const, issue: "variant_labels_required" };
  }
  const status: MerchProductStatus =
    input.status ?? (input.isActive === false ? "DRAFT" : input.isActive === true ? "ACTIVE" : "DRAFT");
  const slug = await uniqueProductSlug(name);
  const product = await prisma.merchProduct.create({
    data: {
      name,
      slug,
      description: input.description.trim(),
      creditPrice: input.creditPrice,
      status,
      variants: {
        create: {
          sku: `${slug.toUpperCase().replace(/-/g, "_")}-DEFAULT`,
          size,
          color,
          stock,
          isActive: true,
        },
      },
    },
    include: { variants: true },
  });
  if (input.groupIds) {
    await replaceAudience("MERCH_PRODUCT", product.id, input.groupIds);
  }
  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_PRODUCT_CREATE",
    entityType: "MerchProduct",
    entityId: product.id,
    payload: { slug: product.slug, status: product.status },
  });
  return { ok: true as const, product };
}

export async function updateMerchProduct(input: {
  actor: CurrentUser;
  id: string;
  name?: string;
  description?: string;
  creditPrice?: number;
  status?: MerchProductStatus;
  isActive?: boolean;
  groupIds?: string[];
}) {
  if (!canManageMerchCatalog(input.actor) || !isUuid(input.id)) {
    return { ok: false as const, issue: "not_found" };
  }
  const product = await prisma.merchProduct.findUnique({ where: { id: input.id } });
  if (!product) {
    return { ok: false as const, issue: "not_found" };
  }
  if (input.creditPrice !== undefined && (!Number.isInteger(input.creditPrice) || input.creditPrice < 0)) {
    return { ok: false as const, issue: "invalid_price" };
  }
  if (input.status !== undefined && !isMerchProductStatus(input.status)) {
    return { ok: false as const, issue: "invalid_status" };
  }
  const nextStatus =
    input.status ??
    (input.isActive === true ? "ACTIVE" : input.isActive === false ? "DRAFT" : product.status);
  const updated = await prisma.merchProduct.update({
    where: { id: product.id },
    data: {
      name: input.name?.trim() || product.name,
      description: input.description !== undefined ? input.description.trim() : product.description,
      creditPrice: input.creditPrice ?? product.creditPrice,
      status: nextStatus,
      slug: input.name && input.name.trim() !== product.name ? await uniqueProductSlug(input.name, product.id) : product.slug,
    },
    include: { variants: true },
  });
  if (input.groupIds) {
    await replaceAudience("MERCH_PRODUCT", product.id, input.groupIds);
  }
  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_PRODUCT_UPDATE",
    entityType: "MerchProduct",
    entityId: product.id,
    payload: { slug: updated.slug, status: updated.status },
  });
  return { ok: true as const, product: updated };
}

export async function trashMerchProduct(input: { actor: CurrentUser; id: string }) {
  if (!canManageMerchCatalog(input.actor) || !isUuid(input.id)) {
    return { ok: false as const, issue: "not_found" };
  }
  const product = await prisma.merchProduct.findUnique({ where: { id: input.id } });
  if (!product || product.deletedAt) {
    return { ok: false as const, issue: "not_found" };
  }
  const updated = await prisma.merchProduct.update({
    where: { id: product.id },
    data: { deletedAt: new Date() },
  });
  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_PRODUCT_TRASH",
    entityType: "MerchProduct",
    entityId: product.id,
    payload: { slug: product.slug, status: product.status },
  });
  return { ok: true as const, product: updated };
}

export async function restoreMerchProduct(input: { actor: CurrentUser; id: string }) {
  if (!canManageMerchCatalog(input.actor) || !isUuid(input.id)) {
    return { ok: false as const, issue: "not_found" };
  }
  const product = await prisma.merchProduct.findUnique({ where: { id: input.id } });
  if (!product || !product.deletedAt) {
    return { ok: false as const, issue: "not_found" };
  }
  const updated = await prisma.merchProduct.update({
    where: { id: product.id },
    data: { deletedAt: null },
  });
  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_PRODUCT_RESTORE",
    entityType: "MerchProduct",
    entityId: product.id,
    payload: { slug: product.slug, status: product.status },
  });
  return { ok: true as const, product: updated };
}

export async function permanentlyDeleteMerchProduct(input: { actor: CurrentUser; id: string }) {
  if (input.actor.role !== "ADMIN" || !isUuid(input.id)) {
    return { ok: false as const, issue: input.actor.role !== "ADMIN" ? "forbidden" : "not_found" };
  }
  const product = await prisma.merchProduct.findUnique({
    where: { id: input.id },
    include: { _count: { select: { orderItems: true } } },
  });
  if (!product) {
    return { ok: false as const, issue: "not_found" };
  }
  if (product._count.orderItems > 0) {
    return {
      ok: false as const,
      issue: "has_orders",
      message: "Produkt má historické objednávky, použijte Archivovat",
    };
  }
  await prisma.contentAudience.deleteMany({
    where: { entityType: "MERCH_PRODUCT", entityId: product.id },
  });
  await prisma.merchProduct.delete({ where: { id: product.id } });
  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_PRODUCT_DELETE",
    entityType: "MerchProduct",
    entityId: product.id,
    payload: { slug: product.slug },
  });
  return { ok: true as const };
}

export async function upsertMerchVariant(input: {
  actor: CurrentUser;
  productId: string;
  variantId?: string;
  sku: string;
  size?: string | null;
  color?: string | null;
  stock: number;
  isActive?: boolean;
}) {
  if (!canManageMerchCatalog(input.actor) || !isUuid(input.productId)) {
    return { ok: false as const, issue: "not_found" };
  }
  const product = await prisma.merchProduct.findUnique({ where: { id: input.productId } });
  if (!product) {
    return { ok: false as const, issue: "not_found" };
  }
  const sku = input.sku.trim();
  if (!sku) {
    return { ok: false as const, issue: "sku_required" };
  }
  if (!Number.isInteger(input.stock) || input.stock < 0) {
    return { ok: false as const, issue: "invalid_stock" };
  }
  const size = requireFilledMerchLabel(input.size);
  const color = requireFilledMerchLabel(input.color);
  if (!size || !color) {
    return { ok: false as const, issue: "variant_labels_required" };
  }
  const siblings = await prisma.merchProductVariant.findMany({ where: { productId: product.id } });
  const key = variantCombinationKey(size, color);
  const duplicate = siblings.find(
    (variant) => variant.id !== input.variantId && variantCombinationKey(variant.size, variant.color) === key,
  );
  if (duplicate) {
    return { ok: false as const, issue: "duplicate_combination" };
  }
  const skuOwner = await prisma.merchProductVariant.findUnique({ where: { sku } });
  if (skuOwner && skuOwner.id !== input.variantId) {
    return { ok: false as const, issue: "duplicate_sku" };
  }

  if (input.variantId) {
    if (!isUuid(input.variantId)) {
      return { ok: false as const, issue: "not_found" };
    }
    const existing = siblings.find((variant) => variant.id === input.variantId);
    if (!existing) {
      return { ok: false as const, issue: "not_found" };
    }
    const variant = await prisma.merchProductVariant.update({
      where: { id: existing.id },
      data: {
        sku,
        size,
        color,
        stock: input.stock,
        isActive: input.isActive ?? existing.isActive,
      },
    });
    await writeAuditLog({
      actorId: input.actor.id,
      action: "MERCH_VARIANT_UPDATE",
      entityType: "MerchProductVariant",
      entityId: variant.id,
      payload: { productId: product.id, sku: variant.sku, stock: variant.stock, isActive: variant.isActive },
    });
    return { ok: true as const, variant };
  }

  const variant = await prisma.merchProductVariant.create({
    data: {
      productId: product.id,
      sku,
      size,
      color,
      stock: input.stock,
      isActive: input.isActive !== false,
    },
  });
  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_VARIANT_CREATE",
    entityType: "MerchProductVariant",
    entityId: variant.id,
    payload: { productId: product.id, sku: variant.sku },
  });
  return { ok: true as const, variant };
}

export async function deleteMerchVariant(input: {
  actor: CurrentUser;
  productId: string;
  variantId: string;
}) {
  if (!canManageMerchCatalog(input.actor) || !isUuid(input.productId) || !isUuid(input.variantId)) {
    return { ok: false as const, issue: "not_found" };
  }
  const variant = await prisma.merchProductVariant.findFirst({
    where: { id: input.variantId, productId: input.productId },
    include: { _count: { select: { orderItems: true } } },
  });
  if (!variant) {
    return { ok: false as const, issue: "not_found" };
  }
  if (variant._count.orderItems > 0) {
    const deactivated = await prisma.merchProductVariant.update({
      where: { id: variant.id },
      data: { isActive: false, stock: 0 },
    });
    await writeAuditLog({
      actorId: input.actor.id,
      action: "MERCH_VARIANT_DEACTIVATE",
      entityType: "MerchProductVariant",
      entityId: variant.id,
      payload: { productId: input.productId, sku: variant.sku, reason: "has_orders" },
    });
    return {
      ok: true as const,
      deleted: false as const,
      variant: deactivated,
      message:
        "Varianta má historické objednávky, proto zůstává v historii. Byla skryta a sklad nastaven na 0.",
    };
  }
  await prisma.merchProductVariant.delete({ where: { id: variant.id } });
  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_VARIANT_DELETE",
    entityType: "MerchProductVariant",
    entityId: variant.id,
    payload: { productId: input.productId, sku: variant.sku },
  });
  return { ok: true as const, deleted: true as const };
}

export async function generateMerchVariantMatrix(input: {
  actor: CurrentUser;
  productId: string;
  sizes: string[];
  colors: string[];
  stock: number;
  skuPrefix: string;
}) {
  if (!canManageMerchCatalog(input.actor) || !isUuid(input.productId)) {
    return { ok: false as const, issue: "not_found" };
  }
  const product = await prisma.merchProduct.findUnique({
    where: { id: input.productId },
    include: { variants: true },
  });
  if (!product) {
    return { ok: false as const, issue: "not_found" };
  }
  if (!Number.isInteger(input.stock) || input.stock < 0) {
    return { ok: false as const, issue: "invalid_stock" };
  }
  const sizes = [...new Set(input.sizes.map((value) => requireFilledMerchLabel(value)).filter((value): value is string => Boolean(value)))];
  const colors = [...new Set(input.colors.map((value) => requireFilledMerchLabel(value)).filter((value): value is string => Boolean(value)))];
  if (sizes.length === 0 || colors.length === 0) {
    return { ok: false as const, issue: "matrix_required" };
  }
  const prefix = input.skuPrefix.trim() || product.slug.toUpperCase().replace(/-/g, "_");
  const existing = new Set(product.variants.map((variant) => variantCombinationKey(variant.size, variant.color)));
  const created = [];
  for (const color of colors) {
    for (const size of sizes) {
      const key = variantCombinationKey(size, color);
      if (existing.has(key)) {
        continue;
      }
      const sku = `${prefix}-${size}-${color}`
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "-");
      const variant = await prisma.merchProductVariant.create({
        data: {
          productId: product.id,
          sku,
          size,
          color,
          stock: input.stock,
          isActive: true,
        },
      });
      created.push(variant);
    }
  }
  const leftoverDefaults = product.variants.filter(
    (variant) => !requireFilledMerchLabel(variant.size) || !requireFilledMerchLabel(variant.color),
  );
  if (leftoverDefaults.length > 0) {
    await prisma.merchProductVariant.updateMany({
      where: { id: { in: leftoverDefaults.map((variant) => variant.id) } },
      data: { isActive: false },
    });
  }
  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_VARIANT_MATRIX",
    entityType: "MerchProduct",
    entityId: product.id,
    payload: { created: created.length, sizes, colors },
  });
  return { ok: true as const, created };
}

export async function saveMerchProductImage(input: {
  actor: CurrentUser;
  productId: string;
  variantId?: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}) {
  if (!canManageMerchCatalog(input.actor) || !isUuid(input.productId)) {
    return { ok: false as const, issue: "not_found" };
  }
  const product = await prisma.merchProduct.findUnique({ where: { id: input.productId } });
  if (!product) {
    return { ok: false as const, issue: "not_found" };
  }
  const validated = validateMerchImage({
    originalName: input.fileName,
    mimeType: input.mimeType,
    bytes: input.bytes,
  });
  if (!validated.ok) {
    return { ok: false as const, issue: validated.issue };
  }
  const storagePath = buildMerchImageFileName(validated.extension);
  await saveMerchImage(storagePath, input.bytes);
  if (input.variantId) {
    if (!isUuid(input.variantId)) {
      return { ok: false as const, issue: "not_found" };
    }
    const variant = await prisma.merchProductVariant.findFirst({
      where: { id: input.variantId, productId: product.id },
    });
    if (!variant) {
      return { ok: false as const, issue: "not_found" };
    }
    await prisma.merchProductVariant.update({
      where: { id: variant.id },
      data: { imagePath: storagePath },
    });
    await writeAuditLog({
      actorId: input.actor.id,
      action: "MERCH_VARIANT_IMAGE",
      entityType: "MerchProductVariant",
      entityId: variant.id,
      payload: { productId: product.id },
    });
  } else {
    await prisma.merchProduct.update({
      where: { id: product.id },
      data: { imagePath: storagePath },
    });
    await writeAuditLog({
      actorId: input.actor.id,
      action: "MERCH_PRODUCT_IMAGE",
      entityType: "MerchProduct",
      entityId: product.id,
      payload: { slug: product.slug },
    });
  }
  return { ok: true as const, storagePath };
}
