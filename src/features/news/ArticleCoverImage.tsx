"use client";

import { useState } from "react";
import {
  BookOpen,
  CalendarDays,
  Monitor,
  Newspaper,
  Shield,
  Users,
  Wallet,
} from "lucide-react";

function CategoryFallbackIcon({ slug, iconSize }: { slug?: string; iconSize: "sm" | "md" }) {
  const className = iconSize === "sm" ? "size-6 text-[var(--text-muted)]" : "size-8 text-[var(--text-muted)]";
  if (slug === "hr") {
    return <Users className={className} aria-hidden />;
  }
  if (slug === "bozp") {
    return <Shield className={className} aria-hidden />;
  }
  if (slug === "finance") {
    return <Wallet className={className} aria-hidden />;
  }
  if (slug === "akce") {
    return <CalendarDays className={className} aria-hidden />;
  }
  if (slug === "metodika") {
    return <BookOpen className={className} aria-hidden />;
  }
  if (slug === "it") {
    return <Monitor className={className} aria-hidden />;
  }
  return <Newspaper className={className} aria-hidden />;
}

export function ArticleCoverImage({
  src,
  className,
  categorySlug,
  iconSize = "md",
  hideWhenEmpty = false,
}: {
  src: string | null;
  className: string;
  categorySlug?: string;
  iconSize?: "sm" | "md";
  hideWhenEmpty?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const canRenderImage = Boolean(src && failedSrc !== src);

  if (canRenderImage && src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        className={`${className} object-cover bg-[var(--surface-muted)]`}
        onError={() => setFailedSrc(src)}
      />
    );
  }

  if (hideWhenEmpty) {
    return null;
  }

  return (
    <div className={`${className} flex items-center justify-center bg-[var(--surface-muted)]`}>
      <CategoryFallbackIcon slug={categorySlug} iconSize={iconSize} />
    </div>
  );
}
