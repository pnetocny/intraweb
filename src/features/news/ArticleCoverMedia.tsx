"use client";

import { Play } from "lucide-react";
import { ArticleCoverImage } from "@/features/news/ArticleCoverImage";
import { formatVideoDuration } from "@/lib/video-format";

export function ArticleCoverMedia({
  coverSrc,
  videoSrc = null,
  videoDurationSeconds = null,
  className,
  categorySlug,
  iconSize = "md",
}: {
  coverSrc: string | null;
  videoSrc?: string | null;
  videoDurationSeconds?: number | null;
  className: string;
  categorySlug?: string;
  iconSize?: "sm" | "md";
}) {
  if (!videoSrc) {
    return (
      <ArticleCoverImage
        src={coverSrc}
        className={className}
        categorySlug={categorySlug}
        iconSize={iconSize}
      />
    );
  }

  const badgeLabel =
    typeof videoDurationSeconds === "number" && Number.isFinite(videoDurationSeconds) && videoDurationSeconds > 0
      ? `Video • ${formatVideoDuration(videoDurationSeconds)}`
      : "Video";

  return (
    <div className={`${className} relative overflow-hidden bg-[var(--surface-muted)]`}>
      {coverSrc ? (
        <ArticleCoverImage
          src={coverSrc}
          className="h-full w-full"
          categorySlug={categorySlug}
          iconSize={iconSize}
        />
      ) : (
        <video
          src={videoSrc}
          preload="metadata"
          muted
          playsInline
          aria-hidden
          className="pointer-events-none h-full w-full object-cover"
        />
      )}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <span className="flex size-11 items-center justify-center rounded-full bg-[var(--hero-overlay-bg)] text-[var(--hero-overlay-fg)] shadow-sm">
          <Play className="ml-0.5 size-5 fill-current" />
        </span>
      </span>
      <span className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-[var(--hero-overlay-bg)] px-2.5 py-0.5 text-[length:12px] font-semibold leading-4 text-[var(--hero-overlay-fg)]">
        <Play className="size-3 fill-current" aria-hidden />
        {badgeLabel}
      </span>
    </div>
  );
}
