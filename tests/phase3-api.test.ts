import "dotenv/config";
import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { listReaderArticles } from "@/features/news/article-service";
import { getDocumentForDownload } from "@/features/documents/document-service";
import type { CurrentUser } from "@/lib/current-user";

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

describe("čtenářské API C4 a download dokumentu", () => {
  it("T1 v čtenářském API vidí C4, T3 ne", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    const t3 = await loadIdentity("t3@intraweb.local");
    if (!t1 || !t3) {
      throw new Error("Seed identit T1/T3 chybí. Spusťte prisma db seed.");
    }
    const t1Articles = await listReaderArticles(t1);
    const t3Articles = await listReaderArticles(t3);
    expect(t1Articles.some((article) => article.slug === "c4-did-zlin")).toBe(true);
    expect(t3Articles.some((article) => article.slug === "c4-did-zlin")).toBe(false);
  });

  it("T1 stáhne dokument C4, T3 dostane prázdný výsledek odpovídající 404", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    const t3 = await loadIdentity("t3@intraweb.local");
    const document = await prisma.document.findFirst({
      where: { title: "C4 dokument DID a Zlín", deletedAt: null },
    });
    if (!t1 || !t3 || !document) {
      throw new Error("Chybí seed dokumentu C4 nebo identity.");
    }
    const allowed = await getDocumentForDownload({ user: t1, id: document.id, view: "reader" });
    const denied = await getDocumentForDownload({ user: t3, id: document.id, view: "reader" });
    expect(allowed?.document.id).toBe(document.id);
    expect(denied).toBeNull();
  });
});
