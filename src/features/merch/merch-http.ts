import { apiError, apiSuccess, NO_STORE_CACHE, type ApiErrorCode } from "@/lib/api-error";
import { isRecord } from "@/lib/json-body";
import { revalidateMerchSurfaces } from "@/lib/revalidate-portal";
import {
  restoreMerchProduct,
  trashMerchProduct,
  updateMerchProduct,
} from "@/features/merch/merch-admin";
import { isMerchProductStatus } from "@/features/merch/merch-status";
import type { MerchOrderFailure } from "@/features/merch/merch-orders";
import type { CurrentUser } from "@/lib/current-user";

export function merchFailureResponse(failure: MerchOrderFailure): Response {
  const code = failure.code as ApiErrorCode;
  return apiError(code, {
    message: failure.message,
    details: failure.details,
  });
}

function stringArray(value: unknown): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

export async function handleMerchProductPatch(user: CurrentUser, id: string, body: unknown): Promise<Response> {
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  if (body.action === "trash") {
    const trashed = await trashMerchProduct({ actor: user, id });
    if (!trashed.ok) {
      return apiError(trashed.issue === "forbidden" ? "FORBIDDEN" : "NOT_FOUND");
    }
    revalidateMerchSurfaces();
    return apiSuccess({ data: trashed.product }, { cacheControl: NO_STORE_CACHE });
  }
  if (body.action === "restore") {
    const restored = await restoreMerchProduct({ actor: user, id });
    if (!restored.ok) {
      return apiError(restored.issue === "forbidden" ? "FORBIDDEN" : "NOT_FOUND");
    }
    revalidateMerchSurfaces();
    return apiSuccess({ data: restored.product }, { cacheControl: NO_STORE_CACHE });
  }
  if (body.status !== undefined && (typeof body.status !== "string" || !isMerchProductStatus(body.status))) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "status", issue: "invalid_status" }] });
  }
  if (body.creditPrice !== undefined && typeof body.creditPrice !== "number") {
    return apiError("VALIDATION_ERROR", {
      message: "Cena v kreditech musí být celé nezáporné číslo.",
      details: [{ field: "creditPrice", issue: "invalid_price" }],
    });
  }
  if (body.sortOrder !== undefined && typeof body.sortOrder !== "number") {
    return apiError("VALIDATION_ERROR", {
      message: "Pořadí musí být celé číslo od 0 do 9999.",
      details: [{ field: "sortOrder", issue: "invalid_sort_order" }],
    });
  }
  const updated = await updateMerchProduct({
    actor: user,
    id,
    name: typeof body.name === "string" ? body.name : undefined,
    description: typeof body.description === "string" ? body.description : undefined,
    creditPrice: typeof body.creditPrice === "number" ? body.creditPrice : undefined,
    sortOrder: typeof body.sortOrder === "number" ? body.sortOrder : undefined,
    status: typeof body.status === "string" && isMerchProductStatus(body.status) ? body.status : undefined,
    isActive: typeof body.isActive === "boolean" ? body.isActive : undefined,
    groupIds: stringArray(body.groupIds),
  });
  if (!updated.ok) {
    if (updated.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    if (updated.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "product", issue: updated.issue }],
    });
  }
  revalidateMerchSurfaces();
  return apiSuccess({ data: updated.product }, { cacheControl: NO_STORE_CACHE });
}
