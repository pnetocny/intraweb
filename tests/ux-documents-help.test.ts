import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { buildStorageFileName, deleteStoredFile, saveUploadBytes, sha256Hex } from "@/lib/uploads";
import { POST as documentsBulkRoute } from "@/app/api/v1/documents/bulk/route";
import { GET as documentsExportRoute } from "@/app/api/v1/documents/export/route";
import { POST as documentsPostRoute } from "@/app/api/v1/documents/route";
import { buildHelpSectionsForUser } from "@/features/help/help-content";
import { buildSearchNavItems, buildSidebarNav } from "@/lib/navigation";
import { MODULE_KEYS } from "@/lib/module-keys";
import { TEST_USERS } from "@/lib/test-fixtures";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const ORIGINAL_ENV = { ...process.env };
const TEST_PREFIX = "ux-doc-help-test-";

async function loadIdentity(email: string): Promise<CurrentUser> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    throw new Error(`Chybí seed identita ${email}`);
  }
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

async function cleanup() {
  const docs = await prisma.document.findMany({
    where: { title: { startsWith: TEST_PREFIX } },
    select: { id: true, storagePath: true },
  });
  const ids = docs.map((d) => d.id);
  if (ids.length > 0) {
    await prisma.documentChunk.deleteMany({ where: { documentId: { in: ids } } });
    await prisma.documentTag.deleteMany({ where: { documentId: { in: ids } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "DOCUMENT", entityId: { in: ids } } });
    await prisma.document.deleteMany({ where: { id: { in: ids } } });
    for (const d of docs) {
      await deleteStoredFile(d.storagePath);
    }
  }
}

afterEach(async () => {
  authState.user = null;
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) {
      delete process.env[key];
    }
  }
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (key === "NODE_ENV") {
      continue;
    }
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  await cleanup();
});

async function createDraftDoc(uploadedById: string, suffix: string) {
  const category = await prisma.category.findFirstOrThrow({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
  const bytes = new TextEncoder().encode(`Obsah dokumentu ${suffix}\n`);
  const storagePath = buildStorageFileName(".txt");
  await saveUploadBytes(storagePath, bytes);
  return prisma.document.create({
    data: {
      title: `${TEST_PREFIX}${suffix}`,
      description: "Testovací dokument",
      categoryId: category.id,
      fileName: `${suffix}.txt`,
      mimeType: "text/plain",
      byteSize: bytes.byteLength,
      storagePath,
      checksumSha256: sha256Hex(bytes),
      status: "DRAFT",
      uploadedById,
    },
  });
}

describe("Hromadné akce dokumentů (publikace, koncept, CSV vybraných) a limit uploadu", () => {
  it("ADMIN hromadně publikuje i převede na koncept vybrané dokumenty a editor bez canPublish dostane 403", async () => {
    process.env.GEMINI_MODE = "mock";
    const admin = await loadIdentity("t5@intraweb.local");
    const editorWithoutPublish: CurrentUser = {
      ...(await loadIdentity("t4@intraweb.local")),
      role: "EDITOR",
      editorPermissions: [
        {
          moduleKey: "documents",
          canView: true,
          canCreate: true,
          canEdit: true,
          canPublish: false,
          canDelete: false,
          canManage: false,
        },
      ],
    };

    const docA = await createDraftDoc(admin.id, "bulk-a");
    const docB = await createDraftDoc(admin.id, "bulk-b");

    // Editor bez canPublish nesmí hromadně publikovat
    authState.user = editorWithoutPublish;
    const forbiddenRes = await documentsBulkRoute(
      new Request("http://localhost:3001/api/v1/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [docA.id, docB.id], action: "publish" }),
      }),
    );
    expect(forbiddenRes.status).toBe(403);

    // ADMIN hromadně publikuje oba dokumenty
    authState.user = admin;
    const pubRes = await documentsBulkRoute(
      new Request("http://localhost:3001/api/v1/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [docA.id, docB.id], action: "publish" }),
      }),
    );
    expect(pubRes.status).toBe(200);
    const pubPayload = (await pubRes.json()) as { data?: { updated: number; skipped: number } };
    expect(pubPayload.data).toMatchObject({ updated: 2, skipped: 0 });

    const refreshedA = await prisma.document.findUnique({ where: { id: docA.id } });
    expect(refreshedA?.status).toBe("PUBLISHED");
    expect(refreshedA?.publishedAt).not.toBeNull();
    expect(await prisma.documentChunk.count({ where: { documentId: docA.id } })).toBeGreaterThan(0);

    // Opětovné hromadné publikování je přeskočí jako already_published
    const repeatRes = await documentsBulkRoute(
      new Request("http://localhost:3001/api/v1/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [docA.id], action: "publish" }),
      }),
    );
    const repeatPayload = (await repeatRes.json()) as {
      data?: { updated: number; skipped: number; errors: Array<{ issue: string }> };
    };
    expect(repeatPayload.data?.updated).toBe(0);
    expect(repeatPayload.data?.errors[0]?.issue).toBe("already_published");

    // Hromadné převedení na koncept smaže RAG chunky
    const draftRes = await documentsBulkRoute(
      new Request("http://localhost:3001/api/v1/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [docA.id], action: "draft" }),
      }),
    );
    expect(draftRes.status).toBe(200);
    expect((await prisma.document.findUnique({ where: { id: docA.id } }))?.status).toBe("DRAFT");
    expect(await prisma.documentChunk.count({ where: { documentId: docA.id } })).toBe(0);
  });

  it("CSV export dokumentů podporuje výběr konkrétních ids a validuje UUID", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const docA = await createDraftDoc(admin.id, "csv-a");
    const docB = await createDraftDoc(admin.id, "csv-b");

    authState.user = admin;
    const badRes = await documentsExportRoute(
      new Request("http://localhost:3001/api/v1/documents/export?ids=not-a-uuid"),
    );
    expect(badRes.status).toBe(422);

    const okRes = await documentsExportRoute(
      new Request(`http://localhost:3001/api/v1/documents/export?ids=${docA.id}`),
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(okRes.headers.get("Cache-Control")).toBe("private, no-store");
    const csvBytes = new Uint8Array(await okRes.arrayBuffer());
    expect([csvBytes[0], csvBytes[1], csvBytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const csvText = new TextDecoder("utf-8").decode(csvBytes);
    expect(csvText).toContain(docA.title);
    expect(csvText).not.toContain(docB.title);
  });

  it("POST /api/v1/documents odmítne soubor přesahující MAX_UPLOAD_MB s českou chybovou hláškou", async () => {
    process.env.MAX_UPLOAD_MB = "1";
    const admin = await loadIdentity("t5@intraweb.local");
    const category = await prisma.category.findFirstOrThrow({ where: { isActive: true } });
    authState.user = admin;

    const oversized = new Uint8Array(1024 * 1024 + 512);
    oversized[0] = 0x25; // %PDF
    oversized[1] = 0x50;
    oversized[2] = 0x44;
    oversized[3] = 0x46;

    const form = new FormData();
    form.set("file", new File([oversized], "velky.pdf", { type: "application/pdf" }));
    form.set("title", "Velký PDF");
    form.set("categoryId", category.id);

    const res = await documentsPostRoute(
      new Request("http://localhost:3001/api/v1/documents", {
        method: "POST",
        body: form,
      }),
    );
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error?: { message?: string; details?: Array<{ issue: string }> } };
    expect(body.error?.details?.[0]?.issue).toBe("file_too_large");
    expect(body.error?.message).toMatch(/1 MB/);
  });
});

