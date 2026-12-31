export const instant = false;

import Link from "next/link";
import { PageHeader } from "@/components/shared/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { requireManagementAccess } from "@/lib/portal-access";
import { hasEditorPermission } from "@/lib/permissions";
import { listManagedPolls } from "@/features/polls/poll-service";
import { PollsManageList } from "@/features/polls/PollsManageList";

export default async function ManagePollsPage() {
  const user = await requireManagementAccess("news");
  const polls = await listManagedPolls(user);
  const canCreate = user.role === "ADMIN" || hasEditorPermission(user, "news", "canCreate");
  const canEdit = user.role === "ADMIN" || hasEditorPermission(user, "news", "canEdit");
  const canPublish = user.role === "ADMIN" || hasEditorPermission(user, "news", "canPublish");
  const canDelete = user.role === "ADMIN" || hasEditorPermission(user, "news", "canDelete");

  return (
    <div>
      <PageHeader
        title="Správa anket"
        description="Rychlé ankety v Aktualitách včetně ABAC cílení, průběžného vyhodnocení a exportu do CSV."
        actions={
          canCreate ? (
            <Link href="/sprava/ankety/nova" className={buttonVariants({ variant: "default" })}>
              + Nová anketa
            </Link>
          ) : undefined
        }
      />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Sekce aktualit">
        <Link
          href="/sprava/aktuality"
          role="tab"
          aria-selected={false}
          className="rounded-[var(--radius)] border border-[var(--border)] px-3 py-1.5 text-[length:14px] font-semibold text-[var(--text-primary)]"
        >
          Články
        </Link>
        <Link
          href="/sprava/ankety"
          role="tab"
          aria-selected
          className="rounded-[var(--radius)] border border-[var(--brand-primary)] bg-[var(--surface-muted)] px-3 py-1.5 text-[length:14px] font-semibold text-[var(--brand-primary)]"
        >
          Ankety ({polls.length})
        </Link>
      </div>
      <PollsManageList
        canEdit={canEdit}
        canPublish={canPublish}
        canDelete={canDelete}
        polls={polls.map((poll) => ({
          id: poll.id,
          title: poll.title,
          status: poll.status,
          isAnonymous: poll.isAnonymous,
          isMultipleChoice: poll.isMultipleChoice,
          isClosed: poll.isClosed,
          closesAt: poll.closesAt ? poll.closesAt.toISOString() : null,
          totalVoters: poll.totalVoters,
          optionCount: poll.options.length,
          categoryName: poll.category?.name ?? null,
          canViewResults: poll.canViewResults,
        }))}
      />
    </div>
  );
}
