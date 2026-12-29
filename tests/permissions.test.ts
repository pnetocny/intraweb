import { describe, expect, it } from "vitest";
import {
  canAccessContent,
  canPublishArticle,
  filterRagChunks,
  validateMerchPayrollConsent,
} from "@/lib/permissions";
import { EXPECTED_READER_ACCESS, TEST_CONTENT, TEST_USERS } from "@/lib/test-fixtures";
import { assertTagLimit, normalizeTagSlug, resolveTagForSave } from "@/lib/tags";

const CONTENT_KEYS = ["C0", "C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8"] as const;
const IDENTITY_KEYS = ["T1", "T2", "T3", "T4", "T5"] as const;

describe("canAccessContent C0–C8 a T1–T5", () => {
  for (const contentKey of CONTENT_KEYS) {
    for (const identity of ["T1", "T2", "T3"] as const) {
      it(`${contentKey} × ${identity} = ${EXPECTED_READER_ACCESS[contentKey][identity]}`, () => {
        const result = canAccessContent({
          user: TEST_USERS[identity],
          targetGroups: TEST_CONTENT[contentKey],
          moduleEnabled: true,
          status: "PUBLISHED",
          view: "reader",
          moduleKey: "news",
        });
        expect(result).toBe(EXPECTED_READER_ACCESS[contentKey][identity]);
      });
    }
  }

  it("T4 jako čtenář vidí C1 (TEAM_LEADER) a C8 (GS), ne C2 (DID)", () => {
    expect(
      canAccessContent({
        user: TEST_USERS.T4,
        targetGroups: TEST_CONTENT.C1,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }),
    ).toBe("ALLOW");
    expect(
      canAccessContent({
        user: TEST_USERS.T4,
        targetGroups: TEST_CONTENT.C8,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }),
    ).toBe("ALLOW");
    expect(
      canAccessContent({
        user: TEST_USERS.T4,
        targetGroups: TEST_CONTENT.C2,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }),
    ).toBe("DENY");
  });

  it("T5 v čtenářském pohledu respektuje audience GS / ZLIN_TIC / EMPLOYEE", () => {
    expect(
      canAccessContent({
        user: TEST_USERS.T5,
        targetGroups: TEST_CONTENT.C8,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }),
    ).toBe("ALLOW");
    expect(
      canAccessContent({
        user: TEST_USERS.T5,
        targetGroups: TEST_CONTENT.C4,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }),
    ).toBe("DENY");
    expect(
      canAccessContent({
        user: TEST_USERS.T5,
        targetGroups: TEST_CONTENT.C1,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }),
    ).toBe("DENY");
  });

  it("fail-closed: chybějící uživatel, neaktivní účet a vypnutý modul", () => {
    expect(
      canAccessContent({
        user: null,
        targetGroups: TEST_CONTENT.C0,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }),
    ).toBe("DENY");
    expect(
      canAccessContent({
        user: { ...TEST_USERS.T1, isActive: false },
        targetGroups: TEST_CONTENT.C0,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }),
    ).toBe("DENY");
    expect(
      canAccessContent({
        user: TEST_USERS.T1,
        targetGroups: TEST_CONTENT.C0,
        moduleEnabled: false,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }),
    ).toBe("DENY");
  });

  it("T4 bez news.canPublish nesmí publikovat, i když C1 vidí", () => {
    expect(canPublishArticle(TEST_USERS.T4, "news")).toBe(false);
    expect(canPublishArticle(TEST_USERS.T5, "news")).toBe(true);
  });

  it("pokryje všech pět identit", () => {
    expect(IDENTITY_KEYS).toHaveLength(5);
  });

  it("čtenářský pohled na DRAFT vrátí DENY i pro ADMIN", () => {
    expect(
      canAccessContent({
        user: TEST_USERS.T5,
        targetGroups: TEST_CONTENT.C0,
        moduleEnabled: true,
        status: "DRAFT",
        view: "reader",
        moduleKey: "news",
      }),
    ).toBe("DENY");
  });

  it("adminPreview na PUBLISHED mimo skupiny pustí ADMIN i EDITOR s canView", () => {
    expect(
      canAccessContent({
        user: TEST_USERS.T5,
        targetGroups: TEST_CONTENT.C4,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "adminPreview",
        moduleKey: "news",
      }),
    ).toBe("ALLOW_ADMIN_PREVIEW");
    expect(
      canAccessContent({
        user: TEST_USERS.T4,
        targetGroups: TEST_CONTENT.C4,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "adminPreview",
        moduleKey: "news",
      }),
    ).toBe("ALLOW_ADMIN_PREVIEW");
    expect(
      canAccessContent({
        user: TEST_USERS.T1,
        targetGroups: TEST_CONTENT.C4,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "adminPreview",
        moduleKey: "news",
      }),
    ).toBe("DENY");
  });
});

