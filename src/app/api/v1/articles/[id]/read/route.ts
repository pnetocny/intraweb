import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { loadAudienceMap } from "@/lib/audience";
import { canReadPublishedContent } from "@/lib/content-access";
import { prisma } from "@/lib/db";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { revalidateHomeSurfaces } from "@/lib/revalidate-portal";
import { isUuid } from "@/lib/uuid";
import { markArticleAsRead, unmarkArticleAsRead } from "@/features/news/article-read-service";

async function loadReadableOptionalArticle(req: Request, id: string): Promise<
  | { ok: false; error: Response }
  | {
      ok: true;
      user: Exclude<Awaited<ReturnType<typeof requireUser>>, Response>;
      article: { id: string; status: "DRAFT" | "PUBLISHED" | "ARCHIVED"; version: number; isMandatory: boolean };
    }
> {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return { ok: false, error: user };
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return { ok: false, error: moduleCheck };
  }
  if (!isUuid(id)) {
    return { ok: false, error: apiError("NOT_FOUND") };
  }
  const article = await prisma.article.findFirst({
    where: { id, deletedAt: null, status: "PUBLISHED" },
    select: { id: true, status: true, version: true, isMandatory: true },
  });
  if (!article) {
    return { ok: false, error: apiError("NOT_FOUND") };
  }
  const audiences = await loadAudienceMap("ARTICLE", [article.id]);
  if (
    !canReadPublishedContent({
      user,
      targetGroups: audiences.get(article.id) ?? [],
      moduleEnabled: true,
      status: article.status,
      moduleKey: "news",
    })
  ) {
    return { ok: false, error: apiError("NOT_FOUND") };
  }
  if (article.isMandatory) {
    return {
      ok: false,
      error: apiError("VALIDATION_ERROR", {
        message: "Povinné zprávy se potvrzují tlačítkem potvrzení přečtení.",
        details: [{ field: "articleId", issue: "mandatory_article" }],
      }),
    };
  }
  return { ok: true, user, article };
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const loaded = await loadReadableOptionalArticle(req, id);
  if (!loaded.ok) {
    return loaded.error;
  }
  await markArticleAsRead(loaded.user.id, loaded.article.id, loaded.article.version);
  revalidateHomeSurfaces();
  return apiSuccess({ data: { articleId: loaded.article.id, read: true } }, { cacheControl: NO_STORE_CACHE });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const loaded = await loadReadableOptionalArticle(req, id);
  if (!loaded.ok) {
    return loaded.error;
  }
  await unmarkArticleAsRead(loaded.user.id, loaded.article.id, loaded.article.version);
  revalidateHomeSurfaces();
  return apiSuccess({ data: { articleId: loaded.article.id, read: false } }, { cacheControl: NO_STORE_CACHE });
}
