import { Suspense } from "react";
import { connection } from "next/server";
import { isDevAuthEnabled } from "@/lib/auth-mode";
import { DEV_IDENTITIES } from "@/lib/dev-identities";
import { signIn } from "@/lib/auth";

async function SignInContent() {
  await connection();
  const devEnabled = isDevAuthEnabled();

  return (
    <main className="mx-auto flex w-full max-w-[var(--article-max)] flex-1 flex-col justify-center px-6 py-16">
      <p className="text-[length:12px] font-medium leading-4 tracking-wide text-[var(--text-muted)]">
        Přihlášení
      </p>
      <h1 className="mt-2 text-[length:28px] font-[650] leading-9 text-[var(--text-primary)]">
        Intraweb
      </h1>
      {devEnabled ? (
        <>
          <p className="mt-4 text-[length:16px] leading-6 text-[var(--text-muted)]">
            Režim AUTH_MODE=DEV: vyberte testovací identitu T1–T5. Přepínač v produkci není dostupný.
          </p>
          <ul className="mt-6 flex flex-col gap-3">
            {DEV_IDENTITIES.map((identity) => (
              <li key={identity.key}>
                <form
                  action={async () => {
                    "use server";
                    await signIn("dev-identity", {
                      identity: identity.key,
                      redirectTo: "/",
                    });
                  }}
                >
                  <button
                    type="submit"
                    className="w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3 text-left text-[length:14px] font-semibold leading-5 text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
                  >
                    {identity.key} — {identity.name} ({identity.role})
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-4 text-[length:16px] leading-6 text-[var(--text-muted)]">
          Přihlášení probíhá přes firemní ADFS. Lokální přepínač identit je vypnutý.
        </p>
      )}
    </main>
  );
}

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-[var(--article-max)] flex-1 flex-col justify-center px-6 py-16">
          <p className="text-[length:16px] leading-6 text-[var(--text-muted)]">Načítám přihlášení…</p>
        </main>
      }
    >
      <SignInContent />
    </Suspense>
  );
}
