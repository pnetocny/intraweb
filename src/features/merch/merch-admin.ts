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
  deleteMerchImage,
  saveMerchImage,
  validateMerchImage,
} from "@/features/merch/merch-uploads";
import { isMerchProductStatus, type MerchProductStatus } from "@/features/merch/merch-status";
import { productGalleryImageUrl } from "@/features/merch/merch-catalog";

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

async function loadGroupIdsMap(productIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  for (const id of productIds) {
    map.set(id, []);
  }
  if (productIds.length === 0) {
    return map;
  }
  const rows = await prisma.contentAudience.findMany({
    where: { entityType: "MERCH_PRODUCT", entityId: { in: productIds } },
    select: { entityId: true, groupId: true },
  });
  for (const row of rows) {
    const list = map.get(row.entityId) ?? [];
    list.push(row.groupId);
    map.set(row.entityId, list);
  }
  return map;
}

async function isStoragePathReferencedElsewhere(storagePath: string): Promise<boolean> {
  const [imageCount, productCount, variantCount] = await Promise.all([
    prisma.merchProductImage.count({ where: { storagePath } }),
    prisma.merchProduct.count({ where: { imagePath: storagePath } }),
    prisma.merchProductVariant.count({ where: { imagePath: storagePath } }),
  ]);
  return imageCount > 0 || productCount > 0 || variantCount > 0;
}

export async function listManagedMerchProducts() {
  const products = await prisma.merchProduct.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      images: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      },
      variants: {
        include: { _count: { select: { orderItems: true } } },
      },
    },
  });
  const ids = products.map((product) => product.id);
  const [audiences, groupIdsMap] = await Promise.all([
    loadAudienceMap("MERCH_PRODUCT", ids),
    loadGroupIdsMap(ids),
  ]);
  return products.map((product) => ({
    ...product,
    images: product.images.map((image) => ({
      id: image.id,
      url: productGalleryImageUrl(product.id, image.id, true),
      mimeType: image.mimeType,
      altText: image.altText,
      sortOrder: image.sortOrder,
    })),
    primaryImageUrl:
      product.images[0]
        ? productGalleryImageUrl(product.id, product.images[0].id, true)
        : product.imagePath
          ? `/api/v1/merch/products/${product.id}/image?view=adminPreview`
          : null,
    variants: sortMerchVariants(product.variants).map((variant) => ({
      ...variant,
      orderCount: variant._count.orderItems,
    })),
    groupIds: groupIdsMap.get(product.id) ?? [],
    audience: audiences.get(product.id) ?? [],
    stockTotal: product.variants.reduce((sum, variant) => sum + variant.stock, 0),
  }));
}

export async function getManagedMerchProduct(id: string) {
  if (!isUuid(id)) {
    return null;
  }
  const product = await prisma.merchProduct.findUnique({
    where: { id },
    include: {
      images: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      },
      variants: {
        include: { _count: { select: { orderItems: true } } },
      },
    },
  });
  if (!product) {
    return null;
  }
  const [audiences, groupIdsMap] = await Promise.all([
    loadAudienceMap("MERCH_PRODUCT", [product.id]),
    loadGroupIdsMap([product.id]),
  ]);
  return {
    ...product,
    images: product.images.map((image) => ({
      id: image.id,
      url: productGalleryImageUrl(product.id, image.id, true),
      mimeType: image.mimeType,
      altText: image.altText,
      sortOrder: image.sortOrder,
    })),
    primaryImageUrl:
      product.images[0]
        ? productGalleryImageUrl(product.id, product.images[0].id, true)
        : product.imagePath
          ? `/api/v1/merch/products/${product.id}/image?view=adminPreview`
          : null,
    variants: sortMerchVariants(product.variants).map((variant) => ({
      ...variant,
      orderCount: variant._count.orderItems,
    })),
    groupIds: groupIdsMap.get(product.id) ?? [],
    audience: audiences.get(product.id) ?? [],
    stockTotal: product.variants.reduce((sum, variant) => sum + variant.stock, 0),
  };
}

export type InitialMerchVariantInput = {
  sku?: string;
  size?: string | null;
  color?: string | null;
  stock: number;
  isActive?: boolean;
};

