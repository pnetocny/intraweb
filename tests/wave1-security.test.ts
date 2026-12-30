import "dotenv/config";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import {
  resolveMerchImagePath,
  validateMerchImage,
} from "@/features/merch/merch-uploads";
import { isPathInsidePublicDir, resolveStoredFilePath } from "@/lib/uploads";
import { POST as uploadMerchImageRoute } from "@/app/api/v1/merch/admin/products/[id]/image/route";
import { GET as getMerchImageRoute } from "@/app/api/v1/merch/products/[id]/image/route";
import { PATCH as patchFormSubmissionRoute } from "@/app/api/v1/forms/[id]/submissions/[submissionId]/route";
import { GET as adminReadReceiptsExportRoute } from "@/app/api/v1/admin/read-receipts/export/route";
import { GET as articlesExportRoute } from "@/app/api/v1/articles/export/route";
import { GET as documentsExportRoute } from "@/app/api/v1/documents/export/route";
import { GET as formSubmissionsExportRoute } from "@/app/api/v1/forms/[id]/submissions/export/route";
import { GET as mandatoryReadExportRoute } from "@/app/api/v1/mandatory-reads/[id]/export/route";
import { GET as merchPayrollExportRoute } from "@/app/api/v1/merch/orders/export-payroll/route";
import { GET as quickLinksRoute } from "@/app/api/v1/quick-links/route";
import { POST as mediaUploadRoute } from "@/app/api/v1/media/route";
import { proxy } from "@/proxy";
import { sessionCookieName } from "@/lib/session-cookie";
import { sanitizeIntegrationText } from "@/lib/adapters/sanitize";
import { assertDemoSeedAllowed, bootstrapAdminFromEnv, parseBootstrapAdminEmail } from "@/lib/seed-guards";
import { findUserForAdfsProfile } from "@/lib/adapters/adfs";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

const VALID_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

const VALID_WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);

async function requireIdentity(email: string): Promise<CurrentUser> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    throw new Error(`Chybí seed identita ${email}.`);
  }
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    groups: user.groups
      .filter((membership) => membership.group.isActive)
      .map((membership) => ({
        category: membership.group.category,
        code: membership.group.code,
        isActive: membership.group.isActive,
      })),
    editorPermissions: user.editorPermissions,
  };
}

const savedEnv = {
  NODE_ENV: process.env.NODE_ENV,
  AUTH_MODE: process.env.AUTH_MODE,
  AUTH_URL: process.env.AUTH_URL,
  APP_URL: process.env.APP_URL,
  UPLOAD_DIR: process.env.UPLOAD_DIR,
  SLACK_WEBHOOK_FORM_SUBMISSION: process.env.SLACK_WEBHOOK_FORM_SUBMISSION,
};

afterEach(() => {
  authState.user = null;
  process.env.AUTH_MODE = savedEnv.AUTH_MODE;
  process.env.AUTH_URL = savedEnv.AUTH_URL;
  process.env.APP_URL = savedEnv.APP_URL;
  if (savedEnv.UPLOAD_DIR === undefined) {
    delete process.env.UPLOAD_DIR;
  } else {
    process.env.UPLOAD_DIR = savedEnv.UPLOAD_DIR;
  }
  if (savedEnv.SLACK_WEBHOOK_FORM_SUBMISSION === undefined) {
    delete process.env.SLACK_WEBHOOK_FORM_SUBMISSION;
  } else {
    process.env.SLACK_WEBHOOK_FORM_SUBMISSION = savedEnv.SLACK_WEBHOOK_FORM_SUBMISSION;
  }
});

