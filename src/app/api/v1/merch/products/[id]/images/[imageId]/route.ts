import { apiError } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { canViewMerchAdmin } from "@/features/merch/merch-admin";
import { getMerchProductGalleryImage } from "@/features/merch/merch-catalog";
import { isUuid } from "@/lib/uuid";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string; imageId: string }> },
) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id, imageId } = await context.params;
  if (!isUuid(id) || !isUuid(imageId)) {
    return apiError("NOT_FOUND");
  }
  const url = new URL(req.url);
  const adminPreview = url.searchParams.get("view") === "adminPreview";
  if (adminPreview && !canViewMerchAdmin(user)) {
    return apiError("FORBIDDEN");
  }
  const image = await getMerchProductGalleryImage({
    user,
    productId: id,
    imageId,
    adminPreview,
  });
  if (!image) {
    return apiError("NOT_FOUND");
  }
  return new Response(Uint8Array.from(image.bytes), {
    status: 200,
    headers: {
      "Content-Type": image.mimeType,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
