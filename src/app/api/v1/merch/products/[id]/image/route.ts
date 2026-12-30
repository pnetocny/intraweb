import { apiError } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { canViewMerchAdmin } from "@/features/merch/merch-admin";
import { getMerchProductImage } from "@/features/merch/merch-catalog";
import { isUuid } from "@/lib/uuid";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError("NOT_FOUND");
  }
  const url = new URL(req.url);
  const adminPreview = url.searchParams.get("view") === "adminPreview";
  if (adminPreview && !canViewMerchAdmin(user)) {
    return apiError("FORBIDDEN");
  }
  const image = await getMerchProductImage({
    user,
    productId: id,
    variantId: url.searchParams.get("variantId"),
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
