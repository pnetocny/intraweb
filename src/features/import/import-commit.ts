import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { isModuleEnabled } from "@/lib/modules";
import {
  canCreateImportedArticle,
  canCreateImportedDocument,
  canCreateImportedPage,
} from "@/lib/permissions";
import { isSafeLinkUrl } from "@/lib/safe-url";
import { uniqueNormalizedTags } from "@/lib/tags";
import { writeAuditLog } from "@/lib/audit";
import { revalidateManageSurfaces } from "@/lib/revalidate-portal";
import { createPage, validatePageParent } from "@/features/pages/page-service";
import { createArticle } from "@/features/news/article-service";
import { createDocumentFromUpload } from "@/features/documents/document-service";
import { validateUploadFile } from "@/lib/uploads";
import {
  buildImportBlockNoteBody,
  classifyLinkUrl,
  extractAndClassifyLinks,
} from "@/features/import/import-links";
import type {
  CommitImportItem,
  CommitImportRequest,
  CommitImportResponse,
} from "@/features/import/import-schema";

export type ImportAttachmentUpload = {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
};

export type CommitImportError = {
  code: "FORBIDDEN" | "MODULE_DISABLED" | "VALIDATION_ERROR";
  message?: string;
  details?: Array<{ field: string; issue: string }>;
};

export type CommitImportOutcome =
  | { ok: true; data: CommitImportResponse }
  | { ok: false; error: CommitImportError };

function isPageTarget(targetType: CommitImportItem["targetType"]): boolean {
  return targetType !== "NEW_ARTICLE";
}

function detectBatchParentCycles(items: CommitImportItem[]): boolean {
  const parentTempByClientId = new Map<string, string | null>();
  for (const item of items) {
    if (isPageTarget(item.targetType)) {
      parentTempByClientId.set(item.clientId, item.parentTempId ?? null);
    }
  }

  for (const [clientId] of parentTempByClientId) {
    const visited = new Set<string>([clientId]);
    let cursor = parentTempByClientId.get(clientId) ?? null;
    while (cursor) {
      if (visited.has(cursor)) {
        return true;
      }
      visited.add(cursor);
      cursor = parentTempByClientId.get(cursor) ?? null;
    }
  }
  return false;
}

function sortPagesTopologically(items: CommitImportItem[]): CommitImportItem[] {
  const pageItems = items.filter((item) => isPageTarget(item.targetType));
  const byId = new Map(pageItems.map((item) => [item.clientId, item]));
  const ordered: CommitImportItem[] = [];
  const visited = new Set<string>();

  const visit = (item: CommitImportItem) => {
    if (visited.has(item.clientId)) {
      return;
    }
    if (item.parentTempId && byId.has(item.parentTempId)) {
      visit(byId.get(item.parentTempId)!);
    }
    visited.add(item.clientId);
    ordered.push(item);
  };

  // Visit hubs first to keep sibling sort order intuitive
  for (const item of pageItems.filter((entry) => entry.targetType === "NEW_HUB")) {
    visit(item);
  }
  for (const item of pageItems) {
    visit(item);
  }
  return ordered;
}

