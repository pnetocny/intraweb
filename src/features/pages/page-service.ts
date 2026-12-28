import { prisma } from "@/lib/db";
import { loadAudienceMap, replaceAudience } from "@/lib/audience";
import { EMPTY_BLOCKNOTE_BODY, parseBlockNoteBody, validateBlockNoteUrls } from "@/lib/blocknote-content";
import { canPreviewContent, canReadPublishedContent, filterReaderContent } from "@/lib/content-access";
import { slugifyTitle } from "@/lib/slug";
import type { CurrentUser } from "@/lib/current-user";
import type { Prisma } from "@/generated/prisma/client";
import { isUuid } from "@/lib/uuid";

export async function listReaderPages(user: CurrentUser) {
  const pages = await prisma.page.findMany({
    where: { deletedAt: null, status: "PUBLISHED" },
    orderBy: { title: "asc" },
  });
  const audiences = await loadAudienceMap(
    "PAGE",
    pages.map((page) => page.id),
  );
  return filterReaderContent({
    user,
    items: pages,
    audiences,
    moduleEnabled: true,
    moduleKey: "dashboard",
  });
}

export async function getReaderPageBySlug(user: CurrentUser, slug: string) {
  const page = await prisma.page.findFirst({ where: { slug, deletedAt: null } });
  if (!page) {
    return null;
  }
  const audiences = await loadAudienceMap("PAGE", [page.id]);
  if (
    !canReadPublishedContent({
      user,
      targetGroups: audiences.get(page.id) ?? [],
      moduleEnabled: true,
      status: page.status,
      moduleKey: "dashboard",
    })
  ) {
    return null;
  }
  return page;
}

export async function listManagedPages(user: CurrentUser) {
  const pages = await prisma.page.findMany({
    where: { deletedAt: null },
    orderBy: { updatedAt: "desc" },
  });
  const audiences = await loadAudienceMap(
    "PAGE",
    pages.map((page) => page.id),
  );
  return pages.filter((page) =>
    canPreviewContent({
      user,
      targetGroups: audiences.get(page.id) ?? [],
      moduleEnabled: true,
      status: page.status,
      moduleKey: "news",
    }),
  );
}

async function uniquePageSlug(base: string, excludeId?: string): Promise<string> {
  let slug = slugifyTitle(base);
  let suffix = 2;
  while (true) {
    const existing = await prisma.page.findUnique({ where: { slug } });
    if (!existing || existing.id === excludeId) {
      return slug;
    }
    slug = `${slugifyTitle(base)}-${suffix}`;
    suffix += 1;
  }
}

export async function createPage(input: {
  user: CurrentUser;
  title: string;
  body: unknown;
  groupIds: string[];
}) {
  const body = parseBlockNoteBody(input.body) ?? EMPTY_BLOCKNOTE_BODY;
  const urls = validateBlockNoteUrls(body);
  if (!urls.ok) {
    return { ok: false as const, issue: "unsafe_url" };
  }
  const page = await prisma.page.create({
    data: {
      title: input.title.trim(),
      slug: await uniquePageSlug(input.title),
      body: body as Prisma.InputJsonValue,
      authorId: input.user.id,
      status: "DRAFT",
    },
  });
  await replaceAudience("PAGE", page.id, input.groupIds);
  return { ok: true as const, page };
}

export async function updatePage(input: {
  user: CurrentUser;
  id: string;
  title?: string;
  body?: unknown;
  groupIds?: string[];
  status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
}) {
  if (!isUuid(input.id)) {
    return { ok: false as const, issue: "not_found" };
  }
  const page = await prisma.page.findFirst({ where: { id: input.id, deletedAt: null } });
  if (!page) {
    return { ok: false as const, issue: "not_found" };
  }
  const audiences = await loadAudienceMap("PAGE", [page.id]);
  if (
    !canPreviewContent({
      user: input.user,
      targetGroups: audiences.get(page.id) ?? [],
      moduleEnabled: true,
      status: page.status,
      moduleKey: "news",
    })
  ) {
    return { ok: false as const, issue: "not_found" };
  }

  let bodyJson: Prisma.InputJsonValue | undefined;
  if (input.body !== undefined) {
    const parsed = parseBlockNoteBody(input.body);
    if (!parsed) {
      return { ok: false as const, issue: "invalid_body" };
    }
    const urls = validateBlockNoteUrls(parsed);
    if (!urls.ok) {
      return { ok: false as const, issue: "unsafe_url" };
    }
    bodyJson = parsed as Prisma.InputJsonValue;
  }

  const updated = await prisma.page.update({
    where: { id: page.id },
    data: {
      title: input.title?.trim() ?? page.title,
      slug:
        input.title && input.title.trim() !== page.title
          ? await uniquePageSlug(input.title, page.id)
          : page.slug,
      body: bodyJson ?? (page.body as Prisma.InputJsonValue),
      status: input.status ?? page.status,
      publishedAt:
        (input.status ?? page.status) === "PUBLISHED" ? (page.publishedAt ?? new Date()) : page.publishedAt,
    },
  });
  if (input.groupIds) {
    await replaceAudience("PAGE", page.id, input.groupIds);
  }
  return { ok: true as const, page: updated };
}
