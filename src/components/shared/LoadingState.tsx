import { Skeleton } from "@/components/ui/skeleton";

export function LoadingState({ label = "Načítám obsah…" }: { label?: string }) {
  return (
    <div className="flex flex-col gap-4" role="status" aria-live="polite" aria-label={label}>
      <Skeleton className="h-8 w-48 bg-[var(--surface-muted)]" />
      <Skeleton className="h-4 w-full max-w-[var(--article-max)] bg-[var(--surface-muted)]" />
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-32 w-full bg-[var(--surface-muted)]" />
        <Skeleton className="h-32 w-full bg-[var(--surface-muted)]" />
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