export async function createMerchProduct(input: {
  actor: CurrentUser;
  name: string;
  description: string;
  creditPrice: number;
  status?: MerchProductStatus;
  sortOrder?: number;
  isActive?: boolean;
  groupIds?: string[];
  defaultStock?: number;
  defaultSize?: string | null;
  defaultColor?: string | null;
  initialVariants?: InitialMerchVariantInput[];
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
  if (
    input.sortOrder !== undefined &&
    (!Number.isInteger(input.sortOrder) || input.sortOrder < 0 || input.sortOrder > 9999)
  ) {
    return { ok: false as const, issue: "invalid_sort_order" };
  }
  const status: MerchProductStatus =
    input.status ?? (input.isActive === false ? "DRAFT" : input.isActive === true ? "ACTIVE" : "DRAFT");
  if (!isMerchProductStatus(status)) {
    return { ok: false as const, issue: "invalid_status" };
  }
  const slug = await uniqueProductSlug(name);
  let resolvedSortOrder = input.sortOrder;
  if (resolvedSortOrder === undefined) {
    const last = await prisma.merchProduct.findFirst({
      where: { deletedAt: null },
      orderBy: [{ sortOrder: "desc" }, { createdAt: "desc" }],
      select: { sortOrder: true },
    });
    resolvedSortOrder = (last?.sortOrder ?? 0) + 10;
  }

  let variantsToCreate: Array<{
    sku: string;
    size: string;
    color: string;
    stock: number;
    isActive: boolean;
  }>;

  if (input.initialVariants && input.initialVariants.length > 0) {
    variantsToCreate = [];
    const seenCombos = new Set<string>();
    const seenSkus = new Set<string>();
    for (let index = 0; index < input.initialVariants.length; index += 1) {
      const row = input.initialVariants[index]!;
      if (!Number.isInteger(row.stock) || row.stock < 0) {
        return { ok: false as const, issue: "invalid_stock" };
      }
      const size = requireFilledMerchLabel(row.size);
      const color = requireFilledMerchLabel(row.color);
      if (!size || !color) {
        return { ok: false as const, issue: "variant_labels_required" };
      }
      const combo = variantCombinationKey(size, color);
      if (seenCombos.has(combo)) {
        return { ok: false as const, issue: "duplicate_combination" };
      }
      seenCombos.add(combo);
      const rawSku =
        row.sku?.trim() ||
        `${slug}-${color}-${size}`
          .normalize("NFD")
          .replace(/\p{M}/gu, "")
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "-");
      const sku = seenSkus.has(rawSku) ? `${rawSku}-${index + 1}` : rawSku;
      if (seenSkus.has(sku)) {
        return { ok: false as const, issue: "duplicate_sku" };
      }
      seenSkus.add(sku);
      const skuOwner = await prisma.merchProductVariant.findUnique({ where: { sku } });
      if (skuOwner) {
        return { ok: false as const, issue: "duplicate_sku" };
      }
      variantsToCreate.push({
        sku,
        size,
        color,
        stock: row.stock,
        isActive: row.isActive !== false,
      });
    }
  } else {
    const stock = input.defaultStock ?? 0;
    if (!Number.isInteger(stock) || stock < 0) {
      return { ok: false as const, issue: "invalid_stock" };
    }
    const size = requireFilledMerchLabel(input.defaultSize ?? MERCH_DEFAULT_SIZE);
    const color = requireFilledMerchLabel(input.defaultColor ?? MERCH_DEFAULT_COLOR);
    if (!size || !color) {
      return { ok: false as const, issue: "variant_labels_required" };
    }
    variantsToCreate = [
      {
        sku: `${slug.toUpperCase().replace(/-/g, "_")}-DEFAULT`,
        size,
        color,
        stock,
        isActive: true,
      },
    ];
  }

  const product = await prisma.merchProduct.create({
    data: {
      name,
      slug,
      description: input.description.trim(),
      creditPrice: input.creditPrice,
      status,
      sortOrder: resolvedSortOrder,
      variants: {
        create: variantsToCreate,
      },
    },
    include: { variants: true, images: true },
  });
  if (input.groupIds) {
    await replaceAudience("MERCH_PRODUCT", product.id, input.groupIds);
  }
  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_PRODUCT_CREATE",
    entityType: "MerchProduct",
    entityId: product.id,
    payload: {
      slug: product.slug,
      status: product.status,
      creditPrice: product.creditPrice,
      variantCount: variantsToCreate.length,
    },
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
  sortOrder?: number;
  isActive?: boolean;
  groupIds?: string[];
}) {
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.id)) {
    return { ok: false as const, issue: "not_found" };
  }
  const product = await prisma.merchProduct.findUnique({ where: { id: input.id } });
  if (!product) {
    return { ok: false as const, issue: "not_found" };
  }
  if (input.name !== undefined && !input.name.trim()) {
    return { ok: false as const, issue: "name_required" };
  }
  if (input.creditPrice !== undefined && (!Number.isInteger(input.creditPrice) || input.creditPrice < 0)) {
    return { ok: false as const, issue: "invalid_price" };
  }
  if (input.status !== undefined && !isMerchProductStatus(input.status)) {
    return { ok: false as const, issue: "invalid_status" };
  }
  if (
    input.sortOrder !== undefined &&
    (!Number.isInteger(input.sortOrder) || input.sortOrder < 0 || input.sortOrder > 9999)
  ) {
    return { ok: false as const, issue: "invalid_sort_order" };
  }
  const nextName = input.name !== undefined ? input.name.trim() : product.name;
  const nextStatus =
    input.status ??
    (input.isActive === true ? "ACTIVE" : input.isActive === false ? "DRAFT" : product.status);
  const updated = await prisma.merchProduct.update({
    where: { id: product.id },
    data: {
      name: nextName,
      description: input.description !== undefined ? input.description.trim() : product.description,
      creditPrice: input.creditPrice ?? product.creditPrice,
      status: nextStatus,
      sortOrder: input.sortOrder ?? product.sortOrder,
      slug: nextName !== product.name ? await uniqueProductSlug(nextName, product.id) : product.slug,
    },
    include: {
      variants: true,
      images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
    },
  });
  if (input.groupIds !== undefined) {
    await replaceAudience("MERCH_PRODUCT", product.id, input.groupIds);
  }
  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_PRODUCT_UPDATE",
    entityType: "MerchProduct",
    entityId: product.id,
    payload: {
      slug: updated.slug,
      name: updated.name,
      creditPrice: updated.creditPrice,
      status: updated.status,
      sortOrder: updated.sortOrder,
      groupIdsCount: input.groupIds?.length ?? null,
    },
  });
  return { ok: true as const, product: updated };
}

