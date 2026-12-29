import { apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { listEnabledModules } from "@/lib/modules";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { searchPortal } from "@/lib/search";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const url = new URL(req.url);
  const query = url.searchParams.get("q") ?? "";
  const enabledModules = await listEnabledModules();
  const data = await searchPortal({ user, query, enabledModules });
  return apiSuccess({ data }, { cacheControl: NO_STORE_CACHE });
}