export async function commitImportBatch(input: {
  user: CurrentUser;
  request: CommitImportRequest;
  attachments: ImportAttachmentUpload[];
}): Promise<CommitImportOutcome> {
  const { user, request, attachments } = input;

  if (request.items.length === 0 && attachments.length === 0) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Vyberte alespoň jednu položku k importu nebo přiložte dokument.",
        details: [{ field: "items", issue: "empty_selection" }],
      },
    };
  }

  const [newsEnabled, documentsEnabled] = await Promise.all([
    isModuleEnabled("news"),
    isModuleEnabled("documents"),
  ]);

  const hasPages = request.items.some((item) => isPageTarget(item.targetType));
  const hasArticles = request.items.some((item) => item.targetType === "NEW_ARTICLE");
  const hasAttachments = attachments.length > 0;

  // 1. Re-verify ModuleConfig and EditorPermission for every target type
  if (hasPages && !canCreateImportedPage(user)) {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN",
        message: "Nemáte oprávnění vytvářet nové stránky.",
      },
    };
  }

  if (hasArticles) {
    if (!newsEnabled) {
      return {
        ok: false,
        error: {
          code: "MODULE_DISABLED",
          message: "Modul Aktuality je vypnutý.",
        },
      };
    }
    if (!canCreateImportedArticle(user, newsEnabled)) {
      return {
        ok: false,
        error: {
          code: "FORBIDDEN",
          message: "Nemáte oprávnění vytvářet nové aktuality.",
        },
      };
    }
  }

  if (hasAttachments) {
    if (!documentsEnabled) {
      return {
        ok: false,
        error: {
          code: "MODULE_DISABLED",
          message: "Modul Dokumenty je vypnutý.",
        },
      };
    }
    if (!canCreateImportedDocument(user, documentsEnabled)) {
      return {
        ok: false,
        error: {
          code: "FORBIDDEN",
          message: "Nemáte oprávnění nahrávat dokumenty.",
        },
      };
    }
  }

  // 2. Validate unique clientIds, parent references, links, tags, categories, groups, attachments
  const pageClientIds = new Set<string>();
  const seenClientIds = new Set<string>();
  for (const item of request.items) {
    if (seenClientIds.has(item.clientId)) {
      return {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          details: [{ field: "items", issue: "duplicate_client_id" }],
        },
      };
    }
    seenClientIds.add(item.clientId);
    if (isPageTarget(item.targetType)) {
      pageClientIds.add(item.clientId);
    }
  }

  if (detectBatchParentCycles(request.items)) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Vazby nadřazených stránek v dávce tvoří cyklus.",
        details: [{ field: "parentTempId", issue: "cycle" }],
      },
    };
  }

  const [activeCategories, activeGroups] = await Promise.all([
    prisma.category.findMany({ where: { isActive: true }, select: { id: true } }),
    prisma.groupDefinition.findMany({ where: { isActive: true }, select: { id: true } }),
  ]);
  const activeCategoryIds = new Set(activeCategories.map((cat) => cat.id));
  const activeGroupIds = new Set(activeGroups.map((group) => group.id));
  const defaultCategoryId = activeCategories[0]?.id ?? null;

  for (let index = 0; index < request.items.length; index += 1) {
    const item = request.items[index]!;

    // Validate tags (max 5, non-empty normalized slug)
    const tagsCheck = uniqueNormalizedTags(item.tags);
    if (!tagsCheck.ok) {
      return {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            tagsCheck.issue === "max_tags"
              ? "Na jednu položku lze přiřadit nejvýše 5 štítků."
              : "Štítek musí obsahovat písmena nebo číslice.",
          details: [{ field: `items.${index}.tags`, issue: tagsCheck.issue }],
        },
      };
    }

    // Validate audience group IDs
    for (const groupId of item.groupIds) {
      if (!activeGroupIds.has(groupId)) {
        return {
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            details: [{ field: `items.${index}.groupIds`, issue: "invalid_group" }],
          },
        };
      }
    }

    // Validate kept links strictly with isSafeLinkUrl (BLOCKED_UNSAFE cannot be kept)
    for (const decision of item.linkDecisions) {
      const classified = classifyLinkUrl(decision.url);
      if (decision.action !== "remove") {
        if (!classified.safe || classified.kind === "BLOCKED_UNSAFE" || !isSafeLinkUrl(decision.url)) {
          return {
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: `Odkaz „${decision.url}“ je zablokovaný a nelze jej uložit.`,
              details: [{ field: `items.${index}.linkDecisions`, issue: "unsafe_url" }],
            },
          };
        }
      }
    }

    // Also verify no kept decision was silently missed for an unsafe link in markdown
    const extractedLinks = extractAndClassifyLinks(item.contentMarkdown);
    for (const detected of extractedLinks) {
      const matchingDecision = item.linkDecisions.find((d) => d.url.trim() === detected.url);
      if (matchingDecision && matchingDecision.action !== "remove" && !detected.safe) {
        return {
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            message: `Nebezpečný odkaz „${detected.url}“ nelze uložit.`,
            details: [{ field: `items.${index}.linkDecisions`, issue: "unsafe_url" }],
          },
        };
      }
    }

    if (item.targetType === "NEW_ARTICLE") {
      const resolvedCategoryId = item.categoryId ?? defaultCategoryId;
      if (!resolvedCategoryId || !activeCategoryIds.has(resolvedCategoryId)) {
        return {
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Aktualita musí mít zvolenou aktivní kategorii.",
            details: [{ field: `items.${index}.categoryId`, issue: "invalid_category" }],
          },
        };
      }
    } else {
      if (item.parentId && item.parentTempId) {
        return {
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            details: [{ field: `items.${index}.parentId`, issue: "ambiguous_parent" }],
          },
        };
      }
      if (item.parentTempId) {
        if (item.parentTempId === item.clientId || !pageClientIds.has(item.parentTempId)) {
          return {
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Vybraný nový rozcestník není součástí ukládané dávky.",
              details: [{ field: `items.${index}.parentTempId`, issue: "parent_not_found" }],
            },
          };
        }
      }
      if (item.parentId) {
        const parentCheck = await validatePageParent({ parentId: item.parentId });
        if (!parentCheck.ok) {
          return {
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Vybraná nadřazená stránka nebyla nalezena.",
              details: [{ field: `items.${index}.parentId`, issue: parentCheck.issue }],
            },
          };
        }
      }
    }
  }

  // Validate attachments upfront before writing anything
  let attachmentCategoryId: string | null = null;
  if (hasAttachments) {
    attachmentCategoryId = request.attachmentCategoryId ?? defaultCategoryId;
    if (!attachmentCategoryId || !activeCategoryIds.has(attachmentCategoryId)) {
      return {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Pro nahrání příloh je nutná aktivní kategorie dokumentů.",
          details: [{ field: "attachmentCategoryId", issue: "invalid_category" }],
        },
      };
    }
    const attachmentTagsCheck = uniqueNormalizedTags(request.attachmentTags);
    if (!attachmentTagsCheck.ok) {
      return {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          details: [{ field: "attachmentTags", issue: attachmentTagsCheck.issue }],
        },
      };
    }
    for (const groupId of request.attachmentGroupIds) {
      if (!activeGroupIds.has(groupId)) {
        return {
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            details: [{ field: "attachmentGroupIds", issue: "invalid_group" }],
          },
        };
      }
    }
    for (let index = 0; index < attachments.length; index += 1) {
      const file = attachments[index]!;
      const validFile = validateUploadFile({
        originalName: file.fileName,
        mimeType: file.mimeType,
        bytes: file.bytes,
      });
      if (!validFile.ok) {
        return {
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            message: `Příloha „${file.fileName}“ neprošla bezpečnostní kontrolou (povolené jsou PDF, DOCX, XLSX, TXT).`,
            details: validFile.errors.map((err) => ({
              field: `attachments.${index}`,
              issue: err.issue,
            })),
          },
        };
      }
    }
  }

  // 3. Create pages in topological order (NEW_HUB first, then subpages) — ALWAYS DRAFT
  const createdPages: CommitImportResponse["pages"] = [];
  const createdArticles: CommitImportResponse["articles"] = [];
  const createdDocuments: CommitImportResponse["documents"] = [];
  const tempIdToPageId = new Map<string, string>();
  let skippedUnsafeLinks = 0;

  const orderedPages = sortPagesTopologically(request.items);
  for (const item of orderedPages) {
    const built = buildImportBlockNoteBody({
      markdown: item.contentMarkdown,
      linkDecisions: item.linkDecisions,
    });
    if (!built.ok) {
      return {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          details: [{ field: item.clientId, issue: built.issue }],
        },
      };
    }
    skippedUnsafeLinks += built.removedCount;

    const resolvedParentId = item.parentTempId
      ? (tempIdToPageId.get(item.parentTempId) ?? null)
      : (item.parentId ?? null);

    const created = await createPage({
      user,
      title: item.title,
      slug: item.slug || undefined,
      body: built.blocks,
      groupIds: item.groupIds,
      parentId: resolvedParentId,
      isHub: item.targetType === "NEW_HUB",
    });
    if (!created.ok) {
      return {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          details: [{ field: item.clientId, issue: created.issue }],
        },
      };
    }

    tempIdToPageId.set(item.clientId, created.page.id);
    createdPages.push({
      id: created.page.id,
      clientId: item.clientId,
      title: created.page.title,
      slug: created.page.slug,
      status: "DRAFT",
      isHub: created.page.isHub,
      parentId: created.page.parentId,
      editHref: `/sprava/stranky/${created.page.id}`,
    });
  }

  // 4. Create articles — ALWAYS DRAFT, skipRagSync: true
  const articleItems = request.items.filter((item) => item.targetType === "NEW_ARTICLE");
  for (const item of articleItems) {
    const built = buildImportBlockNoteBody({
      markdown: item.contentMarkdown,
      linkDecisions: item.linkDecisions,
    });
    if (!built.ok) {
      return {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          details: [{ field: item.clientId, issue: built.issue }],
        },
      };
    }
    skippedUnsafeLinks += built.removedCount;

    const categoryId = item.categoryId ?? defaultCategoryId!;
    const created = await createArticle({
      user,
      title: item.title,
      slug: item.slug || undefined,
      perex: item.summary || item.title,
      body: built.blocks,
      categoryId,
      tags: item.tags,
      groupIds: item.groupIds,
      isMandatory: false,
      skipRagSync: true,
    });
    if (!created.ok) {
      return {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          details: [{ field: item.clientId, issue: created.issue }],
        },
      };
    }

    createdArticles.push({
      id: created.article.id,
      clientId: item.clientId,
      title: created.article.title,
      slug: created.article.slug,
      status: "DRAFT",
      editHref: `/sprava/aktuality/${created.article.id}`,
    });
  }

  // 5. Upload optional draft attachments via secure document upload — ALWAYS DRAFT, skipRagSync: true
  if (hasAttachments && attachmentCategoryId) {
    for (const file of attachments) {
      const titleFromFile = file.fileName.replace(/\.[^.]+$/, "").trim() || file.fileName;
      const uploaded = await createDocumentFromUpload({
        user,
        title: titleFromFile,
        description: "Importováno jako koncept z nástroje Import obsahu.",
        categoryId: attachmentCategoryId,
        tags: request.attachmentTags,
        groupIds: request.attachmentGroupIds,
        isQuickLink: false,
        originalName: file.fileName,
        mimeType: file.mimeType,
        bytes: file.bytes,
        publish: false,
        skipRagSync: true,
      });
      if (!uploaded.ok) {
        return {
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            details: uploaded.errors,
          },
        };
      }
      createdDocuments.push({
        id: uploaded.document.id,
        title: uploaded.document.title,
        fileName: uploaded.document.fileName,
        status: "DRAFT",
        manageHref: "/sprava/dokumenty",
      });
    }
  }

  // 6. Write AuditLog and revalidate portal surfaces
  await writeAuditLog({
    actorId: user.id,
    action: "CONTENT_IMPORT_COMMIT",
    entityType: "ImportBatch",
    entityId: createdPages[0]?.id ?? createdArticles[0]?.id ?? createdDocuments[0]?.id ?? null,
    payload: {
      mode: request.mode,
      pageIds: createdPages.map((page) => page.id),
      articleIds: createdArticles.map((article) => article.id),
      documentIds: createdDocuments.map((doc) => doc.id),
      counts: {
        pages: createdPages.length,
        articles: createdArticles.length,
        documents: createdDocuments.length,
      },
      skippedUnsafeLinks,
    },
  });

  revalidateManageSurfaces();

  return {
    ok: true,
    data: {
      pages: createdPages,
      articles: createdArticles,
      documents: createdDocuments,
      skippedUnsafeLinks,
    },
  };
}
