import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isDevAuthEnabled } from "@/lib/auth-mode";
import { DEV_IDENTITIES } from "@/lib/dev-identities";
import { signIn } from "@/lib/auth";
import { getCurrentUserFromCookies } from "@/lib/session-user";
import { getSiteAppearance, DEFAULT_LOGO_PATH } from "@/lib/appearance";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/shared/LoadingState";
import { Badge } from "@/components/ui/badge";

async function SignInContent() {
  await connection();
  const currentUser = await getCurrentUserFromCookies();
  if (currentUser) {
    redirect("/");
  }
  const [devEnabled, appearance] = [isDevAuthEnabled(), await getSiteAppearance()];
  const logoSrc = appearance.logoPath ?? DEFAULT_LOGO_PATH;

  return (
    <main className="mx-auto flex w-full max-w-[var(--article-max)] flex-1 flex-col justify-center px-6 py-16">
      <div className="mb-6 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc} alt={appearance.siteName} className="h-8 w-auto" />
      </div>
      <p className="text-[length:12px] font-medium leading-4 tracking-wide text-[var(--text-muted)]">Přihlášení</p>
      <h1 className="mt-2 text-[length:28px] font-[650] leading-9 text-[var(--text-primary)]">{appearance.siteName}</h1>
      {devEnabled ? (
        <>
          <div className="mt-4 flex items-center gap-2">
            <Badge variant="outline" className="border-[var(--status-warning)] text-[var(--status-warning)]">
              DEV režim
            </Badge>
            <p className="text-[length:16px] leading-6 text-[var(--text-muted)]">
              Vyberte testovací identitu T1–T5. Přepínač v produkci není dostupný.
            </p>
          </div>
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
                  <Button type="submit" variant="outline" className="h-auto w-full justify-start px-4 py-3">
                    {identity.key} — {identity.name} ({identity.role})
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="mt-6 flex flex-col gap-4">
          <p className="text-[length:16px] leading-6 text-[var(--text-muted)]">
            Přihlášení probíhá přes firemní ADFS. Lokální přepínač identit je vypnutý.
          </p>
          <form
            action={async () => {
              "use server";
              await signIn("adfs", { redirectTo: "/" });
            }}
          >
            <Button type="submit">Přihlásit přes ADFS</Button>
          </form>
        </div>
      )}
    </main>
  );
}

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-[var(--article-max)] flex-1 flex-col justify-center px-6 py-16">
          <LoadingState label="Načítám přihlášení…" />
        </main>
      }
    >
      <SignInContent />
    </Suspense>
  );
}
