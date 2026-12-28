import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { resolveTagForSave, uniqueNormalizedTags } from "@/lib/tags";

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

  await prisma.$transaction(async (tx) => {
    const articleLinks = await tx.articleTag.findMany({ where: { tagId: source.id } });
    for (const link of articleLinks) {
      await tx.articleTag.upsert({
        where: { articleId_tagId: { articleId: link.articleId, tagId: target.id } },
        update: {},
        create: { articleId: link.articleId, tagId: target.id },
      });
    }
    await tx.articleTag.deleteMany({ where: { tagId: source.id } });

    const documentLinks = await tx.documentTag.findMany({ where: { tagId: source.id } });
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

  return { ok: true };
}
