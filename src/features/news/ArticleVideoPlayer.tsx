"use client";

import { useState } from "react";
import { Film } from "lucide-react";
import { formatVideoDuration } from "@/lib/video-format";

export function ArticleVideoPlayer({
  src,
  posterSrc = null,
  durationSeconds = null,
  className = "",
}: {
  src: string;
  posterSrc?: string | null;
  durationSeconds?: number | null;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = failedSrc === src;

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] ${className}`}
    >
      {failed ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-[var(--text-muted)]">
          <Film className="size-8" aria-hidden />
          <p className="text-[length:14px] text-[var(--text-primary)]">Video se nepodařilo načíst.</p>
        </div>
      ) : (
        <video
          controls
          playsInline
          preload="metadata"
          src={src}
          poster={posterSrc ?? undefined}
          onError={() => setFailedSrc(src)}
          className="h-full w-full bg-[var(--surface-muted)] object-contain"
        />
      )}
      {typeof durationSeconds === "number" && Number.isFinite(durationSeconds) && durationSeconds > 0 ? (
        <span className="pointer-events-none absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-[var(--hero-overlay-bg)] px-2.5 py-0.5 text-[length:12px] font-semibold leading-4 text-[var(--hero-overlay-fg)]">
          Video • {formatVideoDuration(durationSeconds)}
        </span>
      ) : null}
    </div>
  );
}
