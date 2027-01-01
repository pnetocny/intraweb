export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { hasEditorPermission } from "@/lib/permissions";
import { getManagedPoll, getManagedPollResults } from "@/features/polls/poll-service";
import { PollEditorForm } from "@/features/polls/PollEditorForm";
import { PollResultsPanel } from "@/features/polls/PollResultsPanel";
import { prisma } from "@/lib/db";

export default async function EditPollPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireManagementAccess("news");
  const { id } = await params;
  const poll = await getManagedPoll(user, id);
  if (!poll) {
    notFound();
  }

  const [resultsOutcome, categories, articles] = await Promise.all([
    poll.canViewResults ? getManagedPollResults(user, poll.id) : Promise.resolve(null),
    prisma.category.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    prisma.article.findMany({
      where: { deletedAt: null, OR: [{ poll: null }, { id: poll.articleId ?? undefined }] },
      orderBy: { updatedAt: "desc" },
      take: 40,
      select: { id: true, title: true },
    }),
  ]);

  const canEdit = user.role === "ADMIN" || hasEditorPermission(user, "news", "canEdit");
  const canPublish = user.role === "ADMIN" || hasEditorPermission(user, "news", "canPublish");

  return (
    <div>
      <p className="mb-3">
        <Link
          href="/sprava/aktuality"
          className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Zpět na správu aktualit
        </Link>
      </p>
      <PageHeader
        title={poll.title}
        description="Vyhodnocení hlasování, export CSV a úprava parametrů ankety."
      />
      {resultsOutcome && resultsOutcome.ok ? (
        <PollResultsPanel results={resultsOutcome.results} canEdit={canEdit} />
      ) : null}
      {canEdit ? (
        <PollEditorForm
          pollId={poll.id}
          categories={categories}
          articles={articles}
          canPublish={canPublish}
          initial={{
            title: poll.title,
            description: poll.description,
            status: poll.status,
            isMultipleChoice: poll.isMultipleChoice,
            isAnonymous: poll.isAnonymous,
            allowChangeVote: poll.allowChangeVote,
            showResultsPolicy: poll.showResultsPolicy,
            closesAt: poll.closesAt ? poll.closesAt.toISOString() : null,
            categoryId: poll.categoryId,
            articleId: poll.articleId,
            coverMediaId: poll.coverMediaId,
            groupIds: poll.groupIds,
            options: poll.options.map((opt) => ({ id: opt.id, label: opt.label })),
          }}
        />
      ) : null}
    </div>
  );
}
