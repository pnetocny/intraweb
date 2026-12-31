export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { hasEditorPermission } from "@/lib/permissions";
import { PollEditorForm } from "@/features/polls/PollEditorForm";
import { prisma } from "@/lib/db";

export default async function NewPollPage() {
  const user = await requireManagementAccess("news");
  if (user.role !== "ADMIN" && !hasEditorPermission(user, "news", "canCreate")) {
    notFound();
  }
  const [categories, articles] = await Promise.all([
    prisma.category.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    prisma.article.findMany({
      where: { deletedAt: null, poll: null },
      orderBy: { updatedAt: "desc" },
      take: 40,
      select: { id: true, title: true },
    }),
  ]);

  return (
    <div>
      <PageHeader
        title="Nová anketa"
        description="Vytvořte rychlou anketu pro feed Aktualit, domovskou stránku nebo pod vybraný článek."
      />
      <PollEditorForm
        categories={categories}
        articles={articles}
        canPublish={user.role === "ADMIN" || hasEditorPermission(user, "news", "canPublish")}
      />
    </div>
  );
}