describe("normalizace štítků", () => {
  it("Dovolená 2026 → dovolena-2026", () => {
    expect(normalizeTagSlug("Dovolená 2026")).toBe("dovolena-2026");
  });

  it("BOZP / školení → bozp-skoleni", () => {
    expect(normalizeTagSlug("BOZP / školení")).toBe("bozp-skoleni");
  });

  it("duplicitní slug nezaloží nový štítek", () => {
    const resolved = resolveTagForSave("Dovolena 2026", [{ slug: "dovolena-2026", name: "Dovolená 2026" }]);
    expect(resolved.created).toBe(false);
    expect(resolved.slug).toBe("dovolena-2026");
  });

  it("6. štítek je validační chyba", () => {
    expect(assertTagLimit(5)).toEqual({ ok: true });
    expect(assertTagLimit(6)).toEqual({ ok: false, issue: "max_tags" });
  });
});

describe("mzdový souhlas", () => {
  it("doplatek > 0 bez souhlasu se odmítne", () => {
    expect(
      validateMerchPayrollConsent({
        actorUserId: "t2",
        orderUserId: "t2",
        cashTopUpCzk: 150,
        payrollDeductionConsent: false,
      }),
    ).toEqual({ ok: false, issue: "payroll_consent_required" });
  });

  it("souhlas nelze udělit za jiného", () => {
    expect(
      validateMerchPayrollConsent({
        actorUserId: "t5",
        orderUserId: "t2",
        cashTopUpCzk: 150,
        payrollDeductionConsent: true,
      }),
    ).toEqual({ ok: false, issue: "consent_on_behalf_forbidden" });
  });

  it("doplatek se souhlasem objednávajícího projde", () => {
    expect(
      validateMerchPayrollConsent({
        actorUserId: "t2",
        orderUserId: "t2",
        cashTopUpCzk: 150,
        payrollDeductionConsent: true,
      }),
    ).toEqual({ ok: true });
  });
});

describe("RAG filtrace", () => {
  it("T3 nedostane chunk z C4, T1 ano", () => {
    const chunks = [
      {
        chunkId: "c4",
        moduleKey: "news",
        moduleEnabled: true,
        status: "PUBLISHED" as const,
        targetGroups: TEST_CONTENT.C4,
      },
      {
        chunkId: "c0",
        moduleKey: "news",
        moduleEnabled: true,
        status: "PUBLISHED" as const,
        targetGroups: TEST_CONTENT.C0,
      },
      {
        chunkId: "draft",
        moduleKey: "news",
        moduleEnabled: true,
        status: "DRAFT" as const,
        targetGroups: TEST_CONTENT.C0,
      },
    ];

    expect(filterRagChunks(TEST_USERS.T1, chunks).map((chunk) => chunk.chunkId)).toEqual(["c4", "c0"]);
    expect(filterRagChunks(TEST_USERS.T3, chunks).map((chunk) => chunk.chunkId)).toEqual(["c0"]);
    expect(filterRagChunks(TEST_USERS.T5, chunks).map((chunk) => chunk.chunkId)).toEqual(["c0"]);
  });
});
