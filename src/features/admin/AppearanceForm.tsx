"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorState } from "@/components/shared/ErrorState";
import { TypographySpecimen } from "@/features/admin/TypographySpecimen";
import { contrastRatio, isHexColor, meetsWcagAa } from "@/lib/contrast";
import {
  BRAND_FOREGROUND,
  DEFAULT_APPEARANCE,
  DEFAULT_SITE_NAME,
  type AppearanceTokens,
} from "@/lib/appearance-tokens";

export function AppearanceForm({
  initialSiteName,
  initialTokens,
  initialDefaultTheme,
  logoPath,
  faviconPath,
}: {
  initialSiteName: string;
  initialTokens: AppearanceTokens;
  initialDefaultTheme: "light" | "dark" | "system";
  logoPath: string | null;
  faviconPath: string | null;
}) {
  const router = useRouter();
  const [siteName, setSiteName] = useState(initialSiteName);
  const [tokens, setTokens] = useState(initialTokens);
  const [defaultTheme, setDefaultTheme] = useState(initialDefaultTheme);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);
  const [saved, setSaved] = useState(false);

  const contrast = useMemo(
    () => ({
      primary: isHexColor(tokens.brandPrimary) ? contrastRatio(BRAND_FOREGROUND, tokens.brandPrimary) : 0,
      secondary: isHexColor(tokens.brandSecondary) ? contrastRatio(BRAND_FOREGROUND, tokens.brandSecondary) : 0,
      accent: isHexColor(tokens.brandAccent) ? contrastRatio(BRAND_FOREGROUND, tokens.brandAccent) : 0,
    }),
    [tokens],
  );

  const contrastOk =
    isHexColor(tokens.brandPrimary) &&
    isHexColor(tokens.brandSecondary) &&
    isHexColor(tokens.brandAccent) &&
    meetsWcagAa(BRAND_FOREGROUND, tokens.brandPrimary) &&
    meetsWcagAa(BRAND_FOREGROUND, tokens.brandSecondary) &&
    meetsWcagAa(BRAND_FOREGROUND, tokens.brandAccent);

  async function save(reset: boolean) {
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/v1/admin/appearance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          reset
            ? { reset: true }
            : {
                siteName,
                brandPrimary: tokens.brandPrimary,
                brandSecondary: tokens.brandSecondary,
                brandAccent: tokens.brandAccent,
                defaultTheme,
              },
        ),
      });
      const body = (await response.json()) as {
        data?: { siteName: string; tokens: AppearanceTokens; defaultTheme?: "light" | "dark" | "system" };
        error?: { message: string; requestId: string };
      };
      if (!response.ok || !body.data) {
        setError({
          message: body.error?.message ?? "Vzhled se nepodařilo uložit.",
          requestId: body.error?.requestId,
        });
        return;
      }
      setSiteName(body.data.siteName);
      setTokens(body.data.tokens);
      if (body.data.defaultTheme) {
        setDefaultTheme(body.data.defaultTheme);
      }
      setSaved(true);
      router.refresh();
    } catch {
      setError({ message: "Vzhled se nepodařilo uložit." });
    } finally {
      setPending(false);
    }
  }

  const previewStyle = {
    ["--brand-primary" as string]: tokens.brandPrimary,
    ["--brand-secondary" as string]: tokens.brandSecondary,
    ["--brand-accent" as string]: tokens.brandAccent,
    ["--primary" as string]: tokens.brandPrimary,
    ["--secondary" as string]: tokens.brandSecondary,
    ["--accent" as string]: tokens.brandAccent,
    ["--focus-ring" as string]: tokens.brandPrimary,
  };

  return (
    <div style={previewStyle}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save(false);
          }}
        >
          {error ? <ErrorState message={error.message} requestId={error.requestId} /> : null}
          {saved ? (
            <p className="rounded-[var(--radius)] bg-[var(--status-success-bg)] px-3 py-2 text-[length:14px] leading-5 text-[var(--status-success)]">
              Vzhled byl uložen.
            </p>
          ) : null}
          <div className="flex flex-col gap-2">
            <Label htmlFor="siteName">
              Název webu <span aria-hidden>*</span>
              <span className="sr-only">povinné</span>
            </Label>
            <Input
              id="siteName"
              value={siteName}
              onChange={(event) => setSiteName(event.target.value)}
              required
            />
          </div>
          <div className="flex flex-wrap items-center gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
            <div className="flex items-center gap-2">
              <span className="text-[length:12px] font-medium text-[var(--text-muted)]">Logo:</span>
              {logoPath ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logoPath} alt={siteName || DEFAULT_SITE_NAME} className="h-5 w-auto" />
                </>
              ) : (
                <span className="text-[length:13px] text-[var(--text-muted)]">není nahrané</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[length:12px] font-medium text-[var(--text-muted)]">Favicon / PWA:</span>
              {faviconPath ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={faviconPath} alt="Ikona aplikace" className="size-6 rounded" />
                </>
              ) : (
                <span className="text-[length:13px] text-[var(--text-muted)]">není nahraný</span>
              )}
            </div>
          </div>
          {(
            [
              ["brandPrimary", "Primární barva", contrast.primary],
              ["brandSecondary", "Sekundární barva", contrast.secondary],
              ["brandAccent", "Akcentní barva", contrast.accent],
            ] as const
          ).map(([key, label, ratio]) => (
            <div key={key} className="flex flex-col gap-2">
              <Label htmlFor={key}>{label}</Label>
              <Input
                id={key}
                value={tokens[key]}
                onChange={(event) => setTokens((current) => ({ ...current, [key]: event.target.value }))}
              />
              <p
                className={
                  ratio >= 4.5
                    ? "text-[length:12px] font-medium leading-4 text-[var(--status-success)]"
                    : "text-[length:12px] font-medium leading-4 text-[var(--status-danger)]"
                }
              >
                Kontrast bílého textu: {ratio.toFixed(2)}:1 {ratio >= 4.5 ? "(splňuje WCAG AA)" : "(nesplňuje WCAG AA)"}
              </p>
            </div>
          ))}
          <div className="flex flex-col gap-2">
            <Label htmlFor="defaultTheme">Výchozí motiv aplikace</Label>
            <select
              id="defaultTheme"
              className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
              value={defaultTheme}
              onChange={(event) => setDefaultTheme(event.target.value as "light" | "dark" | "system")}
            >
              <option value="light">Světlý</option>
              <option value="dark">Tmavý</option>
              <option value="system">Podle systému</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || !contrastOk}>
              {pending ? "Ukládám…" : "Uložit vzhled"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                setTokens(DEFAULT_APPEARANCE);
                void save(true);
              }}
            >
              Obnovit výchozí tokeny
            </Button>
          </div>
        </form>
        <aside className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
          <p className="text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">Živý náhled horní lišty</p>
          <div className="mt-3 flex h-[var(--topbar-height)] items-center justify-between gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3">
            <div className="flex items-center gap-2">
              {logoPath ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logoPath} alt={siteName || DEFAULT_SITE_NAME} className="h-4 w-auto" />
                </>
              ) : (
                <span className="font-[650] text-[var(--brand-primary)]">{siteName || DEFAULT_SITE_NAME}</span>
              )}
            </div>
            <span className="rounded-[var(--radius)] bg-[var(--brand-primary)] px-3 py-1 text-[length:13px] font-semibold leading-5 text-[var(--brand-primary-foreground)]">
              Tlačítko
            </span>
          </div>
          <p className="mt-3 text-[length:12px] leading-4 text-[var(--text-muted)]">
            Stav tokenů: loga převzata z <code>brand/logo_monet_black.png</code> a <code>brand/logo_monet_white.png</code>; barevné tokeny jsou dočasné neutrální (v <code>brand/</code> zatím chybí <code>barvy.txt</code> / logomanuál).
          </p>
        </aside>
      </div>

      <TypographySpecimen />
    </div>
  );
}