describe("Vlna 1 — bezpečnost merch obrázků a UPLOAD_DIR (#4, #20)", () => {
  it("odmítne .svg, .gif, falešné magic bytes i application/octet-stream a povolí jen platné JPEG/PNG/WebP", () => {
    expect(validateMerchImage({ originalName: "triko.png", mimeType: "image/png", bytes: VALID_PNG }).ok).toBe(true);
    expect(validateMerchImage({ originalName: "triko.jpg", mimeType: "image/jpeg", bytes: VALID_JPEG }).ok).toBe(true);
    expect(validateMerchImage({ originalName: "triko.webp", mimeType: "image/webp", bytes: VALID_WEBP }).ok).toBe(true);

    const svg = validateMerchImage({
      originalName: "xss.svg",
      mimeType: "image/svg+xml",
      bytes: new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>"),
    });
    expect(svg.ok).toBe(false);

    const gif = validateMerchImage({
      originalName: "anim.gif",
      mimeType: "image/gif",
      bytes: new TextEncoder().encode("GIF89a"),
    });
    expect(gif.ok).toBe(false);

    const fakePng = validateMerchImage({
      originalName: "fake.png",
      mimeType: "image/png",
      bytes: new TextEncoder().encode("<script>alert(1)</script>"),
    });
    expect(fakePng.ok).toBe(false);

    const octetStream = validateMerchImage({
      originalName: "triko.png",
      mimeType: "application/octet-stream",
      bytes: VALID_PNG,
    });
    expect(octetStream.ok).toBe(false);

    expect(resolveMerchImagePath("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1.svg")).toBeNull();
  });

  it("odmítne UPLOAD_DIR uvnitř public/ v uploads.ts i merch-uploads.ts", () => {
    process.env.UPLOAD_DIR = path.resolve(process.cwd(), "public", "uploads-bad");
    expect(isPathInsidePublicDir(path.resolve(process.cwd(), "public", "uploads-bad", "test.png"))).toBe(true);
    expect(resolveStoredFilePath("11111111-1111-4111-8111-111111111111.pdf")).toBeNull();
    expect(resolveMerchImagePath("11111111-1111-4111-8111-111111111111.png")).toBeNull();
  });

  it("POST /api/v1/merch/admin/products/[id]/image odmítne SVG a GET /image pošle sandbox CSP + nosniff", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const product = await prisma.merchProduct.create({
      data: {
        name: "Wave1 Test Merch",
        slug: `wave1-merch-${Date.now()}`,
        description: "Test",
        creditPrice: 100,
        status: "ACTIVE",
      },
    });
    let uploadedPath: string | null = null;
    try {
      authState.user = admin;

      const svgForm = new FormData();
      svgForm.append("file", new File(["<svg onload=alert(1)/>"], "xss.svg", { type: "image/svg+xml" }));
      const svgRes = await uploadMerchImageRoute(
        new Request(`http://localhost:3000/api/v1/merch/admin/products/${product.id}/image`, {
          method: "POST",
          body: svgForm,
        }),
        { params: Promise.resolve({ id: product.id }) },
      );
      expect(svgRes.status).toBe(422);

      const pngForm = new FormData();
      pngForm.append("file", new File([VALID_PNG], "ok.png", { type: "image/png" }));
      const pngRes = await uploadMerchImageRoute(
        new Request(`http://localhost:3000/api/v1/merch/admin/products/${product.id}/image`, {
          method: "POST",
          body: pngForm,
        }),
        { params: Promise.resolve({ id: product.id }) },
      );
      expect(pngRes.status).toBe(200);

      const refreshed = await prisma.merchProduct.findUnique({ where: { id: product.id } });
      uploadedPath = refreshed?.imagePath ?? null;
      expect(uploadedPath).toMatch(/\.png$/);

      const getRes = await getMerchImageRoute(
        new Request(`http://localhost:3000/api/v1/merch/products/${product.id}/image`),
        { params: Promise.resolve({ id: product.id }) },
      );
      expect(getRes.status).toBe(200);
      expect(getRes.headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
      expect(getRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(getRes.headers.get("Cache-Control")).toBe("private, no-store");
    } finally {
      if (uploadedPath) {
        const resolved = resolveMerchImagePath(uploadedPath);
        if (resolved) {
          await unlink(resolved).catch(() => undefined);
        }
      }
      await prisma.merchProduct.delete({ where: { id: product.id } });
    }
  });
});

describe("Vlna 1 — eskalace oprávnění formulářového workflow (#6)", () => {
  it("vrátí 403 pro read-only EDITORA s forms.canView (i autora) a 200 pro forms.canManage", async () => {
    const t4 = await requireIdentity("t4@intraweb.local");
    const t1 = await requireIdentity("t1@intraweb.local");
    const form = await prisma.formDefinition.create({
      data: {
        title: "Wave1 RBAC Form",
        slug: `wave1-form-${Date.now()}`,
        status: "PUBLISHED",
        authorId: t4.id,
        body: { blocks: [], fields: [{ id: "q1", type: "text", label: "Dotaz", required: true, options: [] }] },
        workflowConfig: {
          isAnonymous: false,
          allowMultipleSubmissions: true,
          confirmationMessage: "OK",
          notifyUserIds: [],
          notifySlack: false,
        },
      },
    });
    const submission = await prisma.formSubmission.create({
      data: { formId: form.id, userId: t1.id, payload: { q1: "Ahoj" } },
    });

    try {
      authState.user = {
        ...t4,
        editorPermissions: [
          {
            moduleKey: "forms",
            canView: true,
            canCreate: false,
            canEdit: false,
            canPublish: false,
            canDelete: false,
            canManage: false,
            canMarkMandatory: false,
            canViewReceipts: false,
          },
        ],
      };

      const deniedRes = await patchFormSubmissionRoute(
        new Request(`http://localhost:3000/api/v1/forms/${form.id}/submissions/${submission.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workflowStatus: "IN_PROGRESS", internalNote: "Pokus read-only" }),
        }),
        { params: Promise.resolve({ id: form.id, submissionId: submission.id }) },
      );
      expect(deniedRes.status).toBe(403);

      authState.user = {
        ...t4,
        editorPermissions: [
          {
            moduleKey: "forms",
            canView: true,
            canCreate: false,
            canEdit: false,
            canPublish: false,
            canDelete: false,
            canManage: true,
            canMarkMandatory: false,
            canViewReceipts: false,
          },
        ],
      };

      const allowedRes = await patchFormSubmissionRoute(
        new Request(`http://localhost:3000/api/v1/forms/${form.id}/submissions/${submission.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workflowStatus: "IN_PROGRESS", internalNote: "Schváleno" }),
        }),
        { params: Promise.resolve({ id: form.id, submissionId: submission.id }) },
      );
      expect(allowedRes.status).toBe(200);
    } finally {
      await prisma.formDefinition.delete({ where: { id: form.id } });
    }
  });
});

