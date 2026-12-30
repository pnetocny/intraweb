import { prisma } from "@/lib/db";
import { loadAudienceMap } from "@/lib/audience";
import { canReadPublishedContent, filterReaderContent } from "@/lib/content-access";
import { isModuleEnabled } from "@/lib/modules";
import type { CurrentUser } from "@/lib/current-user";
import { hasEditorPermission } from "@/lib/permissions";
import { merchImageMimeType, readMerchImage } from "@/features/merch/merch-uploads";
import { sortMerchVariants } from "@/features/merch/merch-pricing";
import { isReaderVisibleMerchProduct } from "@/features/merch/merch-status";
import { isUuid } from "@/lib/uuid";

export type MerchProductImagePublic = {
  id: string;
  url: string;
  altText: string | null;
  sortOrder: number;
};

export type MerchVariantPublic = {
  id: string;
  sku: string;
  size: string | null;
  color: string | null;
  stock: number;
  isActive: boolean;
  imageUrl: string | null;
};

export type MerchProductPublic = {
  id: string;
  name: string;
  slug: string;
  description: string;
  creditPrice: number;
  isActive: boolean;
  imageUrl: string | null;
  images: MerchProductImagePublic[];
  variants: MerchVariantPublic[];
};

const READER_PRODUCT_WHERE = { status: "ACTIVE" as const, deletedAt: null };

function canAdminPreviewMerch(user: CurrentUser): boolean {
  return (
    user.role === "ADMIN" ||
    hasEditorPermission(user, "merch", "canView") ||
    hasEditorPermission(user, "merch", "canManage")
  );
}

function legacyImageUrl(productId: string, variantId?: string | null, hasImage?: boolean): string | null {
  if (!hasImage) {
    return null;
  }
  const suffix = variantId ? `?variantId=${encodeURIComponent(variantId)}` : "";
  return `/api/v1/merch/products/${productId}/image${suffix}`;
}

export function productGalleryImageUrl(productId: string, imageId: string, adminPreview = false): string {
  const base = `/api/v1/merch/products/${productId}/images/${imageId}`;
  return adminPreview ? `${base}?view=adminPreview` : base;
}

function toPublicProduct(product: {
  id: string;
  name: string;
  slug: string;
  description: string;
  creditPrice: number;
  status: string;
  deletedAt: Date | null;
  imagePath: string | null;
  images: Array<{
    id: string;
    altText: string | null;
    sortOrder: number;
  }>;
  variants: Array<{
    id: string;
    sku: string;
    size: string | null;
    color: string | null;
    stock: number;
    isActive: boolean;
    imagePath: string | null;
  }>;
}): MerchProductPublic {
  const gallery: MerchProductImagePublic[] =
    product.images.length > 0
      ? product.images.map((image) => ({
          id: image.id,
          url: productGalleryImageUrl(product.id, image.id),
          altText: image.altText,
          sortOrder: image.sortOrder,
        }))
      : product.imagePath
        ? [
            {
              id: "primary",
              url: `/api/v1/merch/products/${product.id}/image`,
              altText: product.name,
              sortOrder: 0,
            },
          ]
        : [];
  const hasPrimaryImage = gallery.length > 0 || Boolean(product.imagePath);
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    creditPrice: product.creditPrice,
    isActive: isReaderVisibleMerchProduct(product),
    imageUrl: gallery[0]?.url ?? legacyImageUrl(product.id, null, Boolean(product.imagePath)),
    images: gallery,
    variants: sortMerchVariants(product.variants).map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      size: variant.size,
      color: variant.color,
      stock: variant.stock,
      isActive: variant.isActive,
      imageUrl: variant.imagePath
        ? legacyImageUrl(product.id, variant.id, true)
        : gallery[0]?.url ?? legacyImageUrl(product.id, variant.id, hasPrimaryImage),
    })),
  };
}

export async function listReaderMerchProducts(user: CurrentUser): Promise<MerchProductPublic[]> {
  if (!(await isModuleEnabled("merch"))) {
    return [];
  }
  const products = await prisma.merchProduct.findMany({
    where: READER_PRODUCT_WHERE,
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      images: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true, altText: true, sortOrder: true },
      },
      variants: {
        where: { isActive: true },
        orderBy: [{ color: "asc" }, { size: "asc" }],
      },
    },
  });
  const audiences = await loadAudienceMap(
    "MERCH_PRODUCT",
    products.map((product) => product.id),
  );
  const visible = filterReaderContent({
    user,
    items: products.map((product) => ({ ...product, status: "PUBLISHED" as const })),
    audiences,
    moduleEnabled: true,
    moduleKey: "merch",
  });
  return visible.map(toPublicProduct);
}

