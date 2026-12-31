import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { revalidateSectionHeroSurfaces } from "@/lib/revalidate-portal";
import { listAdminSectionHeroes, updateAdminSectionHero } from "@/lib/section-hero";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  const data = await listAdminSectionHeroes();
  return apiSuccess({ data }, { cacheControl: NO_STORE_CACHE });
}

export async function PATCH(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  const updated = await updateAdminSectionHero(user, body);
  if (!updated.ok) {
    if (updated.code === "FORBIDDEN") {
      return apiError("FORBIDDEN");
    }
    return apiError("VALIDATION_ERROR", {
      message: updated.message,
      details: updated.field ? [{ field: updated.field, issue: "invalid" }] : [],
    });
  }
  await writeAuditLog({
    actorId: user.id,
    action: "SECTION_HERO_UPDATE",
    entityType: "SiteSettings",
    entityId: "1",
    payload: {
      sectionKey: updated.data.key,
      hasHero: Boolean(updated.data.mediaId),
      heightPx: updated.data.heightPx,
      position: updated.data.position,
    },
  });
  revalidateSectionHeroSurfaces(updated.data.href);
  return apiSuccess({ data: updated.data }, { cacheControl: NO_STORE_CACHE });
}