describe("Vlna 1 — nosniff na všech 6 CSV exportech a ModuleConfig blokace (#19, #21)", () => {
  it("všech 6 CSV export endpointů vrací X-Content-Type-Options: nosniff", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    authState.user = admin;

    const mandatoryArticle = await prisma.article.findFirstOrThrow({
      where: { isMandatory: true, status: "PUBLISHED", deletedAt: null },
    });
    const form = await prisma.formDefinition.findFirstOrThrow({
      where: { deletedAt: null },
    });

    const responses = await Promise.all([
      adminReadReceiptsExportRoute(new Request("http://localhost:3000/api/v1/admin/read-receipts/export")),
      articlesExportRoute(new Request("http://localhost:3000/api/v1/articles/export")),
      documentsExportRoute(new Request("http://localhost:3000/api/v1/documents/export")),
      formSubmissionsExportRoute(new Request(`http://localhost:3000/api/v1/forms/${form.id}/submissions/export`), {
        params: Promise.resolve({ id: form.id }),
      }),
      mandatoryReadExportRoute(
        new Request(`http://localhost:3000/api/v1/mandatory-reads/${mandatoryArticle.id}/export`),
        { params: Promise.resolve({ id: mandatoryArticle.id }) },
      ),
      merchPayrollExportRoute(new Request("http://localhost:3000/api/v1/merch/orders/export-payroll")),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    }
  });

  it("blokuje vypnuté moduly na admin read-receipts export, quick-links a POST /api/v1/media bez entityType", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const editor = await requireIdentity("t4@intraweb.local");

    await prisma.moduleConfig.update({ where: { moduleKey: "news" }, data: { enabled: false } });
    try {
      authState.user = admin;
      const exportRes = await adminReadReceiptsExportRoute(
        new Request("http://localhost:3000/api/v1/admin/read-receipts/export"),
      );
      expect(exportRes.status).toBe(404);
      const exportPayload = (await exportRes.json()) as { error?: { code?: string } };
      expect(exportPayload.error?.code).toBe("MODULE_DISABLED");

      // Editor T4 má právo jen na news; když je news vypnuté, POST /api/v1/media bez entityType selže fail-closed
      authState.user = editor;
      const formData = new FormData();
      formData.append("file", new File([VALID_PNG], "obrazek.png", { type: "image/png" }));
      const mediaRes = await mediaUploadRoute(
        new Request("http://localhost:3000/api/v1/media", { method: "POST", body: formData }),
      );
      expect(mediaRes.status).toBe(404);
      const mediaPayload = (await mediaRes.json()) as { error?: { code?: string } };
      expect(mediaPayload.error?.code).toBe("MODULE_DISABLED");
    } finally {
      await prisma.moduleConfig.update({ where: { moduleKey: "news" }, data: { enabled: true } });
    }

    await prisma.moduleConfig.update({ where: { moduleKey: "dashboard" }, data: { enabled: false } });
    try {
      authState.user = admin;
      const qlRes = await quickLinksRoute(new Request("http://localhost:3000/api/v1/quick-links"));
      expect(qlRes.status).toBe(404);
      const qlPayload = (await qlRes.json()) as { error?: { code?: string } };
      expect(qlPayload.error?.code).toBe("MODULE_DISABLED");
    } finally {
      await prisma.moduleConfig.update({ where: { moduleKey: "dashboard" }, data: { enabled: true } });
    }
  });
});

