import "dotenv/config";
import { randomUUID } from "node:crypto";
import * as XLSX from "xlsx";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { getCreditBalance } from "@/features/merch/merch-credits";
import {
  CreditImportParseError,
  MAX_CREDIT_IMPORT_ROWS,
  parseCreditImportFile,
} from "@/features/merch/merch-credit-import";
import { GET as listCreditsRoute } from "@/app/api/v1/merch/admin/credits/route";
import { GET as userCreditHistoryRoute } from "@/app/api/v1/merch/admin/credits/[userId]/route";
import { GET as exportCreditsRoute } from "@/app/api/v1/merch/admin/credits/export/route";
import { POST as adjustCreditsRoute } from "@/app/api/v1/merch/credits/adjust/route";
import { GET as templateRoute } from "@/app/api/v1/merch/credits/import/template/route";
import { POST as previewRoute } from "@/app/api/v1/merch/credits/import/preview/route";
import { POST as commitRoute } from "@/app/api/v1/merch/credits/import/commit/route";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

async function loadIdentity(email: string): Promise<CurrentUser> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    groups: user.groups.map((membership) => ({
      category: membership.group.category,
      code: membership.group.code,
      isActive: membership.group.isActive,
    })),
    editorPermissions: user.editorPermissions,
  };
}

function makeCsvUploadRequest(
  csvText: string,
  options?: { fileName?: string; mimeType?: string; mode?: string; allowNegativeBalance?: boolean },
): Request {
  const form = new FormData();
  const file = new File(
    [csvText],
    options?.fileName ?? "import-kredity.csv",
    { type: options?.mimeType ?? "text/csv" },
  );
  form.append("file", file);
  form.append("mode", options?.mode ?? "DELTA");
  if (options?.allowNegativeBalance) {
    form.append("allowNegativeBalance", "true");
  }
  return new Request("http://localhost:3000/api/v1/merch/credits/import/preview", {
    method: "POST",
    body: form,
  });
}

