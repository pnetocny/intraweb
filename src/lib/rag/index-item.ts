import { prisma } from "@/lib/db";
import { loadAudienceMap } from "@/lib/audience";
import { getGeminiAdapter } from "@/lib/adapters/gemini";
import { readStoredFile } from "@/lib/uploads";
import { chunkText } from "@/lib/rag/chunk";
import { extractArticleText, extractDocumentText, extractPageText } from "@/lib/rag/extract";
import {
  deleteArticleChunks,
  deleteDocumentChunks,
  deletePageChunks,
  replaceArticleChunks,
  replaceDocumentChunks,
  replacePageChunks,
} from "@/lib/rag/store";
import { appendTaxonomyToContent, type RagTaxonomy } from "@/lib/rag/taxonomy";

async function embedChunks(contents: string[]): Promise<number[][]> {
  if (contents.length === 0) {
    return [];
  }
  return getGeminiAdapter().embed(contents, "document");
}

function withTaxonomyChunks(text: string, taxonomy: RagTaxonomy) {
  return chunkText(appendTaxonomyToContent(text, taxonomy));
}

export function composeDocumentIndexText(input: {
  title: string;
  description?: string | null;
  fileName: string;
  extractedText: string;
}): string {
  const headerParts = [
    input.title.trim(),
    input.description?.trim() ? input.description.trim() : "",
    input.fileName.trim() ? `Soubor: ${input.fileName.trim()}` : "",
  ].filter(Boolean);
  return [...headerParts, input.extractedText.trim()].filter(Boolean).join("\n\n");
}

export async function reindexArticle(articleId: string): Promise<{ indexed: number; skipped: boolean }> {
  const article = await prisma.article.findUnique({
    where: { id: articleId },
    include: {
      category: { select: { slug: true, name: true } },
      tags: { include: { tag: { select: { slug: true, name: true } } } },
    },
  });
  if (!article || article.deletedAt || article.status !== "PUBLISHED") {
    await deleteArticleChunks(articleId);
    return { indexed: 0, skipped: true };
  }

  const taxonomy: RagTaxonomy = {
    categorySlug: article.category?.slug ?? null,
    categoryName: article.category?.name ?? null,
    tags: article.tags.map((row) => ({ slug: row.tag.slug, name: row.tag.name })),
  };
  const text = extractArticleText({
    title: article.title,
    perex: article.perex,
    body: article.body,
  });
  const chunks = withTaxonomyChunks(text, taxonomy);
  const embeddings = await embedChunks(chunks.map((chunk) => chunk.content));
  await replaceArticleChunks(article.id, chunks, embeddings, taxonomy);
  return { indexed: chunks.length, skipped: false };
}

export async function reindexDocument(documentId: string): Promise<{ indexed: number; skipped: boolean }> {
  const document = await prisma.document.findUnique({
    where: { id: documentId },
    include: {
      category: { select: { slug: true, name: true } },
      tags: { include: { tag: { select: { slug: true, name: true } } } },
    },
  });
  if (!document || document.deletedAt || document.status !== "PUBLISHED") {
    await deleteDocumentChunks(documentId);
    return { indexed: 0, skipped: true };
  }

  const bytes = await readStoredFile(document.storagePath);
  if (!bytes) {
    throw new Error("Soubor dokumentu v úložišti chybí.");
  }
  const taxonomy: RagTaxonomy = {
    categorySlug: document.category?.slug ?? null,
    categoryName: document.category?.name ?? null,
    tags: document.tags.map((row) => ({ slug: row.tag.slug, name: row.tag.name })),
  };
  const extractedText = await extractDocumentText({
    fileName: document.fileName,
    mimeType: document.mimeType,
    bytes,
  });
  const fullText = composeDocumentIndexText({
    title: document.title,
    description: document.description,
    fileName: document.fileName,
    extractedText,
  });
  const chunks = withTaxonomyChunks(fullText, taxonomy);
  const embeddings = await embedChunks(chunks.map((chunk) => chunk.content));
  await replaceDocumentChunks(document.id, chunks, embeddings, taxonomy);
  return { indexed: chunks.length, skipped: false };
}

