import { apiSuccess } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { isErrorResponse, requireUser } from "@/lib/require-user";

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
    take: 20,
    select: { id: true, slug: true, name: true },
  });
  return apiSuccess({ data });
}