describe("správa merch kreditů a hromadný import (.xlsx / .csv)", () => {
  const createdUserIds: string[] = [];
  const createdBatchIds: string[] = [];
  const createdAuditIds: string[] = [];
  let restoreMerchModule = false;

  async function createTestUser(input: {
    name: string;
    role?: "USER" | "EDITOR" | "ADMIN";
    isActive?: boolean;
    initialCredits?: number;
    merchCanView?: boolean;
    merchCanManage?: boolean;
  }) {
    const suffix = randomUUID().slice(0, 8);
    const email = `merch-credit-test-${suffix}@intraweb.local`;
    const user = await prisma.user.create({
      data: {
        email,
        name: input.name,
        role: input.role ?? "USER",
        isActive: input.isActive ?? true,
      },
    });
    createdUserIds.push(user.id);

    if (input.merchCanView || input.merchCanManage) {
      await prisma.editorPermission.create({
        data: {
          userId: user.id,
          moduleKey: "merch",
          canView: Boolean(input.merchCanView),
          canCreate: false,
          canEdit: false,
          canPublish: false,
          canManage: Boolean(input.merchCanManage),
        },
      });
    }

    if (input.initialCredits && input.initialCredits !== 0) {
      await prisma.merchCreditLedger.create({
        data: {
          userId: user.id,
          delta: input.initialCredits,
          reason: "Počáteční testovací zůstatek",
          createdById: user.id,
        },
      });
    }

    return user;
  }

  afterEach(async () => {
    authState.user = null;
    if (restoreMerchModule) {
      await prisma.moduleConfig.updateMany({
        where: { moduleKey: "merch" },
        data: { enabled: true },
      });
      restoreMerchModule = false;
    }
    if (createdBatchIds.length > 0) {
      await prisma.merchCreditLedger.deleteMany({
        where: { importBatchId: { in: createdBatchIds } },
      });
      await prisma.auditLog.deleteMany({
        where: {
          action: "MERCH_CREDIT_BULK_IMPORT",
          entityId: { in: createdBatchIds },
        },
      });
      createdBatchIds.length = 0;
    }
    if (createdAuditIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { id: { in: createdAuditIds } },
      });
      createdAuditIds.length = 0;
    }
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { entityId: { in: createdUserIds } },
      });
      await prisma.merchCreditLedger.deleteMany({
        where: {
          OR: [
            { userId: { in: createdUserIds } },
            { createdById: { in: createdUserIds } },
          ],
        },
      });
      await prisma.editorPermission.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
      createdUserIds.length = 0;
    }
  });

  it("parser validuje CSV s BOM i XLSX se ZIP hlavičkou a odmítá podvržené či neplatné soubory", () => {
    const csv = "\uFEFFemail;jmeno;castka;duvod\r\nalice@intraweb.local;Alice Nová;+500;\"Roční příspěvek; 2027\"\r\n";
    const parsedCsv = parseCreditImportFile({
      fileName: "kredity.csv",
      mimeType: "text/csv",
      bytes: new TextEncoder().encode(csv),
    });
    expect(parsedCsv).toHaveLength(1);
    expect(parsedCsv[0]).toMatchObject({
      email: "alice@intraweb.local",
      amountRaw: "+500",
      reason: "Roční příspěvek; 2027",
    });

    const sheet = XLSX.utils.aoa_to_sheet([
      ["email", "jmeno", "castka", "duvod"],
      ["bob@intraweb.local", "Bob", "250", "Bonus"],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, "Kredity");
    const xlsxBuffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const parsedXlsx = parseCreditImportFile({
      fileName: "kredity.xlsx",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      bytes: new Uint8Array(xlsxBuffer),
    });
    expect(parsedXlsx).toHaveLength(1);
    expect(parsedXlsx[0]).toMatchObject({
      email: "bob@intraweb.local",
      amountRaw: "250",
      reason: "Bonus",
    });

    // Podvržený .xlsx bez ZIP magic bytes (PK\x03\x04)
    expect(() =>
      parseCreditImportFile({
        fileName: "fake.xlsx",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        bytes: new TextEncoder().encode("not-a-zip-file"),
      }),
    ).toThrow(CreditImportParseError);

    // Zakázaný formát .svg
    expect(() =>
      parseCreditImportFile({
        fileName: "evil.svg",
        mimeType: "image/svg+xml",
        bytes: new TextEncoder().encode("<svg></svg>"),
      }),
    ).toThrow(CreditImportParseError);

    // Překročení limitu počtu řádků
    const tooManyLines = [
      "email;jmeno;castka;duvod",
      ...Array.from({ length: MAX_CREDIT_IMPORT_ROWS + 6 }, (_, i) => `u${i}@intraweb.local;U;10;D`),
    ].join("\n");
    expect(() =>
      parseCreditImportFile({
        fileName: "many.csv",
        mimeType: "text/csv",
        bytes: new TextEncoder().encode(tooManyLines),
      }),
    ).toThrow(CreditImportParseError);
  });

  it("vrací 403 pro USER i read-only editora a povolí ADMIN i editora s merch.canManage", async () => {
    const readOnlyEditor = await createTestUser({
      name: "Read-only Merch Editor",
      role: "EDITOR",
      merchCanView: true,
      merchCanManage: false,
    });
    const managerEditor = await createTestUser({
      name: "Merch Manager Editor",
      role: "EDITOR",
      merchCanView: true,
      merchCanManage: true,
    });

    const userIdentity = await loadIdentity("t1@intraweb.local");
    const readOnlyIdentity = await loadIdentity(readOnlyEditor.email);
    const managerIdentity = await loadIdentity(managerEditor.email);

    for (const forbiddenIdentity of [userIdentity, readOnlyIdentity]) {
      authState.user = forbiddenIdentity;
      expect(
        (await listCreditsRoute(new Request("http://localhost:3000/api/v1/merch/admin/credits"))).status,
      ).toBe(403);
      expect(
        (await exportCreditsRoute(new Request("http://localhost:3000/api/v1/merch/admin/credits/export"))).status,
      ).toBe(403);
      expect(
        (
          await templateRoute(
            new Request("http://localhost:3000/api/v1/merch/credits/import/template?format=csv"),
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await previewRoute(
            makeCsvUploadRequest("email;jmeno;castka;duvod\na@intraweb.local;A;100;Test\n"),
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await commitRoute(
            new Request("http://localhost:3000/api/v1/merch/credits/import/commit", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                importBatchId: randomUUID(),
                mode: "DELTA",
                rows: [{ rowNumber: 2, email: "a@intraweb.local", amountRaw: "100", reason: "Test" }],
              }),
            }),
          )
        ).status,
      ).toBe(403);
    }

    authState.user = managerIdentity;
    const allowedRes = await listCreditsRoute(
      new Request("http://localhost:3000/api/v1/merch/admin/credits"),
    );
    expect(allowedRes.status).toBe(200);

    // Vypnutý modul merch -> 404 MODULE_DISABLED
    await prisma.moduleConfig.updateMany({
      where: { moduleKey: "merch" },
      data: { enabled: false },
    });
    restoreMerchModule = true;
    const disabledRes = await listCreditsRoute(
      new Request("http://localhost:3000/api/v1/merch/admin/credits"),
    );
    expect(disabledRes.status).toBe(404);
  });

  it("chrání před záporným zůstatkem při ruční úpravě, vrací historii a bezpečný CSV export + šablony", async () => {
    const target = await createTestUser({
      name: "=SUM(1,2) Testovací Zaměstnanec",
      initialCredits: 100,
    });
    authState.user = await loadIdentity("t5@intraweb.local");

    // Záporný výsledný zůstatek bez výslovného povolení selže 422
    const blockedRes = await adjustCreditsRoute(
      new Request("http://localhost:3000/api/v1/merch/credits/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: target.id,
          delta: -250,
          reason: "Test odečtu přes limit",
        }),
      }),
    );
    expect(blockedRes.status).toBe(422);
    expect(await getCreditBalance(target.id)).toBe(100);

    // S výslovným povolením korekce projde
    const allowedRes = await adjustCreditsRoute(
      new Request("http://localhost:3000/api/v1/merch/credits/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: target.id,
          delta: -150,
          reason: "Korekce chybného připsání",
          allowNegativeBalance: true,
        }),
      }),
    );
    expect(allowedRes.status).toBe(200);
    expect(await getCreditBalance(target.id)).toBe(-50);

    // Historie pohybů
    const historyRes = await userCreditHistoryRoute(
      new Request(`http://localhost:3000/api/v1/merch/admin/credits/${target.id}`),
      { params: Promise.resolve({ userId: target.id }) },
    );
    expect(historyRes.status).toBe(200);
    const historyBody = (await historyRes.json()) as {
      data: { user: { balance: number }; entries: Array<{ delta: number; reason: string }> };
    };
    expect(historyBody.data.user.balance).toBe(-50);
    expect(historyBody.data.entries.some((entry) => entry.reason === "Korekce chybného připsání")).toBe(true);

    // Export zůstatků (.csv) s BOM, nosniff a formula escaping
    const exportRes = await exportCreditsRoute(
      new Request(`http://localhost:3000/api/v1/merch/admin/credits/export?q=${encodeURIComponent(target.email)}`),
    );
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(exportRes.headers.get("cache-control")).toBe("private, no-store");
    const exportBytes = new Uint8Array(await exportRes.arrayBuffer());
    expect(Array.from(exportBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const exportText = new TextDecoder("utf-8").decode(exportBytes);
    expect(exportText).toContain("'=SUM(1,2) Testovací Zaměstnanec");

    // Šablony CSV i XLSX
    const csvTplRes = await templateRoute(
      new Request("http://localhost:3000/api/v1/merch/credits/import/template?format=csv&prefilled=1"),
    );
    expect(csvTplRes.status).toBe(200);
    expect(csvTplRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await csvTplRes.text()).toContain(target.email);

    const xlsxTplRes = await templateRoute(
      new Request("http://localhost:3000/api/v1/merch/credits/import/template?format=xlsx&prefilled=1"),
    );
    expect(xlsxTplRes.status).toBe(200);
    expect(xlsxTplRes.headers.get("x-content-type-options")).toBe("nosniff");
    const xlsxBytes = new Uint8Array(await xlsxTplRes.arrayBuffer());
    expect(xlsxBytes[0]).toBe(0x50);
    expect(xlsxBytes[1]).toBe(0x4b);
  });

  it("preview nic nezapíše, odhalí chyby a commit zapíše DELTA i SET_TARGET idempotentně podle importBatchId", async () => {
    const userA = await createTestUser({ name: "Import A", initialCredits: 200 });
    const userB = await createTestUser({ name: "Import B", initialCredits: 100 });
    const inactiveUser = await createTestUser({
      name: "Neaktivní Uživatel",
      isActive: false,
      initialCredits: 50,
    });

    authState.user = await loadIdentity("t5@intraweb.local");

    const deltaCsv = [
      "email;jmeno;castka;duvod",
      `${userA.email.toUpperCase()};Import A;+300;Roční příspěvek 2027`,
      `${userB.email};Import B;-50;Korekce`,
      `${userB.email};Import B;+10;Duplicitní e-mail`,
      `neznamy-clovek@intraweb.local;Neznámý;100;Neznámý účet`,
      `${inactiveUser.email};Neaktivní;100;Neaktivní účet`,
      `${userA.email};Import A;12.5;Desetinné číslo`,
    ].join("\n");

    // Krok 1: Preview (dry-run)
    const previewRes = await previewRoute(makeCsvUploadRequest(deltaCsv, { mode: "DELTA" }));
    expect(previewRes.status).toBe(200);
    const previewJson = (await previewRes.json()) as {
      data: {
        importBatchId: string;
        summary: { validCount: number; errorCount: number; totalPositive: number; totalNegative: number };
        rows: Array<{ email: string; status: string; delta: number | null; newBalance: number | null; message: string }>;
        sourceRows: Array<{ rowNumber: number; email: string; nameHint: string; amountRaw: string; reason: string }>;
      };
    };

    expect(previewJson.data.summary.validCount).toBe(2);
    expect(previewJson.data.summary.errorCount).toBe(4);
    expect(previewJson.data.summary.totalPositive).toBe(300);
    expect(previewJson.data.summary.totalNegative).toBe(-50);

    // Dry-run NESMÍ změnit DB
    expect(await getCreditBalance(userA.id)).toBe(200);
    expect(await getCreditBalance(userB.id)).toBe(100);

    // Ověření detekce záporného zůstatku v preview
    const negCsv = `email;jmeno;castka;duvod\n${userB.email};Import B;-500;Překročení\n`;
    const negPreviewRes = await previewRoute(makeCsvUploadRequest(negCsv, { mode: "DELTA" }));
    const negPreviewJson = (await negPreviewRes.json()) as {
      data: { rows: Array<{ status: string; message: string }> };
    };
    expect(negPreviewJson.data.rows[0]?.status).toBe("ERROR");
    expect(negPreviewJson.data.rows[0]?.message).toContain("záporný");

    // Krok 2: Commit DELTA
    const batchId = previewJson.data.importBatchId;
    createdBatchIds.push(batchId);

    const commitRes = await commitRoute(
      new Request("http://localhost:3000/api/v1/merch/credits/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          importBatchId: batchId,
          mode: "DELTA",
          allowNegativeBalance: false,
          rows: previewJson.data.sourceRows,
        }),
      }),
    );
    expect(commitRes.status).toBe(200);
    const commitJson = (await commitRes.json()) as {
      data: { appliedCount: number; protocolCsv: string };
    };
    expect(commitJson.data.appliedCount).toBe(2);
    expect(commitJson.data.protocolCsv.startsWith("\uFEFF")).toBe(true);
    expect(await getCreditBalance(userA.id)).toBe(500);
    expect(await getCreditBalance(userB.id)).toBe(50);

    // AuditLog obsahuje MERCH_CREDIT_BULK_IMPORT
    const audit = await prisma.auditLog.findFirst({
      where: { action: "MERCH_CREDIT_BULK_IMPORT", entityId: batchId },
    });
    expect(audit).not.toBeNull();
    expect(audit?.payload).toMatchObject({
      batchId,
      mode: "DELTA",
      rowCount: 2,
      totalPositive: 300,
      totalNegative: -50,
    });

    // Idempotence: opakované odeslání stejného importBatchId vrátí 409 a NEpřipíše kredity znovu
    const duplicateCommitRes = await commitRoute(
      new Request("http://localhost:3000/api/v1/merch/credits/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          importBatchId: batchId,
          mode: "DELTA",
          allowNegativeBalance: false,
          rows: previewJson.data.sourceRows,
        }),
      }),
    );
    expect(duplicateCommitRes.status).toBe(409);
    expect(await getCreditBalance(userA.id)).toBe(500);
    expect(await getCreditBalance(userB.id)).toBe(50);

    // Režim SET_TARGET: userA (500 -> 1000 = +500), userB (50 -> 50 = SKIPPED)
    const targetCsv = [
      "email;jmeno;castka;duvod",
      `${userA.email};Import A;1000;Roční dorovnání`,
      `${userB.email};Import B;50;Bez změny`,
    ].join("\n");
    const targetPreviewRes = await previewRoute(
      makeCsvUploadRequest(targetCsv, { mode: "SET_TARGET" }),
    );
    expect(targetPreviewRes.status).toBe(200);
    const targetPreviewJson = (await targetPreviewRes.json()) as {
      data: {
        importBatchId: string;
        summary: { validCount: number; skippedCount: number };
        rows: Array<{ status: string; delta: number | null; newBalance: number | null }>;
        sourceRows: Array<{ rowNumber: number; email: string; nameHint: string; amountRaw: string; reason: string }>;
      };
    };
    expect(targetPreviewJson.data.summary.validCount).toBe(1);
    expect(targetPreviewJson.data.summary.skippedCount).toBe(1);
    expect(targetPreviewJson.data.rows[0]).toMatchObject({ status: "OK", delta: 500, newBalance: 1000 });
    expect(targetPreviewJson.data.rows[1]).toMatchObject({ status: "SKIPPED", delta: 0, newBalance: 50 });

    const targetBatchId = targetPreviewJson.data.importBatchId;
    createdBatchIds.push(targetBatchId);
    const targetCommitRes = await commitRoute(
      new Request("http://localhost:3000/api/v1/merch/credits/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          importBatchId: targetBatchId,
          mode: "SET_TARGET",
          allowNegativeBalance: false,
          rows: targetPreviewJson.data.sourceRows,
        }),
      }),
    );
    expect(targetCommitRes.status).toBe(200);
    expect(await getCreditBalance(userA.id)).toBe(1000);
    expect(await getCreditBalance(userB.id)).toBe(50);
  });
});
