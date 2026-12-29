import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { canViewMerchAdmin, createMerchProduct, listManagedMerchProducts } from "@/features/merch/merch-admin";
import { isMerchProductStatus } from "@/features/merch/merch-status";

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

export async function GET(req: Request) {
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
  return apiSuccess({ data: await listManagedMerchProducts() });
}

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
  if (!isRecord(body) || typeof body.name !== "string") {
    return apiError("VALIDATION_ERROR", { details: [{ field: "name", issue: "required" }] });
  }
  const created = await createMerchProduct({
    actor: user,
    name: body.name,
    description: typeof body.description === "string" ? body.description : "",
    creditPrice: typeof body.creditPrice === "number" ? body.creditPrice : Number.NaN,
    status: typeof body.status === "string" && isMerchProductStatus(body.status) ? body.status : undefined,
    isActive: typeof body.isActive === "boolean" ? body.isActive : undefined,
    groupIds: stringArray(body.groupIds),
    defaultStock: typeof body.defaultStock === "number" ? body.defaultStock : 0,
    defaultSize: typeof body.defaultSize === "string" ? body.defaultSize : undefined,
    defaultColor: typeof body.defaultColor === "string" ? body.defaultColor : undefined,
  });
  if (!created.ok) {
    return created.issue === "forbidden" ? apiError("FORBIDDEN") : apiError("VALIDATION_ERROR");
  }
  return apiSuccess({ data: created.product }, { status: 201 });
}
