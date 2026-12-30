import { apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { prisma } from "@/lib/db";
import { loadAudienceMap } from "@/lib/audience";
import { canAccessContent, hasEditorPermission } from "@/lib/permissions";
import { canManageGlobalQuickLinks } from "@/lib/quick-link-access";
import { isModuleEnabled } from "@/lib/modules";
import { canInlineDocument } from "@/lib/content-query";
import { extractPageOutline } from "@/features/pages/page-outline";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("dashboard");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const url = new URL(req.url);
  const requestedGlobal = url.searchParams.get("scope") === "GLOBAL" && canManageGlobalQuickLinks(user);

  const [newsEnabled, documentsEnabled, pagesRaw, documentsRaw, categories, tags] = await Promise.all([
    isModuleEnabled("news"),
    isModuleEnabled("documents"),
    prisma.page.findMany({
      where: { deletedAt: null, status: "PUBLISHED" },
      orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
      select: { id: true, slug: true, title: true, body: true },
    }),
    prisma.document.findMany({
      where: { deletedAt: null, status: "PUBLISHED" },
      orderBy: { title: "asc" },
      select: { id: true, title: true, fileName: true, mimeType: true },
    }),
    prisma.category.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      select: { slug: true, name: true },
    }),
    prisma.tag.findMany({
      orderBy: { name: "asc" },
      select: { slug: true, name: true },
    }),
  ]);

  const [pageAudiences, docAudiences] = await Promise.all([
    loadAudienceMap(
      "PAGE",
      pagesRaw.map((page) => page.id),
    ),
    documentsEnabled
      ? loadAudienceMap(
          "DOCUMENT",
          documentsRaw.map((doc) => doc.id),
        )
      : Promise.resolve(new Map()),
  ]);

  const canPreviewPages = requestedGlobal && (user.role === "ADMIN" || hasEditorPermission(user, "pages", "canView"));
  const pages = pagesRaw
    .filter((page) => {
      if (canPreviewPages) {
        return true;
      }
      return (
        canAccessContent({
          user,
          targetGroups: pageAudiences.get(page.id) ?? [],
          moduleEnabled: true,
          status: "PUBLISHED",
          view: "reader",
          moduleKey: "dashboard",
        }) === "ALLOW"
      );
    })
    .map((page) => ({
      id: page.id,
      slug: page.slug,
      title: page.title,
      headings: extractPageOutline(page.body),
      hasRestrictedAudience: (pageAudiences.get(page.id)?.length ?? 0) > 0,
    }));

  const canPreviewDocs =
    requestedGlobal && (user.role === "ADMIN" || hasEditorPermission(user, "documents", "canView"));
  const documents = documentsEnabled
    ? documentsRaw
        .filter((doc) => {
          if (canPreviewDocs) {
            return true;
          }
          return (
            canAccessContent({
              user,
              targetGroups: docAudiences.get(doc.id) ?? [],
              moduleEnabled: true,
              status: "PUBLISHED",
              view: "reader",
              moduleKey: "documents",
            }) === "ALLOW"
          );
        })
        .map((doc) => ({
          id: doc.id,
          title: doc.title,
          fileName: doc.fileName,
          mimeType: doc.mimeType,
          canInline: canInlineDocument(doc.mimeType, doc.fileName),
          hasRestrictedAudience: (docAudiences.get(doc.id)?.length ?? 0) > 0,
        }))
    : [];

  return apiSuccess(
    {
      data: {
        pages,
        documents,
        categories,
        tags,
        enabledModules: {
          news: newsEnabled,
          documents: documentsEnabled,
        },
      },
    },
    { cacheControl: NO_STORE_CACHE },
  );
}
