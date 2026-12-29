import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { normalizeTagSlug, resolveTagForSave, uniqueNormalizedTags } from "@/lib/tags";
import { syncArticleIndexSafe, syncDocumentIndexSafe } from "@/lib/rag/lifecycle";

export async function upsertTagsByNames(names: string[]): Promise<
  | { ok: true; tagIds: string[] }
  | { ok: false; issue: "max_tags" | "empty_slug" }
> {
  const unique = uniqueNormalizedTags(names);
  if (!unique.ok) {
    return unique;
  }

  const existing = await prisma.tag.findMany({
    select: { id: true, slug: true, name: true },
  });
  const tagIds: string[] = [];

  for (const candidate of unique.tags) {
    const resolved = resolveTagForSave(candidate.name, existing);
    const found = existing.find((tag) => tag.slug === resolved.slug);
    if (found) {
      tagIds.push(found.id);
      continue;
    }
    const created = await prisma.tag.create({
      data: { slug: resolved.slug, name: resolved.name },
    });
    existing.push({ id: created.id, slug: created.slug, name: created.name });
    tagIds.push(created.id);
  }

  return { ok: true, tagIds };
}

export async function replaceArticleTags(articleId: string, names: string[]) {
  const upserted = await upsertTagsByNames(names);
  if (!upserted.ok) {
    return upserted;
  }
  await prisma.articleTag.deleteMany({ where: { articleId } });
  if (upserted.tagIds.length > 0) {
    await prisma.articleTag.createMany({
      data: upserted.tagIds.map((tagId) => ({ articleId, tagId })),
    });
  }
  return upserted;
}

export async function replaceDocumentTags(documentId: string, names: string[]) {
  const upserted = await upsertTagsByNames(names);
  if (!upserted.ok) {
    return upserted;
  }
  await prisma.documentTag.deleteMany({ where: { documentId } });
  if (upserted.tagIds.length > 0) {
    await prisma.documentTag.createMany({
      data: upserted.tagIds.map((tagId) => ({ documentId, tagId })),
    });
  }
  return upserted;
}

export async function mergeTags(input: {
  sourceTagId: string;
  targetTagId: string;
  actorId: string;
}): Promise<{ ok: true } | { ok: false; issue: "same_tag" | "not_found" }> {
  if (input.sourceTagId === input.targetTagId) {
    return { ok: false, issue: "same_tag" };
  }

  const [source, target] = await Promise.all([
    prisma.tag.findUnique({ where: { id: input.sourceTagId } }),
    prisma.tag.findUnique({ where: { id: input.targetTagId } }),
  ]);
  if (!source || !target) {
    return { ok: false, issue: "not_found" };
  }

  const [articleLinks, documentLinks] = await Promise.all([
    prisma.articleTag.findMany({ where: { tagId: source.id } }),
    prisma.documentTag.findMany({ where: { tagId: source.id } }),
  ]);

  await prisma.$transaction(async (tx) => {
    for (const link of articleLinks) {
      await tx.articleTag.upsert({
        where: { articleId_tagId: { articleId: link.articleId, tagId: target.id } },
        update: {},
        create: { articleId: link.articleId, tagId: target.id },
      });
    }
    await tx.articleTag.deleteMany({ where: { tagId: source.id } });

    for (const link of documentLinks) {
      await tx.documentTag.upsert({
        where: { documentId_tagId: { documentId: link.documentId, tagId: target.id } },
        update: {},
        create: { documentId: link.documentId, tagId: target.id },
      });
    }
    await tx.documentTag.deleteMany({ where: { tagId: source.id } });
    await tx.tag.delete({ where: { id: source.id } });
  });

  await writeAuditLog({
    actorId: input.actorId,
    action: "TAG_MERGE",
    entityType: "Tag",
    entityId: target.id,
    payload: {
      sourceTagId: source.id,
      sourceSlug: source.slug,
      targetTagId: target.id,
      targetSlug: target.slug,
    },
  });

  await reindexTaggedContent({
    articleIds: articleLinks.map((link) => link.articleId),
    documentIds: documentLinks.map((link) => link.documentId),
    actorId: input.actorId,
  });

  return { ok: true };
}

async function reindexTaggedContent(input: {
  articleIds: string[];
  documentIds: string[];
  actorId: string;
}): Promise<void> {
  const articleIds = [...new Set(input.articleIds)];
  const documentIds = [...new Set(input.documentIds)];
  for (const articleId of articleIds) {
    await syncArticleIndexSafe(articleId, input.actorId);
  }
  for (const documentId of documentIds) {
    await syncDocumentIndexSafe(documentId, input.actorId);
  }
}

export async function createGlobalTag(input: {
  name: string;
  actorId: string;
}): Promise<
  | { ok: true; tag: { id: string; slug: string; name: string } }
  | { ok: false; issue: "empty_name" | "empty_slug" | "duplicate_slug" }
