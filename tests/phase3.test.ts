import { describe, expect, it } from "vitest";
import { escapeCsvCell, toCsv } from "@/lib/csv";
import { buildReadReceiptCsv } from "@/features/admin/read-receipt-report";
import { formatPragueDateTime } from "@/lib/prague-time";
import { filterReaderContent, readerSeesC4 } from "@/lib/content-access";
import { nextArticleVersion, shouldRequireMandatoryRead } from "@/lib/read-receipts";
import { canMergeGlobalTags, uniqueNormalizedTags } from "@/lib/tags";
import { TEST_CONTENT, TEST_USERS } from "@/lib/test-fixtures";
import { isSafeContentUrl } from "@/lib/safe-url";
import { resolveStoredFilePath, validateUploadFile } from "@/lib/uploads";
import { moveWidget, DEFAULT_WIDGETS, isMandatoryWidget } from "@/lib/dashboard-widgets";

describe("normalizace štítků a limit 5", () => {
  it("duplicitní slug se sloučí do jednoho štítku", () => {
    const result = uniqueNormalizedTags(["Dovolená 2026", "Dovolena 2026"]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.tags).toHaveLength(1);
      expect(result.tags[0]?.slug).toBe("dovolena-2026");
    }
  });

  it("6. štítek vrátí max_tags", () => {
    const result = uniqueNormalizedTags(["a", "b", "c", "d", "e", "f"]);
    expect(result).toEqual({ ok: false, issue: "max_tags" });
  });

  it("slučování globálních štítků smí jen ADMIN", () => {
    expect(canMergeGlobalTags("ADMIN")).toBe(true);
    expect(canMergeGlobalTags("EDITOR")).toBe(false);
    expect(canMergeGlobalTags("USER")).toBe(false);
  });
});

