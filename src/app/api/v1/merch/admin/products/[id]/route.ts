import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import {
  canViewMerchAdmin,
  getManagedMerchProduct,
  permanentlyDeleteMerchProduct,
} from "@/features/merch/merch-admin";
import { handleMerchProductPatch } from "@/features/merch/merch-http";
import { revalidateMerchSurfaces } from "@/lib/revalidate-portal";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  if (!canViewMerchAdmin(user)) {
    return apiError("FORBIDDEN");
  }
  const { id } = await context.params;
  const product = await getManagedMerchProduct(id);
  if (!product) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({ data: product }, { cacheControl: NO_STORE_CACHE });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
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
  return handleMerchProductPatch(user, id, body);
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
  const deleted = await permanentlyDeleteMerchProduct({ actor: user, id });
  if (!deleted.ok) {
    if (deleted.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    if (deleted.issue === "has_orders") {
      return apiError("CONFLICT", { message: deleted.message });
    }
    return apiError("NOT_FOUND");
  }
  revalidateMerchSurfaces();
  return apiSuccess({ data: { deleted: true } }, { cacheControl: NO_STORE_CACHE });
}
