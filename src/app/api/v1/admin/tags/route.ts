import { apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { requireAdmin } from "@/lib/require-editor";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const admin = requireAdmin(user);
  if (isErrorResponse(admin)) {
    return admin;
  }
  const data = await prisma.tag.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: { select: { articles: true, documents: true } },
    },
  });
  return apiSuccess({ data }, { cacheControl: NO_STORE_CACHE });
}
