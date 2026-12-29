import { apiError, apiSuccess } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { canManageCategories } from "@/lib/permissions";
import { createCategory, listManagedCategories } from "@/features/taxonomy/category-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const url = new URL(req.url);
  if (url.searchParams.get("view") === "manage") {
    if (!canManageCategories(user)) {
      return apiError("FORBIDDEN");
    }
    return apiSuccess({ data: await listManagedCategories() });
  }

  const data = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: "asc" },
    select: { id: true, slug: true, name: true, colorToken: true },
  });
  return apiSuccess({ data });
}

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (!canManageCategories(user)) {
    return apiError("FORBIDDEN");
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  const created = await createCategory({
    user,
    name: body.name,
    description: body.description,
    colorToken: body.colorToken,
    sortOrder: typeof body.sortOrder === "number" ? body.sortOrder : undefined,
  });
  if (!created.ok) {
    if (created.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    return apiError("VALIDATION_ERROR", { details: [{ field: "name", issue: created.issue }] });
  }
  return apiSuccess({ data: created.category }, { status: 201 });
}
