import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import {
  permanentlyDeleteMerchProduct,
  restoreMerchProduct,
  trashMerchProduct,
  updateMerchProduct,
} from "@/features/merch/merch-admin";
import { isMerchProductStatus } from "@/features/merch/merch-status";

function stringArray(value: unknown): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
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
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  if (body.action === "trash") {
    const trashed = await trashMerchProduct({ actor: user, id });
    if (!trashed.ok) {
      return apiError("NOT_FOUND");
    }
    return apiSuccess({ data: trashed.product });
  }
  if (body.action === "restore") {
    const restored = await restoreMerchProduct({ actor: user, id });
    if (!restored.ok) {
      return apiError("NOT_FOUND");
    }
    return apiSuccess({ data: restored.product });
  }
  const updated = await updateMerchProduct({
    actor: user,
    id,
    name: typeof body.name === "string" ? body.name : undefined,
    description: typeof body.description === "string" ? body.description : undefined,
    creditPrice: typeof body.creditPrice === "number" ? body.creditPrice : undefined,
    status: typeof body.status === "string" && isMerchProductStatus(body.status) ? body.status : undefined,
    isActive: typeof body.isActive === "boolean" ? body.isActive : undefined,
    groupIds: stringArray(body.groupIds),
  });
  if (!updated.ok) {
    return updated.issue === "not_found" ? apiError("NOT_FOUND") : apiError("VALIDATION_ERROR");
  }
  return apiSuccess({ data: updated.product });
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
  return apiSuccess({ data: { deleted: true } });
}
