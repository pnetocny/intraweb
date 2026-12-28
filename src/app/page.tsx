import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-[var(--content-max)] flex-1 flex-col justify-center px-6 py-16">
      <p className="text-[length:12px] font-medium leading-4 tracking-wide text-[var(--text-muted)]">
        Fáze 1
      </p>
      <h1 className="mt-2 text-[length:32px] font-[650] leading-10 text-[var(--text-primary)]">
        Intraweb — Fáze 1
      </h1>
      <p className="mt-4 max-w-[var(--article-max)] text-[length:16px] leading-6 text-[var(--text-muted)]">
        Databáze, seed testovacích identit a oprávnění jsou připravené. Přihlášení v režimu DEV
        je na stránce přihlášení. Layout portálu vznikne ve Fázi 2.
      </p>
      <p className="mt-6">
        <Link
          href="/prihlaseni"
          className="text-[length:14px] font-semibold leading-5 text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Přejít na přihlášení
        </Link>
      </p>
    </main>
  );
}
