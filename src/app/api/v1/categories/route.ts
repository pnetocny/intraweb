import { apiSuccess } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { isErrorResponse, requireUser } from "@/lib/require-user";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const data = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: "asc" },
    select: { id: true, slug: true, name: true },
  });
  return apiSuccess({ data });
}
