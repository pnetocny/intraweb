import { toCsv } from "@/lib/csv";
import { UNCATEGORIZED_CATEGORY_LABEL } from "@/lib/content-query";
import { formatPragueDateTime } from "@/lib/prague-time";
import { hasEditorPermission } from "@/lib/permissions";
import { listManagedArticles } from "@/features/news/article-service";
import { listManagedDocuments } from "@/features/documents/document-service";
import type { CurrentUser } from "@/lib/current-user";

export function canExportManagedContent(user: CurrentUser, moduleKey: "news" | "documents"): boolean {
  return user.role === "ADMIN" || hasEditorPermission(user, moduleKey, "canManage");
}

export async function buildArticlesCsv(input: {
  user: CurrentUser;
  trash?: boolean;
  status?: string;
  query?: string;
  ids?: string[];
}): Promise<string> {
  const articles = await listManagedArticles(input.user, { trash: input.trash === true });
  const idSet = input.ids ? new Set(input.ids.map((id) => id.toLowerCase())) : null;
  const query = input.query?.trim().toLocaleLowerCase("cs-CZ") ?? "";
  const rows = articles
    .filter((article) => {
      if (idSet && !idSet.has(article.id.toLowerCase())) {
        return false;
      }
      if (input.status && article.status !== input.status) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        article.title.toLocaleLowerCase("cs-CZ").includes(query) ||
        article.perex.toLocaleLowerCase("cs-CZ").includes(query)
      );
    })
    .map((article) => [
      article.title,
      article.slug,
      article.status,
      article.category?.name ?? UNCATEGORIZED_CATEGORY_LABEL,
      article.tags.map((row) => row.tag.name).join(", "),
      article.isMandatory ? "ano" : "ne",
      article.publishedAt ? formatPragueDateTime(article.publishedAt) : "",
      formatPragueDateTime(article.updatedAt),
      article.deletedAt ? formatPragueDateTime(article.deletedAt) : "",
    ]);

  return toCsv(
    ["Název", "Slug", "Stav", "Kategorie", "Štítky", "Povinné", "Publikováno", "Upraveno", "Smazáno"],
    rows,
  );
}

export async function buildDocumentsCsv(input: {
  user: CurrentUser;
  trash?: boolean;
  status?: string;
  query?: string;
  ids?: string[];
}): Promise<string> {
  const documents = await listManagedDocuments(input.user, { trash: input.trash === true });
  const idSet = input.ids ? new Set(input.ids.map((id) => id.toLowerCase())) : null;
  const query = input.query?.trim().toLocaleLowerCase("cs-CZ") ?? "";
  const rows = documents
    .filter((document) => {
      if (idSet && !idSet.has(document.id.toLowerCase())) {
        return false;
      }
      if (input.status && document.status !== input.status) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        document.title.toLocaleLowerCase("cs-CZ").includes(query) ||
        document.fileName.toLocaleLowerCase("cs-CZ").includes(query)
      );
    })
    .map((document) => [
      document.title,
      document.fileName,
      document.status,
      document.category?.name ?? UNCATEGORIZED_CATEGORY_LABEL,
      document.tags.map((row) => row.tag.name).join(", "),
      document.mimeType,
      String(document.byteSize),
      formatPragueDateTime(document.updatedAt),
      document.deletedAt ? formatPragueDateTime(document.deletedAt) : "",
    ]);

  return toCsv(
    ["Název", "Soubor", "Stav", "Kategorie", "Štítky", "MIME", "Velikost", "Upraveno", "Smazáno"],
    rows,
  );
}
