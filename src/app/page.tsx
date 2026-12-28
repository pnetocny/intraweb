export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-[var(--content-max)] flex-1 flex-col justify-center px-6 py-16">
      <p className="text-[length:12px] font-medium leading-4 tracking-wide text-[var(--text-muted)]">
        Fáze 0
      </p>
      <h1 className="mt-2 text-[length:32px] font-[650] leading-10 text-[var(--text-primary)]">
        Intraweb — Fáze 0
      </h1>
      <p className="mt-4 max-w-[var(--article-max)] text-[length:16px] leading-6 text-[var(--text-muted)]">
        Základ aplikace je připravený: Next.js App Router, TypeScript strict,
        tokeny z brandu a kontejnerový běh. Další krok je Fáze 1 — databáze,
        seed a přihlášení v režimu DEV.
      </p>
    </main>
  );
}
