import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { QuickLinkIcon } from "@/features/dashboard/QuickLinkIcon";

export type QuickLinkItem = {
  id: string;
  title: string;
  url: string;
  icon: string;
  scope: "GLOBAL" | "USER";
};

function isExternal(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://") || url.startsWith("mailto:");
}

export function QuickLinksWidget({
  links,
  canManageGlobal = false,
}: {
  links: QuickLinkItem[];
  canManageGlobal?: boolean;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">Rychlé odkazy</h2>
        <Link
          href={canManageGlobal ? "/sprava/rychle-odkazy" : "/nastaveni-uctu#nastenka"}
          className="text-[length:13px] font-medium text-[var(--text-muted)] underline-offset-4 hover:text-[var(--brand-primary)] hover:underline"
        >
          {canManageGlobal ? "Spravovat" : "Upravit"}
        </Link>
      </div>
      {links.length === 0 ? (
        <p className="mt-3 text-[length:14px] leading-5 text-[var(--text-muted)]">Zatím tu nejsou žádné rychlé odkazy.</p>
      ) : (
        <ul className="mt-3 flex flex-col divide-y divide-[var(--border)]">
          {links.map((link) => (
            <li key={link.id}>
              <a
                href={link.url}
                title={link.title}
                data-analytics-type="QUICK_LINK"
                data-analytics-label={link.title}
                {...(isExternal(link.url) ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="flex items-center gap-3 py-2 hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
              >
                <QuickLinkIcon name={link.icon} className="size-4 shrink-0 text-[var(--brand-primary)]" />
                <span className="min-w-0 flex-1 truncate text-[length:14px] font-medium leading-5 text-[var(--text-primary)]">
                  {link.title}
                </span>
                <span className="shrink-0 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[length:11px] font-medium leading-4 text-[var(--text-muted)]">
                  {link.scope === "GLOBAL" ? "Firemní" : "Osobní"}
                </span>
                <ChevronRight className="size-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
