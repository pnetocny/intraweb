export function PageHeader({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <header className="mb-6">
      <h1 className="text-[length:28px] font-[650] leading-9 text-[var(--text-primary)]">{title}</h1>
      {description ? (
        <p className="mt-2 max-w-[var(--article-max)] text-[length:16px] leading-6 text-[var(--text-muted)]">
          {description}
        </p>
      ) : null}
    </header>
  );
}
