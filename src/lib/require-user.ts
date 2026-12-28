import { apiError } from "@/lib/api-error";
import { getCurrentUser, type CurrentUser } from "@/lib/current-user";
import { isModuleEnabled, type ModuleKey } from "@/lib/modules";

export async function requireUser(req: Request): Promise<CurrentUser | Response> {
  const user = await getCurrentUser(req);
  if (!user) {
    return apiError("UNAUTHENTICATED");
  }
  return user;
}

export async function requireModule(moduleKey: ModuleKey): Promise<true | Response> {
  const enabled = await isModuleEnabled(moduleKey);
  if (!enabled) {
    return apiError("MODULE_DISABLED");
  }
  return true;
}

export function isErrorResponse(value: CurrentUser | true | Response): value is Response {
  return value instanceof Response;
}
