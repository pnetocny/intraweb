"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { HeroImageField, type HeroFieldValue } from "@/components/shared/HeroImageField";
import { HERO_HEIGHT_MAX, HERO_HEIGHT_MIN } from "@/lib/hero-config";
import type { SectionHeroKey, SectionHeroSettings } from "@/lib/section-hero-config";

function toFieldValue(item: SectionHeroSettings): HeroFieldValue {
  return {
    mediaId: item.mediaId,
    heightPx: item.heightPx,
    position: item.position,
    alt: item.alt ?? "",
    title: item.title ?? "",
    subtitle: item.subtitle ?? "",
  };
}

export function SectionHeroSettingsPanel({ initial }: { initial: SectionHeroSettings[] }) {
  const router = useRouter();
  const [sections, setSections] = useState<SectionHeroSettings[]>(initial);
  const [selectedKey, setSelectedKey] = useState<SectionHeroKey>(initial[0]?.key ?? "news");
  const [drafts, setDrafts] = useState<Record<string, HeroFieldValue>>(() =>
    Object.fromEntries(initial.map((item) => [item.key, toFieldValue(item)])),
  );
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedLabel, setSavedLabel] = useState<string | null>(null);

  const selected = sections.find((item) => item.key === selectedKey) ?? sections[0];
  if (!selected) {
    return null;
  }
  const currentDraft = drafts[selected.key] ?? toFieldValue(selected);
  const configuredCount = sections.filter((item) => Boolean(item.mediaId)).length;

  function updateDraft(next: HeroFieldValue) {
    setDrafts((prev) => ({ ...prev, [selected.key]: next }));
    setSavedLabel(null);
    setError(null);
  }

  async function saveSelected() {
    setError(null);
    setSavedLabel(null);

    if (currentDraft.heightPx < HERO_HEIGHT_MIN || currentDraft.heightPx > HERO_HEIGHT_MAX) {
      setError(`Výška hero banneru musí být celé číslo od ${HERO_HEIGHT_MIN} do ${HERO_HEIGHT_MAX} px.`);
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/v1/admin/section-heroes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionKey: selected.key,
          mediaId: currentDraft.mediaId,
          heightPx: currentDraft.heightPx,
          position: currentDraft.position,
          alt: currentDraft.alt.trim() || null,
          title: currentDraft.title?.trim() || null,
          subtitle: currentDraft.subtitle?.trim() || null,
        }),
      });
      const payload = (await response.json()) as {
        data?: SectionHeroSettings;
        error?: { message?: string };
      };
      if (!response.ok || !payload.data) {
        setError(payload.error?.message ?? "Hero banner sekce se nepodařilo uložit.");
        return;
      }
      const updated = payload.data;
      setSections((prev) => prev.map((item) => (item.key === updated.key ? updated : item)));
      setDrafts((prev) => ({ ...prev, [updated.key]: toFieldValue(updated) }));
      setRevision((count) => count + 1);
      setSavedLabel(updated.label);
      router.refresh();
    } catch {
      setError("Hero banner sekce se nepodařilo uložit.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      id="hlavicky-sekci"
      className="mt-8 flex max-w-[var(--article-max)] scroll-mt-[calc(var(--topbar-height)+1rem)] flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[length:20px] font-semibold leading-7 text-[var(--text-primary)]">
            Úvodní obrázky sekcí hlavního menu
          </h2>
          <p className="mt-1 text-[length:14px] leading-5 text-[var(--text-muted)]">
            Nastavte horizontální header obrázek s volitelným nadpisem a podnadpisem pro jednotlivé sekce portálu
            (stejný formát jako na Domů). Aktivní bannery: {configuredCount} z {sections.length}.
          </p>
        </div>
        <Link
          href="/nastaveni/domov"
          className="text-[length:13px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Banner pro Domů upravíte v Domovské stránce
        </Link>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Výběr sekce hlavního menu">
        {sections.map((item) => {
          const isSelected = item.key === selected.key;
          const hasSavedHero = Boolean(item.mediaId);
          return (
            <Button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              size="sm"
              variant={isSelected ? "default" : "outline"}
              onClick={() => {
                setSelectedKey(item.key);
                setError(null);
                setSavedLabel(null);
              }}
            >
              <span className="flex items-center gap-1.5">
                {hasSavedHero ? (
                  <span
                    className={`inline-block size-2 rounded-full ${
                      isSelected ? "bg-[var(--brand-primary-foreground)]" : "bg-[var(--status-success)]"
                    }`}
                    aria-hidden
                  />
                ) : null}
                <span>{item.label}</span>
                {!item.enabled ? <span className="text-[length:11px] opacity-75">(vypnuto)</span> : null}
              </span>
            </Button>
          );
        })}
      </div>

      {!selected.enabled ? (
        <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[length:13px] text-[var(--text-muted)]">
          Modul sekce <strong>{selected.label}</strong> je aktuálně vypnutý v Nastavení → Moduly. Pro nahrání nového
          obrázku modul nejprve zapněte.
        </p>
      ) : null}

      <HeroImageField
        key={`section-hero-${selected.key}-${revision}`}
        entityType="DASHBOARD_WIDGET"
        entityId={selected.entityId}
        value={currentDraft}
        onChange={updateDraft}
        showOverlayTextFields
        heading={`Úvodní horizontální obrázek — ${selected.label}`}
        idPrefix={`section-hero-${selected.key}`}
      />

      {error ? (
        <p role="alert" className="text-[length:14px] text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
      {savedLabel ? (
        <p role="status" className="text-[length:14px] text-[var(--status-success)]">
          Úvodní obrázek pro sekci {savedLabel} byl uložen.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={pending} onClick={() => void saveSelected()}>
          {pending ? "Ukládám…" : `Uložit banner pro ${selected.label}`}
        </Button>
        <Link
          href={selected.href}
          className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Zobrazit {selected.label}
        </Link>
      </div>
    </section>
  );
}
