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
    include: { variants: true },
  });
  const audiences = await loadAudienceMap(
    "MERCH_PRODUCT",
    products.map((product) => product.id),
  );
  return products.map((product) => ({
    ...product,
    variants: sortMerchVariants(product.variants),
    groupIds: [] as string[],
    audience: audiences.get(product.id) ?? [],
  }));
}

export async function createMerchProduct(input: {
  actor: CurrentUser;
  name: string;
  description: string;
  creditPrice: number;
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
  const slug = await uniqueProductSlug(name);
  const product = await prisma.merchProduct.create({
    data: {
      name,
      slug,
      description: input.description.trim(),
      creditPrice: input.creditPrice,
      isActive: input.isActive !== false,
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
    payload: { slug: product.slug },
  });
  return { ok: true as const, product };
}

export async function updateMerchProduct(input: {
  actor: CurrentUser;
  id: string;
  name?: string;
  description?: string;
  creditPrice?: number;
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
  const updated = await prisma.merchProduct.update({
    where: { id: product.id },
    data: {
      name: input.name?.trim() || product.name,
      description: input.description !== undefined ? input.description.trim() : product.description,
      creditPrice: input.creditPrice ?? product.creditPrice,
      isActive: input.isActive ?? product.isActive,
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
    payload: { slug: updated.slug },
  });
  return { ok: true as const, product: updated };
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
  return { ok: true as const, variant };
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
  } else {
    await prisma.merchProduct.update({
      where: { id: product.id },
      data: { imagePath: storagePath },
    });
  }
  return { ok: true as const, storagePath };
}