describe("Nápověda podle rolí (USER, EDITOR, ADMIN) a navigace", () => {
  it("zobrazí sekce a FAQ striktně podle role a respektuje vypnuté moduly", () => {
    const userHelp = buildHelpSectionsForUser({
      role: "USER",
      enabledModules: MODULE_KEYS,
      maxUploadMb: 25,
    });
    expect(userHelp.sections.map((s) => s.scope)).toEqual(["USER"]);
    expect(userHelp.faq.every((f) => f.minRole === "USER")).toBe(true);

    const editorHelp = buildHelpSectionsForUser({
      role: "EDITOR",
      enabledModules: MODULE_KEYS,
      maxUploadMb: 25,
    });
    expect(editorHelp.sections.map((s) => s.scope)).toEqual(["USER", "EDITOR"]);
    expect(editorHelp.faq.some((f) => f.minRole === "EDITOR")).toBe(true);
    expect(editorHelp.faq.some((f) => f.minRole === "ADMIN")).toBe(false);

    const adminHelp = buildHelpSectionsForUser({
      role: "ADMIN",
      enabledModules: MODULE_KEYS,
      maxUploadMb: 25,
    });
    expect(adminHelp.sections.map((s) => s.scope)).toEqual(["USER", "EDITOR", "ADMIN"]);
    expect(adminHelp.faq.some((f) => f.minRole === "ADMIN")).toBe(true);

    const withoutChatbot = buildHelpSectionsForUser({
      role: "ADMIN",
      enabledModules: MODULE_KEYS.filter((m) => m !== "chatbot"),
      maxUploadMb: 25,
    });
    expect(withoutChatbot.sections.every((s) => s.cards.every((c) => c.moduleKey !== "chatbot"))).toBe(true);
    expect(withoutChatbot.faq.some((f) => f.moduleKey === "chatbot")).toBe(false);

    // Ověření nových témat v nápovědě (Seznam dokumentů, hromadná změna kategorie, hledání/řazení dokumentů, nastavení chatbota)
    expect(adminHelp.faq.some((f) => f.id === "faq-documents-search-sort")).toBe(true);
    expect(adminHelp.faq.some((f) => f.id === "faq-doc-list-block")).toBe(true);
    expect(adminHelp.faq.some((f) => f.id === "faq-bulk-category")).toBe(true);
    expect(adminHelp.sections[2]?.cards.some((c) => c.id === "admin-chatbot")).toBe(true);
  });

  it("odkaz /napoveda je v bočním menu i vyhledávání pro všechny role", () => {
    for (const user of [TEST_USERS.T1, TEST_USERS.T4, TEST_USERS.T5]) {
      const nav = buildSidebarNav(user, MODULE_KEYS);
      expect(nav.some((item) => item.href === "/napoveda" && item.label === "Nápověda")).toBe(true);
      const search = buildSearchNavItems(user, MODULE_KEYS);
      expect(search.some((item) => item.href === "/napoveda")).toBe(true);
    }
  });
});
