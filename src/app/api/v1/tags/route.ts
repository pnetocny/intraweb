import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { revalidateTagSurfaces } from "@/lib/revalidate-portal";
import { prisma } from "@/lib/db";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { createGlobalTag } from "@/lib/tag-store";
import { canCreateManagedTag } from "@/lib/permissions";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const url = new URL(req.url);
  const query = url.searchParams.get("q")?.trim() ?? "";
  const data = await prisma.tag.findMany({
    where: query
      ? {
          OR: [
            { name: { contains: query, mode: "insensitive" } },
            { slug: { contains: query, mode: "insensitive" } },
          ],
        }
      : {},
    orderBy: { name: "asc" },
    take: query ? 20 : 100,
    select: { id: true, slug: true, name: true },
  });
  return apiSuccess({ data }, { cacheControl: NO_STORE_CACHE });
}

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (!canCreateManagedTag(user)) {
    return apiError("FORBIDDEN");
  }

  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || typeof body.name !== "string") {
    return apiError("VALIDATION_ERROR", { details: [{ field: "name", issue: "required" }] });
  }

  const result = await createGlobalTag({ name: body.name, actorId: user.id });
  if (!result.ok) {
    if (result.issue === "duplicate_slug") {
      return apiError("CONFLICT", {
        message: "Štítek se stejným slugem už existuje.",
        details: [{ field: "name", issue: "duplicate_slug" }],
      });
    }
    return apiError("VALIDATION_ERROR", { details: [{ field: "name", issue: result.issue }] });
  }
  revalidateTagSurfaces();
  return apiSuccess({ data: result.tag });
}