function sameOrUnrestrictedAudience(
  hubGroups: ReadonlyArray<{ category: string; code: string; isActive?: boolean }>,
  childGroups: ReadonlyArray<{ category: string; code: string; isActive?: boolean }>,
): boolean {
  const activeChild = childGroups.filter((g) => g.isActive !== false);
  if (activeChild.length === 0) {
    return true;
  }
  const activeHub = hubGroups.filter((g) => g.isActive !== false);
  if (activeHub.length === 0) {
    // Hub je veřejný pro všechny, podstránka má omezení -> fail-closed nevypsat podstránku do hubu.
    return false;
  }
  const hubKeys = new Set(activeHub.map((g) => `${g.category}:${g.code}`));
  const childKeys = new Set(activeChild.map((g) => `${g.category}:${g.code}`));
  if (hubKeys.size !== childKeys.size) {
    return false;
  }
  for (const key of childKeys) {
    if (!hubKeys.has(key)) {
      return false;
    }
  }
  return true;
}

function extractChildAddressLine(body: unknown): string {
  const plain = extractPageText({ title: "", body });
  const match = /(?:^|\n)\s*Adresa\s*:\s*([^\n]{3,140})/i.exec(plain);
  if (!match?.[1]) {
    return "";
  }
  return match[1]
    .replace(/\bmapa\b\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function reindexPage(pageId: string): Promise<{ indexed: number; skipped: boolean }> {
  const [page, siteSettings] = await Promise.all([
    prisma.page.findUnique({
      where: { id: pageId },
      select: {
        id: true,
        title: true,
        body: true,
        isHub: true,
        status: true,
        deletedAt: true,
        parent: { select: { title: true, status: true, deletedAt: true } },
      },
    }),
    prisma.siteSettings.findUnique({
      where: { id: 1 },
      select: { siteName: true },
    }),
  ]);
  if (!page || page.deletedAt || page.status !== "PUBLISHED") {
    await deletePageChunks(pageId);
    return { indexed: 0, skipped: true };
  }

  const sitePrefix = siteSettings?.siteName?.trim();
  const parentTitle =
    page.parent && page.parent.status === "PUBLISHED" && !page.parent.deletedAt
      ? page.parent.title.trim()
      : "";
  const headingParts = [sitePrefix, parentTitle, page.title.trim()].filter(Boolean);
  const bodyOnly = extractPageText({ title: "", body: page.body });
  let text = [headingParts.join(" — "), bodyOnly].filter(Boolean).join("\n\n");

  if (page.isHub) {
    const children = await prisma.page.findMany({
      where: {
        parentId: page.id,
        status: "PUBLISHED",
        deletedAt: null,
      },
      orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
      select: {
        id: true,
        title: true,
        slug: true,
        body: true,
      },
    });
    if (children.length > 0) {
      const audienceMap = await loadAudienceMap("PAGE", [page.id, ...children.map((c) => c.id)]);
      const hubAudience = audienceMap.get(page.id) ?? [];
      const visibleChildren = children.filter((child) =>
        sameOrUnrestrictedAudience(hubAudience, audienceMap.get(child.id) ?? []),
      );
      if (visibleChildren.length > 0) {
        const lines = visibleChildren.map((child) => {
          const address = extractChildAddressLine(child.body);
          return address
            ? `- ${child.title} (/stranky/${child.slug}) — Adresa: ${address}`
            : `- ${child.title} (/stranky/${child.slug})`;
        });
        text = `${text}\n\nPodstránky v sekci ${page.title} (celkem ${visibleChildren.length}):\n${lines.join("\n")}`;
      }
    }
  }

  const chunks = chunkText(text);
  const embeddings = await embedChunks(chunks.map((chunk) => chunk.content));
  await replacePageChunks(page.id, chunks, embeddings);
  return { indexed: chunks.length, skipped: false };
}
