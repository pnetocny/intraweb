"use client";

import { useState, type CSSProperties } from "react";
import { ImageOff } from "lucide-react";
import {
  DEFAULT_HOME_HERO_HEIGHT_PX,
  HERO_HEIGHT_MAX,
  HERO_HEIGHT_MIN,
  HERO_MOBILE_MAX_HEIGHT_PX,
  type HeroPosition,
} from "@/lib/hero-config";

const OBJECT_POSITION_CLASS: Record<HeroPosition, string> = {
  top: "object-top",
  center: "object-center",
  bottom: "object-bottom",
};

function clampHeight(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_HOME_HERO_HEIGHT_PX;
  }
  return Math.max(HERO_HEIGHT_MIN, Math.min(HERO_HEIGHT_MAX, Math.round(value)));
}

export function HeroBanner({
  src,
  heightPx,
  position = "center",
  alt,
  title,
  subtitle,
  className = "",
}: {
  src: string;
  heightPx: number;
  position?: HeroPosition;
  alt?: string | null;
  title?: string | null;
  subtitle?: string | null;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = failedSrc === src;
  const desktopHeight = clampHeight(heightPx);
  const mobileHeight = Math.min(desktopHeight, HERO_MOBILE_MAX_HEIGHT_PX);
  const hasOverlayText = Boolean(title?.trim() || subtitle?.trim());
  const style = {
    "--hero-h": `${desktopHeight}px`,
    "--hero-h-mobile": `${mobileHeight}px`,
  } as CSSProperties;

  return (
    <div
      style={style}
      className={`intraweb-hero-banner relative w-full overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] ${className}`}
    >
      {failed ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-[var(--text-muted)]">
          <ImageOff className="size-6" aria-hidden />
          {hasOverlayText ? (
            <div>
              {title ? <p className="text-[length:20px] font-semibold text-[var(--text-primary)]">{title}</p> : null}
              {subtitle ? <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">{subtitle}</p> : null}
            </div>
          ) : (
            <p className="text-[length:13px]">Úvodní obrázek není k dispozici.</p>
          )}
        </div>
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt?.trim() || title?.trim() || ""}
            className={`h-full w-full object-cover ${OBJECT_POSITION_CLASS[position]}`}
            onError={() => setFailedSrc(src)}
          />
          {hasOverlayText ? (
            <div className="absolute inset-x-0 bottom-0 flex flex-col justify-end bg-[var(--hero-overlay-bg)] px-4 py-3 sm:px-6 sm:py-4">
              {title?.trim() ? (
                <p className="text-[length:20px] font-[650] leading-7 text-[var(--hero-overlay-fg)] sm:text-[length:24px] sm:leading-8">
                  {title.trim()}
                </p>
              ) : null}
              {subtitle?.trim() ? (
                <p className="mt-1 max-w-[var(--article-max)] text-[length:14px] leading-5 text-[var(--hero-overlay-muted)] sm:text-[length:15px]">
                  {subtitle.trim()}
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
