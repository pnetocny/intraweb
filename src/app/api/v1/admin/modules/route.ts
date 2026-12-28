import { apiError, apiSuccess } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { isModuleKey, MODULE_LABELS } from "@/lib/module-keys";
import { listModuleConfigs } from "@/lib/modules";
import { prisma } from "@/lib/db";
import { isErrorResponse, requireUser } from "@/lib/require-user";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }

  const data = await listModuleConfigs();
  return apiSuccess({
    data: data.map((row) => ({
      ...row,
      label: MODULE_LABELS[row.moduleKey],
    })),
  });
}

export async function PATCH(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "body", issue: "invalid_json" }],
    });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError("VALIDATION_ERROR");
  }

  const moduleKey = "moduleKey" in body && typeof body.moduleKey === "string" ? body.moduleKey : "";
  const enabled = "enabled" in body ? body.enabled : undefined;

  if (!isModuleKey(moduleKey) || typeof enabled !== "boolean") {
    return apiError("VALIDATION_ERROR", {
      details: [
        { field: "moduleKey", issue: "invalid_module" },
        { field: "enabled", issue: "invalid_boolean" },
      ],
    });
  }

  const updated = await prisma.moduleConfig.update({
    where: { moduleKey },
    data: { enabled, updatedById: user.id },
  });

  await writeAuditLog({
    actorId: user.id,
    action: "MODULE_CONFIG_UPDATE",
    entityType: "ModuleConfig",
    entityId: updated.id,
    payload: { moduleKey, enabled },
  });

  return apiSuccess({
    data: {
      moduleKey: updated.moduleKey,
      enabled: updated.enabled,
      sortOrder: updated.sortOrder,
    },
  });
}
