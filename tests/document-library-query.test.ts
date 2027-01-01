import { describe, expect, it } from "vitest";
import {
  filterAndSortReaderDocuments,
  matchesDocumentLibraryQuery,
  parseDocumentLibrarySort,
  type FilterableReaderDocument,
} from "@/features/documents/document-library-query";

const SAMPLE_DOCS: FilterableReaderDocument[] = [
  {
    id: "doc-1",
    title: "Číselník poboček",
    description: "Přehled lokalit ve Zlíně a Brně",
    fileName: "ciselnik-pobocek.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    createdAt: new Date("2026-01-10T10:00:00Z"),
    updatedAt: new Date("2026-03-15T10:00:00Z"),
    publishedAt: new Date("2026-01-12T10:00:00Z"),
    category: { slug: "hr", name: "HR" },
    tags: [{ tag: { slug: "pobocky", name: "Pobočky" } }],
  },
  {
    id: "doc-2",
    title: "Bezpečnostní směrnice BOZP",
    description: "Povinné školení pro všechny zaměstnance",
    fileName: "smernice-bozp-2026.pdf",
    mimeType: "application/pdf",
    createdAt: new Date("2026-02-01T10:00:00Z"),
    updatedAt: new Date("2026-02-05T10:00:00Z"),
    publishedAt: new Date("2026-02-01T10:00:00Z"),
    category: { slug: "bozp", name: "BOZP" },
    tags: [{ tag: { slug: "skoleni", name: "Školení" } }],
  },
  {
    id: "doc-3",
    title: "Akční plán IT",
    description: null,
    fileName: "plan-it.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    createdAt: new Date("2026-03-01T10:00:00Z"),
    updatedAt: new Date("2026-03-01T10:00:00Z"),
    publishedAt: new Date("2026-03-01T10:00:00Z"),
    category: { slug: "it", name: "IT" },
    tags: [],
  },
];

describe("vyhledávání a řazení v knihovně dokumentů (/dokumenty)", () => {
  it("parsuje povolené režimy řazení a spadne bezpečně na nejnovejsi", () => {
    expect(parseDocumentLibrarySort("")).toBe("nejnovejsi");
    expect(parseDocumentLibrarySort("neznamy")).toBe("nejnovejsi");
    expect(parseDocumentLibrarySort("uprava")).toBe("uprava");
    expect(parseDocumentLibrarySort("nazev")).toBe("nazev");
    expect(parseDocumentLibrarySort("nazev-desc")).toBe("nazev-desc");
    expect(parseDocumentLibrarySort("nejstarsi")).toBe("nejstarsi");
  });

  it("hledá bez ohledu na velikost písmen i diakritiku v názvu, popisu, názvu souboru, kategorii i štítcích", () => {
    expect(matchesDocumentLibraryQuery(SAMPLE_DOCS[1]!, "smernice")).toBe(true);
    expect(matchesDocumentLibraryQuery(SAMPLE_DOCS[1]!, "ŠKOLENÍ")).toBe(true);
    expect(matchesDocumentLibraryQuery(SAMPLE_DOCS[0]!, "zline")).toBe(true);
    expect(matchesDocumentLibraryQuery(SAMPLE_DOCS[0]!, "ciselnik-pobocek")).toBe(true);
    expect(matchesDocumentLibraryQuery(SAMPLE_DOCS[2]!, "neexistujici")).toBe(false);
  });

  it("řadí podle nejnovějších, nejstarších, poslední úpravy a názvu A–Z / Z–A", () => {
    expect(
      filterAndSortReaderDocuments(SAMPLE_DOCS, { sort: "nejnovejsi" }).map((doc) => doc.id),
    ).toEqual(["doc-3", "doc-2", "doc-1"]);

    expect(
      filterAndSortReaderDocuments(SAMPLE_DOCS, { sort: "nejstarsi" }).map((doc) => doc.id),
    ).toEqual(["doc-1", "doc-2", "doc-3"]);

    expect(
      filterAndSortReaderDocuments(SAMPLE_DOCS, { sort: "uprava" }).map((doc) => doc.id),
    ).toEqual(["doc-1", "doc-3", "doc-2"]);

    expect(
      filterAndSortReaderDocuments(SAMPLE_DOCS, { sort: "nazev" }).map((doc) => doc.id),
    ).toEqual(["doc-3", "doc-2", "doc-1"]);

    expect(
      filterAndSortReaderDocuments(SAMPLE_DOCS, { sort: "nazev-desc" }).map((doc) => doc.id),
    ).toEqual(["doc-1", "doc-2", "doc-3"]);
  });

  it("kombinuje vyhledávání, kategorii, typ souboru a řazení", () => {
    const result = filterAndSortReaderDocuments(SAMPLE_DOCS, {
      query: "bozp",
      categorySlug: "bozp",
      fileType: "PDF",
      sort: "nazev",
    });
    expect(result.map((doc) => doc.id)).toEqual(["doc-2"]);
  });
});
