import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { extractZipArchive, sha256Hex } from "@/lib/zip-builder";
import {
  getAuditRetentionSettings,
  type AuditArchiveManifest,
  type AuditRetentionSettings,
} from "@/features/audit/audit-service";
import { GET as auditLogsRoute } from "@/app/api/v1/admin/audit/logs/route";
import {
  GET as getRetentionRoute,
  PATCH as patchRetentionRoute,
} from "@/app/api/v1/admin/audit/retention/route";
import { GET as auditExportRoute } from "@/app/api/v1/admin/audit/export/route";
import { GET as auditArchiveRoute } from "@/app/api/v1/admin/audit/archive/route";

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

describe("audit, retenční politika, onDelete Restrict a archivní exporty", () => {
  const createdUserIds: string[] = [];
  const createdArticleIds: string[] = [];
  const createdFormIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdLedgerIds: string[] = [];
  const createdReceiptIds: string[] = [];
  const createdSubmissionIds: string[] = [];
  let savedRetentionBackup: AuditRetentionSettings | null = null;
  let testStartedAt = new Date();

  async function createTempUser(label: string) {
    const suffix = randomUUID().slice(0, 8);
    const user = await prisma.user.create({
      data: {
        email: `audit-test-${suffix}@intraweb.local`,
        name: `${label} ${suffix}`,
        role: "USER",
        isActive: true,
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  afterEach(async () => {
    authState.user = null;

    if (savedRetentionBackup) {
      await prisma.siteSettings.updateMany({
        where: { id: 1 },
        data: {
          retentionReadReceiptMonths: savedRetentionBackup.readReceiptMonths,
          retentionFormSubmissionMonths: savedRetentionBackup.formSubmissionMonths,
          retentionMerchMonths: savedRetentionBackup.merchMonths,
          retentionAuditLogMonths: savedRetentionBackup.auditLogMonths,
        },
      });
      savedRetentionBackup = null;
    }

    if (createdReceiptIds.length > 0) {
      await prisma.readReceipt.deleteMany({ where: { id: { in: createdReceiptIds } } });
      createdReceiptIds.length = 0;
    }
    if (createdSubmissionIds.length > 0) {
      await prisma.formSubmission.deleteMany({ where: { id: { in: createdSubmissionIds } } });
      createdSubmissionIds.length = 0;
    }
    if (createdLedgerIds.length > 0) {
      await prisma.merchCreditLedger.deleteMany({ where: { id: { in: createdLedgerIds } } });
      createdLedgerIds.length = 0;
    }
    if (createdOrderIds.length > 0) {
      await prisma.merchOrder.deleteMany({ where: { id: { in: createdOrderIds } } });
      createdOrderIds.length = 0;
    }
    if (createdFormIds.length > 0) {
      await prisma.formDefinition.deleteMany({ where: { id: { in: createdFormIds } } });
      createdFormIds.length = 0;
    }
    if (createdArticleIds.length > 0) {
      await prisma.article.deleteMany({ where: { id: { in: createdArticleIds } } });
      createdArticleIds.length = 0;
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      createdUserIds.length = 0;
    }

    await prisma.auditLog.deleteMany({
      where: {
        createdAt: { gte: testStartedAt },
        action: { in: ["AUDIT_LOG_EXPORT", "AUDIT_ARCHIVE_DOWNLOAD", "AUDIT_RETENTION_UPDATE"] },
      },
    });
  });

  it("vrací 401 bez session a 403 pro USER i EDITOR na všech audit/retention/export/archive endpointech", async () => {
    testStartedAt = new Date();
    const userIdentity = await loadIdentity("t1@intraweb.local");
    const editorIdentity = await loadIdentity("t4@intraweb.local");

    // 401 bez session
    authState.user = null;
    expect(
      (await auditLogsRoute(new Request("http://localhost:3000/api/v1/admin/audit/logs"))).status,
    ).toBe(401);
    expect(
      (await getRetentionRoute(new Request("http://localhost:3000/api/v1/admin/audit/retention"))).status,
    ).toBe(401);
    expect(
      (await auditExportRoute(new Request("http://localhost:3000/api/v1/admin/audit/export"))).status,
    ).toBe(401);
    expect(
      (await auditArchiveRoute(new Request("http://localhost:3000/api/v1/admin/audit/archive"))).status,
    ).toBe(401);

    // 403 pro USER i EDITOR
    for (const forbidden of [userIdentity, editorIdentity]) {
      authState.user = forbidden;
      expect(
        (await auditLogsRoute(new Request("http://localhost:3000/api/v1/admin/audit/logs"))).status,
      ).toBe(403);
      expect(
        (await getRetentionRoute(new Request("http://localhost:3000/api/v1/admin/audit/retention"))).status,
      ).toBe(403);
      expect(
        (
          await patchRetentionRoute(
            new Request("http://localhost:3000/api/v1/admin/audit/retention", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                readReceiptMonths: 60,
                formSubmissionMonths: 60,
                merchMonths: 120,
                auditLogMonths: 36,
              }),
            }),
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await auditExportRoute(
            new Request("http://localhost:3000/api/v1/admin/audit/export?dataset=audit-log&format=csv"),
          )
        ).status,
      ).toBe(403);
      expect(
        (await auditArchiveRoute(new Request("http://localhost:3000/api/v1/admin/audit/archive"))).status,
      ).toBe(403);
    }
  });

  it("onDelete: Restrict blokuje tvrdé smazání uživatele s ReadReceipt, FormSubmission, MerchOrder i MerchCreditLedger", async () => {
    testStartedAt = new Date();
    const admin = await loadIdentity("t5@intraweb.local");
    const category = await prisma.category.findFirstOrThrow({ where: { isActive: true } });

    // 1) ReadReceipt
    const userReceipt = await createTempUser("Restrict Receipt");
    const article = await prisma.article.create({
      data: {
        title: "Testovací povinná aktualita Restrict",
        slug: `restrict-test-${randomUUID().slice(0, 8)}`,
        perex: "Perex",
        body: [],
        status: "PUBLISHED",
        isMandatory: true,
        categoryId: category.id,
        authorId: admin.id,
      },
    });
    createdArticleIds.push(article.id);
    const receipt = await prisma.readReceipt.create({
      data: {
        userId: userReceipt.id,
        articleId: article.id,
        articleVersion: 1,
      },
    });
    createdReceiptIds.push(receipt.id);

    await expect(prisma.user.delete({ where: { id: userReceipt.id } })).rejects.toThrow(
      Prisma.PrismaClientKnownRequestError,
    );

    // 2) FormSubmission
    const userForm = await createTempUser("Restrict Form");
    const form = await prisma.formDefinition.create({
      data: {
        title: "Testovací formulář Restrict",
        slug: `restrict-form-${randomUUID().slice(0, 8)}`,
        body: { intro: "", fields: [] },
        status: "PUBLISHED",
        authorId: admin.id,
      },
    });
    createdFormIds.push(form.id);
    const submission = await prisma.formSubmission.create({
      data: {
        formId: form.id,
        userId: userForm.id,
        payload: { test: "ok" },
      },
    });
    createdSubmissionIds.push(submission.id);

    await expect(prisma.user.delete({ where: { id: userForm.id } })).rejects.toThrow(
      Prisma.PrismaClientKnownRequestError,
    );

    // 3) MerchCreditLedger
    const userLedger = await createTempUser("Restrict Ledger");
    const ledger = await prisma.merchCreditLedger.create({
      data: {
        userId: userLedger.id,
        delta: 100,
        reason: "Test restrict",
        createdById: admin.id,
      },
    });
    createdLedgerIds.push(ledger.id);

    await expect(prisma.user.delete({ where: { id: userLedger.id } })).rejects.toThrow(
      Prisma.PrismaClientKnownRequestError,
    );

    // 4) MerchOrder
    const userOrder = await createTempUser("Restrict Order");
    const order = await prisma.merchOrder.create({
      data: {
        userId: userOrder.id,
        status: "CONFIRMED",
        creditsSpent: 0,
        cashTopUpCzk: 0,
        creditToCzkRateSnapshot: 1,
      },
    });
    createdOrderIds.push(order.id);

    await expect(prisma.user.delete({ where: { id: userOrder.id } })).rejects.toThrow(
      Prisma.PrismaClientKnownRequestError,
    );

    // Bezpečná deaktivace uživatele funguje bez ztráty záznamů
    const deactivated = await prisma.user.update({
      where: { id: userReceipt.id },
      data: { isActive: false },
    });
    expect(deactivated.isActive).toBe(false);
    expect(await prisma.readReceipt.findUnique({ where: { id: receipt.id } })).not.toBeNull();
  });

  it("ADMIN uloží retenční politiku, export formulářů chrání anonymitu a ZIP archiv má platné SHA-256 + AuditLog", async () => {
    testStartedAt = new Date();
    const admin = await loadIdentity("t5@intraweb.local");
    authState.user = admin;
    savedRetentionBackup = await getAuditRetentionSettings();

    // Validace retenční politiky: 0 selže 422
    const invalidRetentionRes = await patchRetentionRoute(
      new Request("http://localhost:3000/api/v1/admin/audit/retention", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          readReceiptMonths: 0,
          formSubmissionMonths: 60,
          merchMonths: 120,
          auditLogMonths: 36,
        }),
      }),
    );
    expect(invalidRetentionRes.status).toBe(422);

    // Platná aktualizace retenční politiky
    const validRetentionRes = await patchRetentionRoute(
      new Request("http://localhost:3000/api/v1/admin/audit/retention", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          readReceiptMonths: 72,
          formSubmissionMonths: 48,
          merchMonths: 120,
          auditLogMonths: 24,
        }),
      }),
    );
    expect(validRetentionRes.status).toBe(200);
    expect(await getAuditRetentionSettings()).toEqual({
      readReceiptMonths: 72,
      formSubmissionMonths: 48,
      merchMonths: 120,
      auditLogMonths: 24,
    });

    // Anonymní formulář a odeslání od unikátního respondenta
    const secretUser = await createTempUser("Tajný Respondent XYZ");
    const anonForm = await prisma.formDefinition.create({
      data: {
        title: "Anonymní průzkum spokojenosti",
        slug: `anon-form-${randomUUID().slice(0, 8)}`,
        body: {
          intro: "",
          fields: [{ id: "f1", type: "text", label: "Komentář", required: false, options: [] }],
        },
        workflowConfig: {
          isAnonymous: true,
          allowMultipleSubmissions: true,
          confirmationMessage: "Děkujeme.",
          notifyUserIds: [],
          notifySlack: false,
        },
        status: "PUBLISHED",
        authorId: admin.id,
      },
    });
    createdFormIds.push(anonForm.id);
    const anonSubmission = await prisma.formSubmission.create({
      data: {
        formId: anonForm.id,
        userId: secretUser.id,
        payload: { f1: "Anonymní zpětná vazba 98765" },
      },
    });
    createdSubmissionIds.push(anonSubmission.id);

    // Samostatný CSV export formulářů: nesmí prozradit identitu, má BOM a nosniff
    const formsCsvRes = await auditExportRoute(
      new Request("http://localhost:3000/api/v1/admin/audit/export?dataset=form-submissions&format=csv"),
    );
    expect(formsCsvRes.status).toBe(200);
    expect(formsCsvRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(formsCsvRes.headers.get("cache-control")).toBe("private, no-store");
    const formsCsvBytes = new Uint8Array(await formsCsvRes.arrayBuffer());
    expect(Array.from(formsCsvBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const formsCsvText = new TextDecoder("utf-8").decode(formsCsvBytes);
    expect(formsCsvText).toContain("Anonymní zpětná vazba 98765");
    expect(formsCsvText).toContain("Anonymní respondent");
    expect(formsCsvText).not.toContain(secretUser.email);
    expect(formsCsvText).not.toContain(secretUser.name);
    expect(formsCsvText).not.toContain(secretUser.id);

    // Samostatný JSONL export formulářů: nesmí prozradit identitu
    const formsJsonlRes = await auditExportRoute(
      new Request("http://localhost:3000/api/v1/admin/audit/export?dataset=form-submissions&format=jsonl"),
    );
    expect(formsJsonlRes.status).toBe(200);
    const formsJsonlText = await formsJsonlRes.text();
    expect(formsJsonlText).toContain("Anonymní zpětná vazba 98765");
    expect(formsJsonlText).not.toContain(secretUser.email);
    expect(formsJsonlText).not.toContain(secretUser.name);
    expect(formsJsonlText).not.toContain(secretUser.id);

    // Kompletní ZIP archivní balíček
    const archiveRes = await auditArchiveRoute(
      new Request("http://localhost:3000/api/v1/admin/audit/archive"),
    );
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.headers.get("content-type")).toBe("application/zip");
    expect(archiveRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(archiveRes.headers.get("cache-control")).toBe("private, no-store");

    const zipBytes = new Uint8Array(await archiveRes.arrayBuffer());
    const archiveHeaderHash = archiveRes.headers.get("x-archive-sha256");
    expect(archiveHeaderHash).toBe(sha256Hex(zipBytes));

    const extracted = extractZipArchive(zipBytes);
    const manifestRaw = extracted.get("manifest.json");
    expect(manifestRaw).toBeDefined();
    const manifest = JSON.parse(manifestRaw!.toString("utf8")) as AuditArchiveManifest;

    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.exportedBy.email).toBe(admin.email);
    expect(manifest.retentionPolicyMonths.readReceiptMonths).toBe(72);
    expect(manifest.files.map((file) => file.fileName)).toEqual([
      "01-povinne-cteni-potvrzeni.csv",
      "02-formulare-zadosti.csv",
      "03-merch-objednavky-souhlasy.csv",
      "04-merch-kreditovy-ledger.csv",
      "05-audit-log.csv",
    ]);

    for (const fileEntry of manifest.files) {
      const content = extracted.get(fileEntry.fileName);
      expect(content).toBeDefined();
      expect(content!.byteLength).toBe(fileEntry.byteSize);
      expect(sha256Hex(content!)).toBe(fileEntry.sha256);
      expect(Array.from(content!.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    }

    // Ani v ZIP archivu není prozrazena identita anonymního respondenta
    const zipFormsCsv = extracted.get("02-formulare-zadosti.csv")!.toString("utf8");
    expect(zipFormsCsv).toContain("Anonymní zpětná vazba 98765");
    expect(zipFormsCsv).not.toContain(secretUser.email);
    expect(zipFormsCsv).not.toContain(secretUser.name);
    expect(zipFormsCsv).not.toContain(secretUser.id);

    // Zápis AUDIT_ARCHIVE_DOWNLOAD do AuditLog včetně SHA-256 hashů
    const archiveAudit = await prisma.auditLog.findFirst({
      where: {
        action: "AUDIT_ARCHIVE_DOWNLOAD",
        createdAt: { gte: testStartedAt },
      },
      orderBy: { createdAt: "desc" },
    });
    expect(archiveAudit).not.toBeNull();
    expect(archiveAudit?.payload).toMatchObject({
      archiveSha256: archiveHeaderHash,
    });

    // Prohlížeč logů vrací stránkované české popisky
    const logsRes = await auditLogsRoute(
      new Request("http://localhost:3000/api/v1/admin/audit/logs?category=system&page=1&pageSize=10"),
    );
    expect(logsRes.status).toBe(200);
    const logsJson = (await logsRes.json()) as {
      data: {
        items: Array<{ action: string; actionLabel: string; entityTypeLabel: string; createdAtPrague: string }>;
        page: number;
        pageSize: number;
      };
    };
    expect(logsJson.data.page).toBe(1);
    expect(logsJson.data.pageSize).toBe(10);
    const archiveLogItem = logsJson.data.items.find(
      (item) => item.action === "AUDIT_ARCHIVE_DOWNLOAD",
    );
    expect(archiveLogItem?.actionLabel).toBe("Stažení archivního balíčku (.zip)");
    expect(archiveLogItem?.entityTypeLabel).toBe("Archivní balíček");
  });
});
