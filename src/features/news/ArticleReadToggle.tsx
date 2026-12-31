"use client";

import { useEffect, useRef, useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ArticleReadToggle({
  articleId,
  initialRead,
}: {
  articleId: string;
  initialRead: boolean;
}) {
  const [isRead, setIsRead] = useState(initialRead);
  const [pending, setPending] = useState(false);
  const trackedRef = useRef(false);

  useEffect(() => {
    if (trackedRef.current || initialRead) {
      return;
    }
    trackedRef.current = true;
    let cancelled = false;
    void fetch(`/api/v1/articles/${articleId}/read`, { method: "POST" })
      .then((response) => {
        if (!cancelled && response.ok) {
          setIsRead(true);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [articleId, initialRead]);

  async function toggle() {
    setPending(true);
    try {
      const response = await fetch(`/api/v1/articles/${articleId}/read`, {
        method: isRead ? "DELETE" : "POST",
      });
      if (response.ok) {
        setIsRead((current) => !current);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() => void toggle()}
      className="h-7 gap-1.5 px-2 text-[length:12px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
    >
      {isRead ? (
        <>
          <RotateCcw className="size-3.5" aria-hidden />
          Označit jako nepřečtené
        </>
      ) : (
        <>
          <Check className="size-3.5" aria-hidden />
          Označit jako přečtené
        </>
      )}
    </Button>
  );
}
