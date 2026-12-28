import { apiSuccess } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("people");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const url = new URL(req.url);
  const query = url.searchParams.get("q")?.trim() ?? "";

  const people = await prisma.user.findMany({
    where: {
      isActive: true,
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" } },
              { email: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      groups: {
        include: { group: { select: { category: true, code: true, name: true } } },
      },
    },
  });

  return apiSuccess({
    data: people.map((person) => ({
      id: person.id,
      name: person.name,
      email: person.email,
      role: person.role,
      groups: person.groups.map((membership) => membership.group),
    })),
  });
}