export async function reorderMerchProduct(input: {
  actor: CurrentUser;
  id: string;
  direction: "up" | "down";
  swapWithId?: string;
}) {
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.id)) {
    return { ok: false as const, issue: "not_found" };
  }
  const live = await prisma.merchProduct.findMany({
    where: { deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, sortOrder: true },
  });
  const currentIndex = live.findIndex((item) => item.id === input.id);
  if (currentIndex < 0) {
    return { ok: false as const, issue: "not_found" };
  }
  const targetIndex =
    input.swapWithId && isUuid(input.swapWithId)
      ? live.findIndex((item) => item.id === input.swapWithId)
      : input.direction === "up"
        ? currentIndex - 1
        : currentIndex + 1;
  if (targetIndex < 0 || targetIndex >= live.length || targetIndex === currentIndex) {
    return { ok: true as const, moved: false as const };
  }

  const ordered = [...live];
  const [movedItem] = ordered.splice(currentIndex, 1);
  if (!movedItem) {
    return { ok: true as const, moved: false as const };
  }
  ordered.splice(targetIndex, 0, movedItem);

  await prisma.$transaction(async (tx) => {
    for (let index = 0; index < ordered.length; index += 1) {
      const nextOrder = (index + 1) * 10;
      if (ordered[index]!.sortOrder !== nextOrder) {
        await tx.merchProduct.update({
          where: { id: ordered[index]!.id },
          data: { sortOrder: nextOrder },
        });
      }
    }
  });

  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_PRODUCT_REORDER",
    entityType: "MerchProduct",
    entityId: input.id,
    payload: { direction: input.direction, fromIndex: currentIndex, toIndex: targetIndex },
  });
  return { ok: true as const, moved: true as const };
}

