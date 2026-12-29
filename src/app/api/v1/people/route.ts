import { apiSuccess } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { compareDirectoryPeople } from "@/lib/people-directory";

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
              { lastName: { contains: query, mode: "insensitive" } },
              { firstName: { contains: query, mode: "insensitive" } },
              { email: { contains: query, mode: "insensitive" } },
              { team: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      lastName: true,
      firstName: true,
      team: true,
      jobTitle: true,
      phone: true,
      managerId: true,
      image: true,
      email: true,
      role: true,
      groups: {
        include: { group: { select: { category: true, code: true, name: true } } },
      },
    },
  });

  people.sort(compareDirectoryPeople);

  return apiSuccess({
    data: people.map((person) => ({
      id: person.id,
      name: person.name,
      lastName: person.lastName,
      firstName: person.firstName,
      team: person.team,
      jobTitle: person.jobTitle,
      phone: person.phone,
      managerId: person.managerId,
      image: person.image,
      email: person.email,
      role: person.role,
      groups: person.groups.map((membership) => membership.group),
    })),
  });
}