describe("CSV formula escaping", () => {
  it("escapuje buňky začínající = + - @ tabulátorem nebo CR", () => {
    expect(escapeCsvCell("=1+1")).toBe("'=1+1");
    expect(escapeCsvCell("+cmd")).toBe("'+cmd");
    expect(escapeCsvCell("-2")).toBe("'-2");
    expect(escapeCsvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeCsvCell("\tTAB")).toBe("'\tTAB");
    expect(escapeCsvCell("\rCR")).toBe('"\'\rCR"');
  });

  it("běžný text nechá beze změny", () => {
    expect(escapeCsvCell("Novák")).toBe("Novák");
    expect(toCsv(["Jméno"], [["=HACK"]])).toContain("'=HACK");
  });

  it("začne UTF-8 BOM a použije středník", () => {
    const csv = toCsv(["Článek", "Místo"], [["C4 — DID a Zlín", "Zlín"]]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Článek;Místo");
    expect(csv).toContain("C4 — DID a Zlín;Zlín");
    expect(csv.includes("sep=;")).toBe(false);
  });

  it("uvozovky escapuje podle RFC i při středníku", () => {
    expect(escapeCsvCell('řádek; "x"')).toBe('"řádek; ""x"""');
  });
});

describe("CSV export ReadReceipt", () => {
  it("zachová BOM, středník, češtinu a čas Europe/Prague", () => {
    const csv = buildReadReceiptCsv({
      articles: [{ id: "a1", title: "C4 — DID a Zlín", version: 2 }],
      users: [
        {
          id: "u1",
          name: "T1 TL DID Zlín, Za Dvorem",
          email: "t1@intraweb.local",
          groups: [{ group: { category: "location", code: "ZLIN_ZA_DVOREM" } }],
        },
      ],
      receipts: [
        {
          userId: "u1",
          articleId: "a1",
          articleVersion: 2,
          readAt: new Date("2026-01-15T08:00:00.000Z"),
        },
      ],
    });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Článek;Verze;Jméno;E-mail;Divize;Pobočka;Stav;Potvrzeno");
    expect(csv).toContain("C4 — DID a Zlín");
    expect(csv).toContain("ZLIN_ZA_DVOREM");
    expect(csv).toContain("Potvrzeno");
    expect(csv).toContain(formatPragueDateTime(new Date("2026-01-15T08:00:00.000Z")));
    expect(csv).not.toContain("2026-01-15T08:00:00.000Z");
  });
});

describe("ReadReceipt verzování", () => {
  it("po zvýšení verze se povinné čtení vyžaduje znovu", () => {
    expect(
      shouldRequireMandatoryRead({
        isMandatory: true,
        status: "PUBLISHED",
        articleVersion: 1,
        receipts: [{ articleVersion: 1 }],
      }),
    ).toBe(false);
    expect(
      shouldRequireMandatoryRead({
        isMandatory: true,
        status: "PUBLISHED",
        articleVersion: 2,
        receipts: [{ articleVersion: 1 }],
      }),
    ).toBe(true);
  });

  it("podstatná úprava publikovaného článku zvýší verzi", () => {
    expect(
      nextArticleVersion({
        currentVersion: 1,
        wasPublished: true,
        titleChanged: true,
        bodyChanged: false,
        mandatoryChanged: false,
        requireNewConfirmation: false,
      }),
    ).toBe(2);
    expect(
      nextArticleVersion({
        currentVersion: 1,
        wasPublished: true,
        titleChanged: false,
        bodyChanged: false,
        mandatoryChanged: false,
        requireNewConfirmation: true,
      }),
    ).toBe(2);
  });
});

describe("čtenářský filtr C4 pro T1 a T3", () => {
  it("T1 vidí C4, T3 nevidí C4", () => {
    expect(readerSeesC4(TEST_USERS.T1)).toBe(true);
    expect(readerSeesC4(TEST_USERS.T3)).toBe(false);
  });

  it("čtenářský filtr seznamu pustí C4 jen T1", () => {
    const items = [{ id: "c4", status: "PUBLISHED" as const, title: "C4" }];
    const audiences = new Map([["c4", TEST_CONTENT.C4]]);
    expect(
      filterReaderContent({
        user: TEST_USERS.T1,
        items,
        audiences,
        moduleEnabled: true,
        moduleKey: "news",
      }).map((item) => item.id),
    ).toEqual(["c4"]);
    expect(
      filterReaderContent({
        user: TEST_USERS.T3,
        items,
        audiences,
        moduleEnabled: true,
        moduleKey: "news",
      }),
    ).toEqual([]);
  });
});

describe("bezpečné URL a upload", () => {
  it("povolí jen https a relativní cesty", () => {
    expect(isSafeContentUrl("https://example.corp/soubor")).toBe(true);
    expect(isSafeContentUrl("/dokumenty")).toBe(true);
    expect(isSafeContentUrl("http://example.corp")).toBe(false);
    expect(isSafeContentUrl("javascript:alert(1)")).toBe(false);
  });

  it("odmítne path traversal ve storagePath", () => {
    expect(resolveStoredFilePath("../secret.txt")).toBeNull();
    expect(resolveStoredFilePath("..\\secret.txt")).toBeNull();
  });

  it("přijme TXT a odmítne neshodu obsahu u PDF", () => {
    const txt = validateUploadFile({
      originalName: "poznamka.txt",
      mimeType: "text/plain",
      bytes: new TextEncoder().encode("ahoj"),
    });
    expect(txt.ok).toBe(true);
    const fakePdf = validateUploadFile({
      originalName: "soubor.pdf",
      mimeType: "application/pdf",
      bytes: new TextEncoder().encode("neni pdf"),
    });
    expect(fakePdf.ok).toBe(false);
  });
});

describe("dashboard widgety", () => {
  it("povinný widget zůstane zapnutý i po přesunu", () => {
    const moved = moveWidget(DEFAULT_WIDGETS, "mandatory-reads", "down");
    const mandatory = moved.find((widget) => widget.widgetKey === "mandatory-reads");
    expect(mandatory?.enabled).toBe(true);
    expect(isMandatoryWidget("mandatory-reads")).toBe(true);
  });
});