export async function trashMerchProduct(input: { actor: CurrentUser; id: string }) {
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.id)) {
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
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.id)) {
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
  if (input.actor.role !== "ADMIN") {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.id)) {
    return { ok: false as const, issue: "not_found" };
  }
  const product = await prisma.merchProduct.findUnique({
    where: { id: input.id },
    include: {
      images: { select: { storagePath: true } },
      variants: { select: { imagePath: true } },
      _count: { select: { orderItems: true } },
    },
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
  const filesToDelete = new Set<string>();
  if (product.imagePath) {
    filesToDelete.add(product.imagePath);
  }
  for (const image of product.images) {
    filesToDelete.add(image.storagePath);
  }
  for (const variant of product.variants) {
    if (variant.imagePath) {
      filesToDelete.add(variant.imagePath);
    }
  }
  await prisma.contentAudience.deleteMany({
    where: { entityType: "MERCH_PRODUCT", entityId: product.id },
  });
  await prisma.merchProduct.delete({ where: { id: product.id } });
  for (const storagePath of filesToDelete) {
    if (!(await isStoragePathReferencedElsewhere(storagePath))) {
      await deleteMerchImage(storagePath);
    }
  }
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
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.productId)) {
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
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.productId) || !isUuid(input.variantId)) {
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
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.productId)) {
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

export async function addMerchProductImage(input: {
  actor: CurrentUser;
  productId: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  altText?: string | null;
}) {
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.productId)) {
    return { ok: false as const, issue: "not_found" };
  }
  const product = await prisma.merchProduct.findUnique({
    where: { id: input.productId },
    include: { images: { orderBy: { sortOrder: "desc" }, take: 1 } },
  });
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
  const nextSortOrder = product.images.length > 0 ? product.images[0]!.sortOrder + 1 : 0;
  const altText = input.altText?.trim().slice(0, 200) || null;
  const created = await prisma.$transaction(async (tx) => {
    const image = await tx.merchProductImage.create({
      data: {
        productId: product.id,
        storagePath,
        mimeType: validated.mimeType,
        altText,
        sortOrder: nextSortOrder,
      },
    });
    if (nextSortOrder === 0) {
      await tx.merchProduct.update({
        where: { id: product.id },
        data: { imagePath: storagePath },
      });
    }
    return image;
  });
  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_PRODUCT_IMAGE_ADD",
    entityType: "MerchProductImage",
    entityId: created.id,
    payload: { productId: product.id, mimeType: created.mimeType, sortOrder: created.sortOrder },
  });
  return {
    ok: true as const,
    image: {
      id: created.id,
      url: productGalleryImageUrl(product.id, created.id, true),
      mimeType: created.mimeType,
      altText: created.altText,
      sortOrder: created.sortOrder,
    },
    storagePath,
  };
}

export async function reorderMerchProductImages(input: {
  actor: CurrentUser;
  productId: string;
  imageIds?: string[];
  primaryImageId?: string;
}) {
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.productId)) {
    return { ok: false as const, issue: "not_found" };
  }
  const product = await prisma.merchProduct.findUnique({
    where: { id: input.productId },
    include: { images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
  });
  if (!product) {
    return { ok: false as const, issue: "not_found" };
  }
  if (product.images.length === 0) {
    return { ok: true as const, images: [] };
  }

  let orderedIds: string[];
  if (input.primaryImageId) {
    if (!isUuid(input.primaryImageId) || !product.images.some((img) => img.id === input.primaryImageId)) {
      return { ok: false as const, issue: "not_found" };
    }
    orderedIds = [
      input.primaryImageId,
      ...product.images.filter((img) => img.id !== input.primaryImageId).map((img) => img.id),
    ];
  } else if (input.imageIds && input.imageIds.length > 0) {
    const existingIds = new Set(product.images.map((img) => img.id));
    const uniqueRequested = [...new Set(input.imageIds)];
    if (
      uniqueRequested.length !== product.images.length ||
      !uniqueRequested.every((id) => isUuid(id) && existingIds.has(id))
    ) {
      return { ok: false as const, issue: "invalid_order" };
    }
    orderedIds = uniqueRequested;
  } else {
    return { ok: false as const, issue: "invalid_order" };
  }

  const byId = new Map(product.images.map((img) => [img.id, img]));
  const primaryStoragePath = byId.get(orderedIds[0]!)?.storagePath ?? null;

  await prisma.$transaction(async (tx) => {
    for (let index = 0; index < orderedIds.length; index += 1) {
      await tx.merchProductImage.update({
        where: { id: orderedIds[index]! },
        data: { sortOrder: index },
      });
    }
    await tx.merchProduct.update({
      where: { id: product.id },
      data: { imagePath: primaryStoragePath },
    });
  });

  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_PRODUCT_IMAGE_REORDER",
    entityType: "MerchProduct",
    entityId: product.id,
    payload: { orderedIds },
  });

  return {
    ok: true as const,
    images: orderedIds.map((id, index) => {
      const img = byId.get(id)!;
      return {
        id: img.id,
        url: productGalleryImageUrl(product.id, img.id, true),
        mimeType: img.mimeType,
        altText: img.altText,
        sortOrder: index,
      };
    }),
  };
}