export async function getReaderMerchProductBySlug(
  user: CurrentUser,
  slug: string,
): Promise<MerchProductPublic | null> {
  if (!(await isModuleEnabled("merch"))) {
    return null;
  }
  const product = await prisma.merchProduct.findFirst({
    where: { slug, ...READER_PRODUCT_WHERE },
    include: {
      images: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true, altText: true, sortOrder: true },
      },
      variants: {
        where: { isActive: true },
        orderBy: [{ color: "asc" }, { size: "asc" }],
      },
    },
  });
  if (!product) {
    return null;
  }
  const audiences = await loadAudienceMap("MERCH_PRODUCT", [product.id]);
  if (
    !canReadPublishedContent({
      user,
      targetGroups: audiences.get(product.id) ?? [],
      moduleEnabled: true,
      status: "PUBLISHED",
      moduleKey: "merch",
    })
  ) {
    return null;
  }
  return toPublicProduct(product);
}

export async function getReaderMerchProductById(user: CurrentUser, id: string) {
  const product = await prisma.merchProduct.findFirst({
    where: { id, ...READER_PRODUCT_WHERE },
    select: { slug: true },
  });
  if (!product) {
    return null;
  }
  return getReaderMerchProductBySlug(user, product.slug);
}

export async function canReaderAccessMerchProduct(user: CurrentUser, productId: string): Promise<boolean> {
  if (!(await isModuleEnabled("merch"))) {
    return false;
  }
  const product = await prisma.merchProduct.findFirst({
    where: { id: productId, ...READER_PRODUCT_WHERE },
    select: { id: true },
  });
  if (!product) {
    return false;
  }
  const audiences = await loadAudienceMap("MERCH_PRODUCT", [product.id]);
  return canReadPublishedContent({
    user,
    targetGroups: audiences.get(product.id) ?? [],
    moduleEnabled: true,
    status: "PUBLISHED",
    moduleKey: "merch",
  });
}

export async function getMerchProductImage(input: {
  user: CurrentUser;
  productId: string;
  variantId?: string | null;
  adminPreview: boolean;
}): Promise<{ bytes: Buffer; mimeType: string } | null> {
  if (!isUuid(input.productId)) {
    return null;
  }
  const product = await prisma.merchProduct.findUnique({
    where: { id: input.productId },
    include: {
      variants: true,
      images: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        take: 1,
      },
    },
  });
  if (!product) {
    return null;
  }
  if (!input.adminPreview) {
    const allowed = await canReaderAccessMerchProduct(input.user, product.id);
    if (!allowed) {
      return null;
    }
  } else if (!canAdminPreviewMerch(input.user)) {
    return null;
  }

  let storagePath = product.images[0]?.storagePath ?? product.imagePath;
  if (input.variantId) {
    const variant = product.variants.find((item) => item.id === input.variantId);
    if (!variant) {
      return null;
    }
    if (!input.adminPreview && !variant.isActive) {
      return null;
    }
    storagePath = variant.imagePath ?? storagePath;
  }
  if (!storagePath) {
    return null;
  }
  const bytes = await readMerchImage(storagePath);
  const mimeType = merchImageMimeType(storagePath);
  if (!bytes || !mimeType) {
    return null;
  }
  return { bytes, mimeType };
}

export async function getMerchProductGalleryImage(input: {
  user: CurrentUser;
  productId: string;
  imageId: string;
  adminPreview: boolean;
}): Promise<{ bytes: Buffer; mimeType: string } | null> {
  if (!isUuid(input.productId) || !isUuid(input.imageId)) {
    return null;
  }
  const image = await prisma.merchProductImage.findFirst({
    where: { id: input.imageId, productId: input.productId },
  });
  if (!image) {
    return null;
  }
  if (!input.adminPreview) {
    const allowed = await canReaderAccessMerchProduct(input.user, input.productId);
    if (!allowed) {
      return null;
    }
  } else if (!canAdminPreviewMerch(input.user)) {
    return null;
  }
  const bytes = await readMerchImage(image.storagePath);
  const mimeType = merchImageMimeType(image.storagePath);
  if (!bytes || !mimeType) {
    return null;
  }
  return { bytes, mimeType };
}
