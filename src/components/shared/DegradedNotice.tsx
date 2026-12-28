export function DegradedNotice({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--status-warning-bg)] px-3 py-2 text-[length:14px] leading-5 text-[var(--status-warning)]">
      {message}
    </p>
  );
}
