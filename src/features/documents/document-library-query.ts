import { documentFileKind, UNCATEGORIZED_CATEGORY_VALUE } from "@/lib/content-query";

export const DOCUMENT_LIBRARY_FILE_TYPES = ["PDF", "DOCX", "XLSX", "TXT"] as const;

export const DOCUMENT_LIBRARY_SORT_VALUES = [
  "nejnovejsi",
  "uprava",
  "nazev",
  "nazev-desc",
  "nejstarsi",
] as const;

export type DocumentLibrarySort = (typeof DOCUMENT_LIBRARY_SORT_VALUES)[number];

export const DOCUMENT_LIBRARY_SORT_DEFAULT_LABEL = "Nejnovější";

export const DOCUMENT_LIBRARY_SORT_OPTIONS: Array<{ value: Exclude<DocumentLibrarySort, "nejnovejsi">; label: string }> = [
  { value: "uprava", label: "Naposledy upravené" },
  { value: "nazev", label: "Název A–Z" },
  { value: "nazev-desc", label: "Název Z–A" },
  { value: "nejstarsi", label: "Nejstarší" },
];

export function parseDocumentLibrarySort(value: string): DocumentLibrarySort {
  if (
    value === "uprava" ||
    value === "nazev" ||
    value === "nazev-desc" ||
    value === "nejstarsi"
  ) {
    return value;
  }
  return "nejnovejsi";
}

function stripDiacritics(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export type FilterableReaderDocument = {
  id: string;
  title: string;
  description: string | null;
  fileName: string;
  mimeType: string;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
  category: { slug: string; name: string } | null;
  tags: Array<{ tag: { slug: string; name: string } }>;
};

export function matchesDocumentLibraryQuery(
  document: Pick<FilterableReaderDocument, "title" | "description" | "fileName" | "category" | "tags">,
  rawQuery: string,
): boolean {
  const query = rawQuery.trim();
  if (!query) {
    return true;
  }
  const haystack = [
    document.title,
    document.description ?? "",
    document.fileName,
    document.category?.name ?? "",
    ...document.tags.map((row) => row.tag.name),
  ].join(" ");

  const haystackLower = haystack.toLocaleLowerCase("cs-CZ");
  const queryLower = query.toLocaleLowerCase("cs-CZ");
  if (haystackLower.includes(queryLower)) {
    return true;
  }
  return stripDiacritics(haystackLower).includes(stripDiacritics(queryLower));
}

export function compareReaderDocuments(
  left: Pick<FilterableReaderDocument, "id" | "title" | "createdAt" | "updatedAt" | "publishedAt">,
  right: Pick<FilterableReaderDocument, "id" | "title" | "createdAt" | "updatedAt" | "publishedAt">,
  sort: DocumentLibrarySort,
): number {
  if (sort === "nazev") {
    const diff = left.title.localeCompare(right.title, "cs", { sensitivity: "base" });
    return diff !== 0 ? diff : left.id.localeCompare(right.id);
  }
  if (sort === "nazev-desc") {
    const diff = right.title.localeCompare(left.title, "cs", { sensitivity: "base" });
    return diff !== 0 ? diff : left.id.localeCompare(right.id);
  }
  if (sort === "uprava") {
    const diff = right.updatedAt.getTime() - left.updatedAt.getTime();
    if (diff !== 0) {
      return diff;
    }
    return left.title.localeCompare(right.title, "cs", { sensitivity: "base" });
  }
  const leftTime = (left.publishedAt ?? left.createdAt).getTime();
  const rightTime = (right.publishedAt ?? right.createdAt).getTime();
  if (sort === "nejstarsi") {
    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }
    return left.title.localeCompare(right.title, "cs", { sensitivity: "base" });
  }
  if (rightTime !== leftTime) {
    return rightTime - leftTime;
  }
  const updatedDiff = right.updatedAt.getTime() - left.updatedAt.getTime();
  if (updatedDiff !== 0) {
    return updatedDiff;
  }
  return left.title.localeCompare(right.title, "cs", { sensitivity: "base" });
}

export function filterAndSortReaderDocuments<T extends FilterableReaderDocument>(
  documents: ReadonlyArray<T>,
  options: {
    query?: string;
    categorySlug?: string;
    fileType?: string;
    sort?: DocumentLibrarySort;
  },
): T[] {
  const query = options.query?.trim() ?? "";
  const categorySlug = options.categorySlug?.trim() ?? "";
  const fileType = (options.fileType ?? "").trim().toUpperCase();
  const sort = options.sort ?? "nejnovejsi";
  const validFileType = (DOCUMENT_LIBRARY_FILE_TYPES as readonly string[]).includes(fileType);

  return documents
    .filter((document) => {
      if (categorySlug === UNCATEGORIZED_CATEGORY_VALUE) {
        if (document.category !== null) {
          return false;
        }
      } else if (categorySlug && document.category?.slug !== categorySlug) {
        return false;
      }
      if (validFileType && documentFileKind(document.mimeType, document.fileName) !== fileType) {
        return false;
      }
      if (query && !matchesDocumentLibraryQuery(document, query)) {
        return false;
      }
      return true;
    })
    .sort((left, right) => compareReaderDocuments(left, right, sort));
}
