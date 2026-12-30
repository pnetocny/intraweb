import { formatPragueDate, formatPragueDateTimeMinutes } from "@/lib/prague-time";

export type LifecycleDateFields = {
  createdAt: string;
  publishedAt?: string | null;
  archivedAt?: string | null;
  deletedAt?: string | null;
};

function DateLine({ label, value }: { label: string; value: string }) {
  const date = new Date(value);
  return (
    <p className="text-[length:12px] leading-4 text-[var(--text-muted)]" title={formatPragueDateTimeMinutes(date)}>
      <span className="font-medium text-[var(--text-primary)]">{label}</span> {formatPragueDate(date)}
    </p>
  );
}

export function ManageLifecycleDates({
  createdAt,
  publishedAt,
  archivedAt,
  deletedAt,
  trash = false,
}: LifecycleDateFields & { trash?: boolean }) {
  return (
    <div className="mt-1 flex min-w-0 flex-col gap-0.5">
      <DateLine label="Koncept:" value={createdAt} />
      {publishedAt ? <DateLine label="Publikováno:" value={publishedAt} /> : null}
      {archivedAt ? <DateLine label="Archivováno:" value={archivedAt} /> : null}
      {trash && deletedAt ? <DateLine label="V koši:" value={deletedAt} /> : null}
    </div>
  );
}
