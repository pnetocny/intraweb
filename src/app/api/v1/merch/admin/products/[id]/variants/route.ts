import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { generateMerchVariantMatrix, upsertMerchVariant } from "@/features/merch/merch-admin";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  if (body.matrix === true) {
    const generated = await generateMerchVariantMatrix({
      actor: user,
      productId: id,
      sizes: Array.isArray(body.sizes) ? body.sizes.filter((item): item is string => typeof item === "string") : [],
      colors: Array.isArray(body.colors) ? body.colors.filter((item): item is string => typeof item === "string") : [],
      stock: typeof body.stock === "number" ? body.stock : Number.NaN,
      skuPrefix: typeof body.skuPrefix === "string" ? body.skuPrefix : "",
    });
    if (!generated.ok) {
      return generated.issue === "not_found" ? apiError("NOT_FOUND") : apiError("VALIDATION_ERROR");
    }
    return apiSuccess({ data: generated.created }, { status: 201 });
  }
  const saved = await upsertMerchVariant({
    actor: user,
    productId: id,
    variantId: typeof body.variantId === "string" ? body.variantId : undefined,
    sku: typeof body.sku === "string" ? body.sku : "",
    size: typeof body.size === "string" ? body.size : null,
    color: typeof body.color === "string" ? body.color : null,
    stock: typeof body.stock === "number" ? body.stock : Number.NaN,
    isActive: typeof body.isActive === "boolean" ? body.isActive : undefined,
  });
  if (!saved.ok) {
    return saved.issue === "not_found" ? apiError("NOT_FOUND") : apiError("VALIDATION_ERROR");
  }
  return apiSuccess({ data: saved.variant }, { status: 201 });
}
