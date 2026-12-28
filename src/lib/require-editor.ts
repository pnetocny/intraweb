import { apiError } from "@/lib/api-error";
import { hasEditorPermission, type EditorAction } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/current-user";

export function requireEditorAction(
  user: CurrentUser,
  moduleKey: string,
  action: EditorAction,
): true | Response {
  if (user.role === "ADMIN" || hasEditorPermission(user, moduleKey, action)) {
    return true;
  }
  return apiError("FORBIDDEN");
}

export function requireAdmin(user: CurrentUser): true | Response {
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  return true;
}
