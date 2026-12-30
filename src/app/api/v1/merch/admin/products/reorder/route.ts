import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { reorderMerchProduct } from "@/features/merch/merch-admin";
import { revalidateMerchSurfaces } from "@/lib/revalidate-portal";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (
    !isRecord(body) ||
    typeof body.id !== "string" ||
    (body.direction !== "up" && body.direction !== "down")
  ) {
    return apiError("VALIDATION_ERROR");
  }
  const result = await reorderMerchProduct({
    actor: user,
    id: body.id,
    direction: body.direction,
    swapWithId: typeof body.swapWithId === "string" ? body.swapWithId : undefined,
  });
  if (!result.ok) {
    return apiError(result.issue === "forbidden" ? "FORBIDDEN" : "NOT_FOUND");
  }
  revalidateMerchSurfaces();
  return apiSuccess({ data: { moved: result.moved } }, { cacheControl: NO_STORE_CACHE });
}