> {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, issue: "empty_name" };
  }
  const slug = normalizeTagSlug(name);
  if (!slug) {
    return { ok: false, issue: "empty_slug" };
  }
  const existing = await prisma.tag.findUnique({ where: { slug } });
  if (existing) {
    return { ok: false, issue: "duplicate_slug" };
  }
  const tag = await prisma.tag.create({ data: { slug, name } });
  await writeAuditLog({
    actorId: input.actorId,
    action: "TAG_CREATE",
    entityType: "Tag",
    entityId: tag.id,
    payload: { slug: tag.slug, name: tag.name },
  });
  return { ok: true, tag: { id: tag.id, slug: tag.slug, name: tag.name } };
}

export async function renameGlobalTag(input: {
  tagId: string;
  name: string;
  actorId: string;
}): Promise<
  | { ok: true; tag: { id: string; slug: string; name: string } }
  | { ok: false; issue: "not_found" | "empty_name" | "empty_slug" | "duplicate_slug" }
> {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, issue: "empty_name" };
  }
  const slug = normalizeTagSlug(name);
  if (!slug) {
    return { ok: false, issue: "empty_slug" };
  }
  const current = await prisma.tag.findUnique({
    where: { id: input.tagId },
    include: { articles: true, documents: true },
  });
  if (!current) {
    return { ok: false, issue: "not_found" };
  }
  if (slug !== current.slug) {
    const collision = await prisma.tag.findUnique({ where: { slug } });
    if (collision) {
      return { ok: false, issue: "duplicate_slug" };
    }
  }
  const tag = await prisma.tag.update({
    where: { id: current.id },
    data: { name, slug },
  });
  await writeAuditLog({
    actorId: input.actorId,
    action: "TAG_RENAME",
    entityType: "Tag",
    entityId: tag.id,
    payload: {
      previousName: current.name,
      previousSlug: current.slug,
      name: tag.name,
      slug: tag.slug,
    },
  });
  await reindexTaggedContent({
    articleIds: current.articles.map((row) => row.articleId),
    documentIds: current.documents.map((row) => row.documentId),
    actorId: input.actorId,
  });
  return { ok: true, tag: { id: tag.id, slug: tag.slug, name: tag.name } };
}

export async function deleteGlobalTag(input: {
  tagId: string;
  actorId: string;
}): Promise<
  | { ok: true; articleCount: number; documentCount: number }
  | { ok: false; issue: "not_found" }
> {
  const current = await prisma.tag.findUnique({
    where: { id: input.tagId },
    include: { articles: true, documents: true },
  });
  if (!current) {
    return { ok: false, issue: "not_found" };
  }
  const articleIds = current.articles.map((row) => row.articleId);
  const documentIds = current.documents.map((row) => row.documentId);
  await prisma.$transaction(async (tx) => {
    await tx.articleTag.deleteMany({ where: { tagId: current.id } });
    await tx.documentTag.deleteMany({ where: { tagId: current.id } });
    await tx.tag.delete({ where: { id: current.id } });
  });
  await writeAuditLog({
    actorId: input.actorId,
    action: "TAG_DELETE",
    entityType: "Tag",
    entityId: current.id,
    payload: {
      slug: current.slug,
      name: current.name,
      articleCount: articleIds.length,
      documentCount: documentIds.length,
    },
  });
  await reindexTaggedContent({
    articleIds,
    documentIds,
    actorId: input.actorId,
  });
  await stripTagFromChunkMetadata(current.slug, current.name);
  return { ok: true, articleCount: articleIds.length, documentCount: documentIds.length };
}

async function stripTagFromChunkMetadata(slug: string, name: string): Promise<void> {
  await prisma.$executeRaw`
    UPDATE "DocumentChunk"
    SET metadata = jsonb_set(
      jsonb_set(
        COALESCE(metadata, '{}'::jsonb),
        '{tagSlugs}',
        COALESCE(
          (
            SELECT jsonb_agg(value)
            FROM jsonb_array_elements_text(COALESCE(metadata->'tagSlugs', '[]'::jsonb)) AS value
            WHERE value <> ${slug}
          ),
          '[]'::jsonb
        )
      ),
      '{tagNames}',
      COALESCE(
        (
          SELECT jsonb_agg(value)
          FROM jsonb_array_elements_text(COALESCE(metadata->'tagNames', '[]'::jsonb)) AS value
          WHERE value <> ${name}
        ),
        '[]'::jsonb
      )
    )
    WHERE COALESCE(metadata->'tagSlugs', '[]'::jsonb) ? ${slug}
       OR COALESCE(metadata->'tagNames', '[]'::jsonb) ? ${name}
  `;
}

export async function deleteOrphanTagsBySlugs(slugs: string[]): Promise<number> {
  if (slugs.length === 0) {
    return 0;
  }
  const orphans = await prisma.tag.findMany({
    where: {
      slug: { in: slugs },
      articles: { none: {} },
      documents: { none: {} },
    },
    select: { id: true, slug: true, name: true },
  });
  for (const tag of orphans) {
    await prisma.tag.delete({ where: { id: tag.id } });
    await stripTagFromChunkMetadata(tag.slug, tag.name);
  }
  return orphans.length;
}

export async function listGlobalTags() {
  return prisma.tag.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { articles: true, documents: true } } },
  });
}
