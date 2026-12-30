import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import {
  canViewMerchAdmin,
  createMerchProduct,
  listManagedMerchProducts,
  type InitialMerchVariantInput,
} from "@/features/merch/merch-admin";
import { isMerchProductStatus } from "@/features/merch/merch-status";
import { revalidateMerchSurfaces } from "@/lib/revalidate-portal";

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function parseInitialVariants(value: unknown): InitialMerchVariantInput[] | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    return undefined;
  }
  const rows: InitialMerchVariantInput[] = [];
  for (const item of value) {
    if (!isRecord(item)) {
      continue;
    }
    rows.push({
      sku: typeof item.sku === "string" ? item.sku : undefined,
      size: typeof item.size === "string" ? item.size : undefined,
      color: typeof item.color === "string" ? item.color : undefined,
      stock: typeof item.stock === "number" ? item.stock : Number(item.stock ?? 0),
      isActive: typeof item.isActive === "boolean" ? item.isActive : true,
    });
  }
  return rows.length > 0 ? rows : undefined;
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
  return apiSuccess({ data: await listManagedMerchProducts() }, { cacheControl: NO_STORE_CACHE });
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
    sortOrder: typeof body.sortOrder === "number" ? body.sortOrder : undefined,
    isActive: typeof body.isActive === "boolean" ? body.isActive : undefined,
    groupIds: stringArray(body.groupIds),
    defaultStock: typeof body.defaultStock === "number" ? body.defaultStock : 0,
    defaultSize: typeof body.defaultSize === "string" ? body.defaultSize : undefined,
    defaultColor: typeof body.defaultColor === "string" ? body.defaultColor : undefined,
    initialVariants: parseInitialVariants(body.initialVariants),
  });
  if (!created.ok) {
    if (created.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    const message =
      created.issue === "duplicate_sku"
        ? "SKU varianty už existuje."
        : created.issue === "duplicate_combination"
          ? "Dvě varianty mají stejnou kombinaci barvy a velikosti."
          : created.issue === "invalid_price"
            ? "Cena v kreditech musí být celé nezáporné číslo."
            : undefined;
    return apiError("VALIDATION_ERROR", {
      message,
      details: [{ field: "product", issue: created.issue }],
    });
  }
  revalidateMerchSurfaces();
  return apiSuccess({ data: created.product }, { status: 201, cacheControl: NO_STORE_CACHE });
}
