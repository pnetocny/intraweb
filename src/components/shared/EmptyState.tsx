import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] px-6 py-12 text-center">
      <Icon className="size-6 text-[var(--text-muted)]" aria-hidden />
      <h2 className="mt-4 text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">{title}</h2>
      <p className="mt-2 max-w-[var(--article-max)] text-[length:14px] leading-5 text-[var(--text-muted)]">{description}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
