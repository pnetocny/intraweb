import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireAdmin, requireEditorAction } from "@/lib/require-editor";
import {
  permanentlyDeleteContent,
  permanentlyDeleteManyContent,
  restoreContentFromTrash,
  type TrashEntityType,
} from "@/features/admin/trash-service";
import { revalidateManageSurfaces, revalidatePageSurfaces, revalidatePollSurfaces } from "@/lib/revalidate-portal";

function isTrashEntityType(value: unknown): value is TrashEntityType {
  return value === "ARTICLE" || value === "DOCUMENT" || value === "PAGE" || value === "FORM" || value === "POLL";
}

function moduleFor(entityType: TrashEntityType): "news" | "documents" | null {
  if (entityType === "DOCUMENT" || entityType === "FORM") {
    return "documents";
  }
  if (entityType === "PAGE") {
    return null;
  }
  return "news";
}

function permissionModuleFor(entityType: TrashEntityType): "news" | "documents" | "pages" | "forms" {
  if (entityType === "DOCUMENT") {
    return "documents";
  }
  if (entityType === "FORM") {
    return "forms";
  }
  if (entityType === "PAGE") {
    return "pages";
  }
  return "news";
}

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || !isTrashEntityType(body.entityType)) {
    return apiError("VALIDATION_ERROR");
  }
  const ids = Array.isArray(body.ids)
    ? body.ids.filter((item): item is string => typeof item === "string")
    : [];
  const singleId = typeof body.id === "string" ? body.id : "";
  if (body.action !== "purge" && !singleId) {
    return apiError("VALIDATION_ERROR");
  }
  if (body.action === "purge" && !singleId && ids.length === 0) {
    return apiError("VALIDATION_ERROR");
  }
  const moduleKey = moduleFor(body.entityType);
  if (moduleKey) {
    const moduleCheck = await requireModule(moduleKey);
    if (isErrorResponse(moduleCheck)) {
      return moduleCheck;
    }
  }

  if (body.action === "restore") {
    const permission = requireEditorAction(user, permissionModuleFor(body.entityType), "canDelete");
    if (isErrorResponse(permission)) {
      return permission;
    }
    const restored = await restoreContentFromTrash({
      user,
      entityType: body.entityType,
      id: singleId,
    });
    if (!restored.ok) {
      return restored.issue === "forbidden" ? apiError("FORBIDDEN") : apiError("NOT_FOUND");
    }
    revalidateManageSurfaces();
    if (body.entityType === "PAGE") {
      revalidatePageSurfaces();
    }
    if (body.entityType === "POLL") {
      revalidatePollSurfaces();
    }
    return apiSuccess({ data: { id: singleId, restored: true } });
  }

  if (body.action === "purge") {
    const admin = requireAdmin(user);
    if (isErrorResponse(admin)) {
      return admin;
    }
    if (ids.length > 0) {
      const purgedMany = await permanentlyDeleteManyContent({
        user,
        entityType: body.entityType,
        ids,
      });
      if (!purgedMany.ok) {
        return apiError("FORBIDDEN");
      }
      revalidateManageSurfaces();
      if (body.entityType === "PAGE") {
        revalidatePageSurfaces();
      }
      if (body.entityType === "POLL") {
        revalidatePollSurfaces();
      }
      return apiSuccess({
        data: {
          purged: purgedMany.purged,
          skipped: purgedMany.skipped,
          errors: purgedMany.errors,
        },
      });
    }
    const purged = await permanentlyDeleteContent({
      user,
      entityType: body.entityType,
      id: singleId,
    });
    if (!purged.ok) {
      if (purged.issue === "forbidden") {
        return apiError("FORBIDDEN");
      }
      if (purged.issue === "not_in_trash") {
        return apiError("VALIDATION_ERROR", { details: [{ field: "id", issue: "not_in_trash" }] });
      }
      return apiError("NOT_FOUND");
    }
    revalidateManageSurfaces();
    if (body.entityType === "PAGE") {
      revalidatePageSurfaces();
    }
    if (body.entityType === "POLL") {
      revalidatePollSurfaces();
    }
    return apiSuccess({ data: { id: singleId, purged: true } });
  }

  return apiError("VALIDATION_ERROR", { details: [{ field: "action", issue: "unsupported" }] });
}