describe("Vlna 1 — security headers, sessionCookieName, sanitize a seed guardy (#2, #5, #22, #27, #28)", () => {
  it("proxy nastaví security hlavičky, nezmění sandbox CSP u binárních cest a HSTS jen při HTTPS", () => {
    const httpReq = new NextRequest("http://localhost:3000/prihlaseni");
    const httpRes = proxy(httpReq);
    expect(httpRes.headers.get("X-Frame-Options")).toBe("DENY");
    expect(httpRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(httpRes.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(httpRes.headers.get("Content-Security-Policy")).toContain("worker-src 'self'");
    expect(httpRes.headers.get("Strict-Transport-Security")).toBeNull();

    const httpsReq = new NextRequest("http://localhost:3000/prihlaseni", {
      headers: { "x-forwarded-proto": "https" },
    });
    const httpsRes = proxy(httpsReq);
    expect(httpsRes.headers.get("Strict-Transport-Security")).toContain("max-age=");

    const mediaReq = new NextRequest("http://localhost:3000/api/v1/media/11111111-1111-4111-8111-111111111111");
    const mediaRes = proxy(mediaReq);
    expect(mediaRes.headers.get("Content-Security-Policy")).toBeNull();
  });

  it("sessionCookieName rozlišuje HTTP compose a HTTPS produkci", () => {
    process.env.AUTH_URL = "http://localhost:3000";
    expect(sessionCookieName(new Request("http://localhost:3000/api/v1/me"))).toBe("authjs.session-token");
    expect(
      sessionCookieName(
        new Request("http://localhost:3000/api/v1/me", { headers: { "x-forwarded-proto": "https" } }),
      ),
    ).toBe("__Secure-authjs.session-token");

    process.env.AUTH_URL = "https://intraweb.example.corp";
    expect(sessionCookieName(new Request("http://127.0.0.1:3000/api/v1/me"))).toBe("__Secure-authjs.session-token");
  });

  it("rediguje SLACK_WEBHOOK_FORM_SUBMISSION v sanitizeIntegrationText", () => {
    process.env.SLACK_WEBHOOK_FORM_SUBMISSION = "https://example.invalid/super-secret-form-webhook";
    const cleaned = sanitizeIntegrationText("Selhalo volání https://example.invalid/super-secret-form-webhook");
    expect(cleaned).not.toContain("super-secret-form-webhook");
    expect(cleaned).toContain("[skryto]");
  });

  it("assertDemoSeedAllowed zakáže NODE_ENV=production i s AUTH_MODE=DEV a zakáže AUTH_MODE=ADFS", () => {
    expect(() => assertDemoSeedAllowed({ NODE_ENV: "production", AUTH_MODE: "DEV" })).toThrow();
    expect(() => assertDemoSeedAllowed({ NODE_ENV: "production", AUTH_MODE: "ADFS" })).toThrow();
    expect(() => assertDemoSeedAllowed({ NODE_ENV: "development", AUTH_MODE: "ADFS" })).toThrow();
    expect(() => assertDemoSeedAllowed({ NODE_ENV: "development", AUTH_MODE: "DEV" })).not.toThrow();
  });

  it("bootstrapAdminFromEnv založí prvního ADMINa s adObjectId=null připraveného na ADFS spárování", async () => {
    expect(() => parseBootstrapAdminEmail({ BOOTSTRAP_ADMIN_EMAIL: "neplatny-email" })).toThrow();

    const email = `wave1-bootstrap-admin-${Date.now()}@intraweb.local`;
    try {
      const first = await bootstrapAdminFromEnv(prisma, {
        BOOTSTRAP_ADMIN_EMAIL: email,
        BOOTSTRAP_ADMIN_NAME: "Bootstrap Správce",
      });
      expect(first.action).toBe("created");
      expect(first.email).toBe(email);

      const created = await prisma.user.findUnique({ where: { email } });
      expect(created?.role).toBe("ADMIN");
      expect(created?.isActive).toBe(true);
      expect(created?.adObjectId).toBeNull();

      // Ověření, že findUserForAdfsProfile účet spáruje při prvním ADFS přihlášení
      const matched = await findUserForAdfsProfile({
        email,
        name: "Bootstrap Správce",
        adObjectId: "adfs-oid-bootstrap-1",
        groups: [],
      });
      expect(matched?.id).toBe(created?.id);

      // Idempotentní opakovaný běh
      const second = await bootstrapAdminFromEnv(prisma, {
        BOOTSTRAP_ADMIN_EMAIL: email,
      });
      expect(second.action).toBe("unchanged");
    } finally {
      const user = await prisma.user.findUnique({ where: { email } });
      if (user) {
        await prisma.auditLog.deleteMany({ where: { entityType: "User", entityId: user.id } });
        await prisma.user.delete({ where: { id: user.id } });
      }
    }
  });
});
