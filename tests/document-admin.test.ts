import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { moveContentToTrash } from "@/features/admin/trash-service";
import { updateDocument } from "@/features/documents/document-service";
import { buildStorageFileName, deleteStoredFile, saveUploadBytes, sha256Hex } from "@/lib/uploads";
import { deleteOrphanTagsBySlugs, replaceDocumentTags } from "@/lib/tag-store";
import { reindexDocument } from "@/lib/rag/index-item";
import { POST as trashRoute } from "@/app/api/v1/admin/trash/route";
import { GET as downloadRoute } from "@/app/api/v1/documents/[id]/download/route";
import { PATCH as documentPatchRoute } from "@/app/api/v1/documents/[id]/route";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const TEST_TITLE_PREFIX = "doc-admin-test-";

async function loadIdentity(email: string): Promise<CurrentUser | null> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    return null;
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

async function requireIdentity(email: string): Promise<CurrentUser> {
  const user = await loadIdentity(email);
  if (!user) {
    throw new Error(`Seed identita ${email} chybí. Spusťte prisma db seed.`);
  }
  return user;
}

async function cleanupDocumentFixtures(): Promise<void> {
  const documents = await prisma.document.findMany({
    where: { title: { startsWith: TEST_TITLE_PREFIX } },
    select: { id: true, storagePath: true },
  });
  const ids = documents.map((document) => document.id);
  if (ids.length > 0) {
    await prisma.documentChunk.deleteMany({ where: { documentId: { in: ids } } });
    await prisma.documentTag.deleteMany({ where: { documentId: { in: ids } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "DOCUMENT", entityId: { in: ids } } });
    await prisma.document.deleteMany({ where: { id: { in: ids } } });
    for (const document of documents) {
      await deleteStoredFile(document.storagePath);
    }
  }
  await deleteOrphanTagsBySlugs(["doc-admin-stitetek", "stav-dokumentu"]);
}

async function createTestDocument(input: {
  uploadedById: string;
  title: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  tags?: string[];
}): Promise<{ id: string; storagePath: string }> {
  const category = await prisma.category.findFirst({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
  if (!category) {
    throw new Error("Chybí kategorie pro testovací dokument.");
  }
  const extension = input.fileName.slice(input.fileName.lastIndexOf(".")) as ".pdf" | ".docx" | ".xlsx" | ".txt";
  const storagePath = buildStorageFileName(extension);
  await saveUploadBytes(storagePath, input.bytes);
  const document = await prisma.document.create({
    data: {
      title: input.title,
      description: "Testovací dokument správy.",
      categoryId: category.id,
      fileName: input.fileName,
      mimeType: input.mimeType,
      byteSize: input.bytes.byteLength,
      storagePath,
      checksumSha256: sha256Hex(input.bytes),
      status: input.status ?? "PUBLISHED",
      uploadedById: input.uploadedById,
    },
  });
  if (input.tags && input.tags.length > 0) {
    const tagged = await replaceDocumentTags(document.id, input.tags);
    if (!tagged.ok) {
      throw new Error("Nepodařilo se uložit testovací štítky dokumentu.");
    }
  }
  return { id: document.id, storagePath };
}

afterEach(async () => {
  authState.user = null;
  await cleanupDocumentFixtures();
});

describe("hromadné trvalé smazání v koši", () => {
  it("ADMIN smaže vybrané položky, EDITOR i USER dostanou 403", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const editor = await requireIdentity("t4@intraweb.local");
    const user = await requireIdentity("t1@intraweb.local");
    const first = await createTestDocument({
      uploadedById: admin.id,
      title: `${TEST_TITLE_PREFIX}purge-a`,
      fileName: "purge-a.txt",
      mimeType: "text/plain",
      bytes: new TextEncoder().encode("První dokument ke smazání.\n"),
      tags: ["doc-admin-stitetek"],
    });
    const second = await createTestDocument({
      uploadedById: admin.id,
      title: `${TEST_TITLE_PREFIX}purge-b`,
      fileName: "purge-b.txt",
      mimeType: "text/plain",
      bytes: new TextEncoder().encode("Druhý dokument ke smazání.\n"),
    });
    await prisma.contentAudience.create({
      data: {
        entityType: "DOCUMENT",
        entityId: first.id,
        groupId: (await prisma.groupDefinition.findFirstOrThrow({ where: { code: "DID" } })).id,
      },
    });
    await moveContentToTrash({ user: admin, entityType: "DOCUMENT", id: first.id });
    await moveContentToTrash({ user: admin, entityType: "DOCUMENT", id: second.id });

    authState.user = editor;
    const editorResponse = await trashRoute(
      new Request("http://localhost:3001/api/v1/admin/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "DOCUMENT", ids: [first.id, second.id], action: "purge" }),
      }),
    );
    expect(editorResponse.status).toBe(403);

    authState.user = user;
    const userResponse = await trashRoute(
      new Request("http://localhost:3001/api/v1/admin/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "DOCUMENT", ids: [first.id, second.id], action: "purge" }),
      }),
    );
    expect(userResponse.status).toBe(403);
    expect(await prisma.document.findUnique({ where: { id: first.id } })).not.toBeNull();

    authState.user = admin;
    const adminResponse = await trashRoute(
      new Request("http://localhost:3001/api/v1/admin/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "DOCUMENT", ids: [first.id, second.id], action: "purge" }),
      }),
    );
    expect(adminResponse.status).toBe(200);
    const payload = (await adminResponse.json()) as { data?: { purged: number } };
    expect(payload.data?.purged).toBe(2);
    expect(await prisma.document.findUnique({ where: { id: first.id } })).toBeNull();
    expect(await prisma.document.findUnique({ where: { id: second.id } })).toBeNull();
    expect(await prisma.documentTag.count({ where: { documentId: first.id } })).toBe(0);
    expect(await prisma.contentAudience.count({ where: { entityType: "DOCUMENT", entityId: first.id } })).toBe(0);
    expect(await prisma.documentChunk.count({ where: { documentId: first.id } })).toBe(0);
    const audit = await prisma.auditLog.findFirst({
      where: { action: "CONTENT_PURGE", entityId: first.id },
    });
    expect(audit).not.toBeNull();
  });
});

