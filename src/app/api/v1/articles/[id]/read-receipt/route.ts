import { apiError, apiSuccess } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { loadAudienceMap } from "@/lib/audience";
import { canReadPublishedContent } from "@/lib/content-access";
import { hashIp, readClientIp } from "@/lib/ip-hash";
import { writeAuditLog } from "@/lib/audit";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { revalidateMandatorySurfaces } from "@/lib/revalidate-portal";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const { id } = await context.params;
  const article = await prisma.article.findFirst({
    where: { id, deletedAt: null },
  });
  if (!article || !article.isMandatory) {
    return apiError("NOT_FOUND");
  }

  const audiences = await loadAudienceMap("ARTICLE", [article.id]);
  const allowed = canReadPublishedContent({
    user,
    targetGroups: audiences.get(article.id) ?? [],
    moduleEnabled: true,
    status: article.status,
    moduleKey: "news",
  });
  if (!allowed) {
    return apiError("NOT_FOUND");
  }

  const receipt = await prisma.readReceipt.upsert({
    where: {
      userId_articleId_articleVersion: {
        userId: user.id,
        articleId: article.id,
        articleVersion: article.version,
      },
    },
    update: {},
    create: {
      userId: user.id,
      articleId: article.id,
      articleVersion: article.version,
      userAgent: req.headers.get("user-agent"),
      ipHash: hashIp(readClientIp(req)),
    },
  });

  await writeAuditLog({
    actorId: user.id,
    action: "READ_RECEIPT_CONFIRM",
    entityType: "ReadReceipt",
    entityId: receipt.id,
    payload: { articleId: article.id, articleVersion: article.version },
  });

  revalidateMandatorySurfaces();
  return apiSuccess({ data: receipt });
}
