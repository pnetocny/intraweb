export const instant = false;

export default function OfflinePage() {
  return (
    <main className="mx-auto flex w-full max-w-[var(--article-max)] flex-1 flex-col justify-center px-6 py-16">
      <h1 className="text-[length:28px] font-[650] leading-9 text-[var(--text-primary)]">Jste offline</h1>
      <p className="mt-3 text-[length:16px] leading-6 text-[var(--text-muted)]">
        Jste offline nebo bez připojení k firemní VPN. Až bude spojení obnovené, načtěte stránku znovu.
      </p>
    </main>
  );
}