describe("otevření a stažení dokumentu", () => {
  it("PDF a TXT umí inline, DOCX zůstane attachment a ABAC C4 pustí T1, T3 vrátí 404", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const t1 = await requireIdentity("t1@intraweb.local");
    const t3 = await requireIdentity("t3@intraweb.local");
    const pdf = await createTestDocument({
      uploadedById: admin.id,
      title: `${TEST_TITLE_PREFIX}inline-pdf`,
      fileName: "nahled.pdf",
      mimeType: "application/pdf",
      bytes: new TextEncoder().encode("%PDF-1.4\n% testovaci nahled\n"),
    });
    const docx = await createTestDocument({
      uploadedById: admin.id,
      title: `${TEST_TITLE_PREFIX}inline-docx`,
      fileName: "sablona.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]),
    });
    const c4 = await prisma.document.findFirst({
      where: { title: "C4 dokument DID a Zlín", deletedAt: null },
    });
    if (!c4) {
      throw new Error("Chybí seed dokumentu C4.");
    }

    authState.user = admin;
    const inlinePdf = await downloadRoute(
      new Request(`http://localhost:3001/api/v1/documents/${pdf.id}/download?disposition=inline&view=adminPreview`),
      { params: Promise.resolve({ id: pdf.id }) },
    );
    expect(inlinePdf.status).toBe(200);
    expect(inlinePdf.headers.get("Content-Disposition")?.startsWith("inline;")).toBe(true);
    expect(inlinePdf.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(inlinePdf.headers.get("Cache-Control")).toBe("private, no-store");

    const attachmentPdf = await downloadRoute(
      new Request(`http://localhost:3001/api/v1/documents/${pdf.id}/download?disposition=attachment&view=adminPreview`),
      { params: Promise.resolve({ id: pdf.id }) },
    );
    expect(attachmentPdf.headers.get("Content-Disposition")?.startsWith("attachment;")).toBe(true);

    const inlineDocx = await downloadRoute(
      new Request(`http://localhost:3001/api/v1/documents/${docx.id}/download?disposition=inline&view=adminPreview`),
      { params: Promise.resolve({ id: docx.id }) },
    );
    expect(inlineDocx.status).toBe(200);
    expect(inlineDocx.headers.get("Content-Disposition")?.startsWith("attachment;")).toBe(true);

    authState.user = t1;
    const t1Inline = await downloadRoute(
      new Request(`http://localhost:3001/api/v1/documents/${c4.id}/download?disposition=inline`),
      { params: Promise.resolve({ id: c4.id }) },
    );
    expect(t1Inline.status).toBe(200);
    expect(t1Inline.headers.get("Content-Disposition")?.startsWith("inline;")).toBe(true);

    authState.user = t3;
    const t3Denied = await downloadRoute(
      new Request(`http://localhost:3001/api/v1/documents/${c4.id}/download?disposition=inline`),
      { params: Promise.resolve({ id: c4.id }) },
    );
    expect(t3Denied.status).toBe(404);
  });
});

describe("rychlá změna stavu dokumentu a RAG", () => {
  it("publikovaný dokument se zaindexuje, archivace chunky smaže a opětovná publikace je obnoví", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const document = await createTestDocument({
      uploadedById: admin.id,
      title: `${TEST_TITLE_PREFIX}rag-stav`,
      fileName: "rag-stav.txt",
      mimeType: "text/plain",
      bytes: new TextEncoder().encode("Obsah pro RAG indexaci změny stavu dokumentu.\n"),
      status: "PUBLISHED",
    });
    await reindexDocument(document.id);
    expect(await prisma.documentChunk.count({ where: { documentId: document.id } })).toBeGreaterThan(0);

    authState.user = admin;
    const archived = await documentPatchRoute(
      new Request(`http://localhost:3001/api/v1/documents/${document.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ARCHIVED" }),
      }),
      { params: Promise.resolve({ id: document.id }) },
    );
    expect(archived.status).toBe(200);
    expect((await prisma.document.findUnique({ where: { id: document.id } }))?.status).toBe("ARCHIVED");
    expect(await prisma.documentChunk.count({ where: { documentId: document.id } })).toBe(0);

    const published = await documentPatchRoute(
      new Request(`http://localhost:3001/api/v1/documents/${document.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      }),
      { params: Promise.resolve({ id: document.id }) },
    );
    expect(published.status).toBe(200);
    expect((await prisma.document.findUnique({ where: { id: document.id } }))?.status).toBe("PUBLISHED");
    expect(await prisma.documentChunk.count({ where: { documentId: document.id } })).toBeGreaterThan(0);

    const tagged = await updateDocument({
      user: admin,
      id: document.id,
      tags: ["stav-dokumentu"],
    });
    expect(tagged.ok).toBe(true);
    expect(await prisma.documentTag.count({ where: { documentId: document.id } })).toBe(1);
  });
});
