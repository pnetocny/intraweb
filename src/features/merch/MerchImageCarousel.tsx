"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Shirt } from "lucide-react";
import type { MerchProductImagePublic } from "@/features/merch/merch-catalog";

export function MerchImageCarousel({
  images,
  fallbackUrl,
  productName,
  href,
  variant = "card",
}: {
  images: MerchProductImagePublic[];
  fallbackUrl?: string | null;
  productName: string;
  href?: string;
  variant?: "card" | "detail";
}) {
  const slides = useMemo<MerchProductImagePublic[]>(() => {
    if (images.length > 0) {
      return images;
    }
    if (fallbackUrl) {
      return [{ id: "fallback", url: fallbackUrl, altText: productName, sortOrder: 0 }];
    }
    return [];
  }, [fallbackUrl, images, productName]);

  const [index, setIndex] = useState(0);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  const safeIndex = slides.length > 0 ? ((index % slides.length) + slides.length) % slides.length : 0;
  const active = slides[safeIndex] ?? null;
  const hasMultiple = slides.length > 1;
  const isDetail = variant === "detail";

  function prev(event?: React.MouseEvent) {
    event?.preventDefault();
    event?.stopPropagation();
    if (slides.length <= 1) {
      return;
    }
    setIndex((current) => (current - 1 + slides.length) % slides.length);
  }

  function next(event?: React.MouseEvent) {
    event?.preventDefault();
    event?.stopPropagation();
    if (slides.length <= 1) {
      return;
    }
    setIndex((current) => (current + 1) % slides.length);
  }

  function selectAt(targetIndex: number, event?: React.MouseEvent) {
    event?.preventDefault();
    event?.stopPropagation();
    setIndex(targetIndex);
  }

  const imageVisual =
    active && !failedUrls[active.url] ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={active.url}
        alt={active.altText || productName}
        className="h-full w-full object-cover"
        onError={() => setFailedUrls((current) => ({ ...current, [active.url]: true }))}
      />
    ) : (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[var(--text-muted)]">
        <Shirt className={isDetail ? "size-10" : "size-7"} aria-hidden />
        <span className="text-[length:12px]">Bez obrázku</span>
      </div>
    );

  return (
    <div
      className="flex flex-col gap-2"
      tabIndex={isDetail && hasMultiple ? 0 : undefined}
      role={isDetail && hasMultiple ? "region" : undefined}
      aria-label={isDetail ? `Galerie obrázků: ${productName}` : undefined}
      onKeyDown={
        isDetail && hasMultiple
          ? (event) => {
              if (event.key === "ArrowLeft") {
                event.preventDefault();
                prev();
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                next();
              }
            }
          : undefined
      }
    >
      <div
        className={`relative overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] ${
          isDetail ? "aspect-[4/3] w-full max-h-[460px]" : "aspect-[4/3] w-full"
        }`}
      >
        {href && !isDetail ? (
          <Link href={href} className="block h-full w-full focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]">
            {imageVisual}
          </Link>
        ) : (
          imageVisual
        )}

        {hasMultiple ? (
          <>
            <button
              type="button"
              aria-label="Předchozí obrázek"
              onClick={prev}
              className="absolute top-1/2 left-2 z-10 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] opacity-90 shadow-xs transition hover:opacity-100 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Další obrázek"
              onClick={next}
              className="absolute top-1/2 right-2 z-10 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] opacity-90 shadow-xs transition hover:opacity-100 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>

            <div className="pointer-events-none absolute right-2 bottom-2 left-2 z-10 flex items-center justify-between gap-2">
              <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-1 opacity-90">
                {slides.map((slide, dotIndex) => (
                  <button
                    key={slide.id}
                    type="button"
                    aria-label={`Obrázek ${dotIndex + 1} z ${slides.length}`}
                    aria-current={dotIndex === safeIndex ? "true" : undefined}
                    onClick={(event) => selectAt(dotIndex, event)}
                    className={`size-2 rounded-full transition ${
                      dotIndex === safeIndex
                        ? "bg-[var(--brand-primary)]"
                        : "bg-[var(--border)] hover:bg-[var(--text-muted)]"
                    }`}
                  />
                ))}
              </div>
              <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[length:11px] font-semibold text-[var(--text-primary)] opacity-90">
                {safeIndex + 1} / {slides.length}
              </span>
            </div>
          </>
        ) : null}
      </div>

      {isDetail && hasMultiple ? (
        <div className="flex flex-wrap gap-2" role="list" aria-label="Miniatury galerie">
          {slides.map((slide, thumbIndex) => {
            const activeThumb = thumbIndex === safeIndex;
            const failed = Boolean(failedUrls[slide.url]);
            return (
              <button
                key={slide.id}
                type="button"
                aria-label={`Zobrazit obrázek ${thumbIndex + 1}`}
                aria-current={activeThumb ? "true" : undefined}
                onClick={() => setIndex(thumbIndex)}
                className={`relative h-16 w-20 overflow-hidden rounded-[var(--radius)] border-2 bg-[var(--surface-muted)] transition focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)] ${
                  activeThumb ? "border-[var(--brand-primary)]" : "border-[var(--border)] opacity-80 hover:opacity-100"
                }`}
              >
                {!failed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={slide.url}
                    alt={slide.altText || `${productName} — náhled ${thumbIndex + 1}`}
                    className="h-full w-full object-cover"
                    onError={() => setFailedUrls((current) => ({ ...current, [slide.url]: true }))}
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
                    <Shirt className="size-4" aria-hidden />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
