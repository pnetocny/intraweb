import { apiError, apiSuccess } from "@/lib/api-error";
import { isDevAuthEnabled } from "@/lib/auth-mode";
import { DEV_IDENTITIES } from "@/lib/dev-identities";

export async function GET() {
  if (!isDevAuthEnabled()) {
    return apiError("NOT_FOUND");
  }

  return apiSuccess({
    data: DEV_IDENTITIES.map((identity) => ({
      key: identity.key,
      email: identity.email,
      name: identity.name,
      role: identity.role,
    })),
  });
}
