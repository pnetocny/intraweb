import { apiSuccess } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { canAccessContent, type AccessGroup } from "@/lib/permissions";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const articles = await prisma.article.findMany({
    where: { deletedAt: null, status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    select: {
      id: true,
      title: true,
      slug: true,
      perex: true,
      version: true,
      isMandatory: true,
      publishedAt: true,
    },
  });

  const audiences = await prisma.contentAudience.findMany({
    where: {
      entityType: "ARTICLE",
      entityId: { in: articles.map((article) => article.id) },
    },
    include: { group: true },
  });

  const visible = articles.filter((article) => {
    const targetGroups: AccessGroup[] = audiences
      .filter((row) => row.entityId === article.id)
      .map((row) => ({
        category: row.group.category,
        code: row.group.code,
        isActive: row.group.isActive,
      }));

    return (
      canAccessContent({
        user,
        targetGroups,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }) === "ALLOW"
    );
  });

  return apiSuccess({ data: visible });
}
