"use client";

import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HeroBanner } from "@/components/shared/HeroBanner";
import {
  HERO_HEIGHT_MAX,
  HERO_HEIGHT_MIN,
  HERO_HEIGHT_PRESETS,
  HERO_POSITIONS,
  HERO_POSITION_LABELS,
  type HeroPosition,
} from "@/lib/hero-config";

export type HeroFieldValue = {
  mediaId: string | null;
  heightPx: number;
  position: HeroPosition;
  alt: string;
  title?: string;
  subtitle?: string;
};

export function HeroImageField({
  entityType,
  entityId,
  value,
  onChange,
  showOverlayTextFields = false,
  heading = "Úvodní horizontální obrázek (hero banner)",
  idPrefix = "hero",
}: {
  entityType: "DASHBOARD_WIDGET" | "PAGE";
  entityId?: string;
  value: HeroFieldValue;
  onChange: (next: HeroFieldValue) => void;
  showOverlayTextFields?: boolean;
  heading?: string;
  idPrefix?: string;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [heightDraft, setHeightDraft] = useState(String(value.heightPx));
  const [heightError, setHeightError] = useState<string | null>(null);

  async function handleFileSelect(file: File | undefined) {
    if (!file) {
      return;
    }
    setUploadError(null);
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".svg") || file.type === "image/svg+xml") {
      setUploadError("Formát SVG není povolen. Nahrajte prosím JPEG, PNG nebo WebP.");
      return;
    }
    if (file.type && !["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type.toLowerCase())) {
      setUploadError("Povolené jsou pouze obrázky JPEG, PNG nebo WebP.");
      return;
    }

    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("entityType", entityType);
      if (entityId) {
        form.append("entityId", entityId);
      }
      const response = await fetch("/api/v1/media", {
        method: "POST",
        body: form,
      });
      const payload = (await response.json()) as {
        data?: { id: string; url: string };
        error?: { message: string };
      };
      if (!response.ok || !payload.data?.id) {
        setUploadError(payload.error?.message ?? "Obrázek se nepodařilo nahrát.");
        return;
      }
      onChange({ ...value, mediaId: payload.data.id });
    } catch {
      setUploadError("Obrázek se nepodařilo nahrát.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function applyHeight(raw: string) {
    setHeightDraft(raw);
    const parsed = Number(raw);
    if (!raw.trim() || !Number.isInteger(parsed) || parsed < HERO_HEIGHT_MIN || parsed > HERO_HEIGHT_MAX) {
      setHeightError(`Zadejte celé číslo od ${HERO_HEIGHT_MIN} do ${HERO_HEIGHT_MAX} px.`);
      return;
    }
    setHeightError(null);
    onChange({ ...value, heightPx: parsed });
  }

  return (
    <div className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[length:16px] font-semibold text-[var(--text-primary)]">{heading}</h3>
          <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
            Povolené formáty: JPEG, PNG, WebP (bez SVG). Na mobilu se výška automaticky přizpůsobí max. na 180 px.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            id={`${idPrefix}-file`}
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            className="sr-only"
            onChange={(event) => void handleFileSelect(event.target.files?.[0])}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus className="size-4" aria-hidden />
            {uploading ? "Nahrávám…" : value.mediaId ? "Změnit obrázek" : "Nahrát obrázek"}
          </Button>
          {value.mediaId ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={uploading}
              onClick={() => onChange({ ...value, mediaId: null })}
            >
              <Trash2 className="size-4" aria-hidden />
              Odebrat obrázek
            </Button>
          ) : null}
        </div>
      </div>

      {uploadError ? (
        <p role="alert" className="text-[length:13px] text-[var(--status-danger)]">
          {uploadError}
        </p>
      ) : null}

      {value.mediaId ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-[length:12px] font-medium text-[var(--text-muted)]">Živý náhled</p>
          <HeroBanner
            src={`/api/v1/media/${value.mediaId}`}
            heightPx={value.heightPx}
            position={value.position}
            alt={value.alt}
            title={showOverlayTextFields ? value.title : null}
            subtitle={showOverlayTextFields ? value.subtitle : null}
          />
        </div>
      ) : (
        <p className="rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface-muted)] px-3 py-4 text-center text-[length:13px] text-[var(--text-muted)]">
          Žádný hero obrázek není vybrán.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${idPrefix}-height`}>Výška banneru (px)</Label>
          <div className="flex flex-wrap gap-1.5">
            {HERO_HEIGHT_PRESETS.map((preset) => (
              <Button
                key={preset.value}
                type="button"
                size="sm"
                variant={value.heightPx === preset.value ? "default" : "outline"}
                onClick={() => {
                  setHeightDraft(String(preset.value));
                  setHeightError(null);
                  onChange({ ...value, heightPx: preset.value });
                }}
              >
                {preset.label}
              </Button>
            ))}
          </div>
          <Input
            id={`${idPrefix}-height`}
            type="number"
            min={HERO_HEIGHT_MIN}
            max={HERO_HEIGHT_MAX}
            step={1}
            value={heightDraft}
            aria-invalid={heightError !== null}
            onChange={(event) => applyHeight(event.target.value)}
          />
          <p className="text-[length:12px] text-[var(--text-muted)]">
            Povolený rozsah {HERO_HEIGHT_MIN}–{HERO_HEIGHT_MAX} px.
          </p>
          {heightError ? (
            <p role="alert" className="text-[length:13px] text-[var(--status-danger)]">
              {heightError}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${idPrefix}-position`}>Pozice výřezu</Label>
          <select
            id={`${idPrefix}-position`}
            className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
            value={value.position}
            onChange={(event) => onChange({ ...value, position: event.target.value as HeroPosition })}
          >
            {HERO_POSITIONS.map((pos) => (
              <option key={pos} value={pos}>
                {HERO_POSITION_LABELS[pos]}
              </option>
            ))}
          </select>

          <Label htmlFor={`${idPrefix}-alt`} className="mt-1">
            Alternativní popis obrázku (alt)
          </Label>
          <Input
            id={`${idPrefix}-alt`}
            value={value.alt}
            maxLength={240}
            placeholder="Krátký popis pro čtečky obrazovky (volitelné)"
            onChange={(event) => onChange({ ...value, alt: event.target.value })}
          />
        </div>
      </div>

      {showOverlayTextFields ? (
        <div className="grid gap-4 border-t border-[var(--border)] pt-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${idPrefix}-title`}>Volitelný nadpis přes obrázek</Label>
            <Input
              id={`${idPrefix}-title`}
              value={value.title ?? ""}
              maxLength={120}
              placeholder="Ponechte prázdné pro čistý obrázek"
              onChange={(event) => onChange({ ...value, title: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${idPrefix}-subtitle`}>Volitelný podnadpis přes obrázek</Label>
            <Input
              id={`${idPrefix}-subtitle`}
              value={value.subtitle ?? ""}
              maxLength={240}
              placeholder="Krátký doplňující text (volitelné)"
              onChange={(event) => onChange({ ...value, subtitle: event.target.value })}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