export async function updateMerchProductImageAlt(input: {
  actor: CurrentUser;
  productId: string;
  imageId: string;
  altText: string | null;
}) {
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.productId) || !isUuid(input.imageId)) {
    return { ok: false as const, issue: "not_found" };
  }
  const existing = await prisma.merchProductImage.findFirst({
    where: { id: input.imageId, productId: input.productId },
  });
  if (!existing) {
    return { ok: false as const, issue: "not_found" };
  }
  const altText = input.altText?.trim().slice(0, 200) || null;
  const updated = await prisma.merchProductImage.update({
    where: { id: existing.id },
    data: { altText },
  });
  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_PRODUCT_IMAGE_UPDATE",
    entityType: "MerchProductImage",
    entityId: updated.id,
    payload: { productId: input.productId, altText: updated.altText },
  });
  return {
    ok: true as const,
    image: {
      id: updated.id,
      url: productGalleryImageUrl(input.productId, updated.id, true),
      mimeType: updated.mimeType,
      altText: updated.altText,
      sortOrder: updated.sortOrder,
    },
  };
}

export async function deleteMerchProductImage(input: {
  actor: CurrentUser;
  productId: string;
  imageId: string;
}) {
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.productId) || !isUuid(input.imageId)) {
    return { ok: false as const, issue: "not_found" };
  }
  const existing = await prisma.merchProductImage.findFirst({
    where: { id: input.imageId, productId: input.productId },
  });
  if (!existing) {
    return { ok: false as const, issue: "not_found" };
  }

  await prisma.$transaction(async (tx) => {
    await tx.merchProductImage.delete({ where: { id: existing.id } });
    const remaining = await tx.merchProductImage.findMany({
      where: { productId: input.productId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    for (let index = 0; index < remaining.length; index += 1) {
      if (remaining[index]!.sortOrder !== index) {
        await tx.merchProductImage.update({
          where: { id: remaining[index]!.id },
          data: { sortOrder: index },
        });
      }
    }
    await tx.merchProduct.update({
      where: { id: input.productId },
      data: { imagePath: remaining[0]?.storagePath ?? null },
    });
  });

  if (!(await isStoragePathReferencedElsewhere(existing.storagePath))) {
    await deleteMerchImage(existing.storagePath);
  }

  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_PRODUCT_IMAGE_DELETE",
    entityType: "MerchProductImage",
    entityId: existing.id,
    payload: { productId: input.productId },
  });

  return { ok: true as const };
}

export async function saveMerchProductImage(input: {
  actor: CurrentUser;
  productId: string;
  variantId?: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  altText?: string | null;
}) {
  if (!canManageMerchCatalog(input.actor)) {
    return { ok: false as const, issue: "forbidden" };
  }
  if (!isUuid(input.productId)) {
    return { ok: false as const, issue: "not_found" };
  }
  if (!input.variantId) {
    const added = await addMerchProductImage({
      actor: input.actor,
      productId: input.productId,
      fileName: input.fileName,
      mimeType: input.mimeType,
      bytes: input.bytes,
      altText: input.altText,
    });
    if (!added.ok) {
      return added;
    }
    await prisma.merchProduct.update({
      where: { id: input.productId },
      data: { imagePath: added.storagePath },
    });
    return { ok: true as const, storagePath: added.storagePath, image: added.image };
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
  if (!isUuid(input.variantId)) {
    return { ok: false as const, issue: "not_found" };
  }
  const variant = await prisma.merchProductVariant.findFirst({
    where: { id: input.variantId, productId: product.id },
  });
  if (!variant) {
    return { ok: false as const, issue: "not_found" };
  }
  const storagePath = buildMerchImageFileName(validated.extension);
  await saveMerchImage(storagePath, input.bytes);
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
  return { ok: true as const, storagePath };
}
