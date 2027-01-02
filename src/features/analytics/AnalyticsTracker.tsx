"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const SESSION_STORAGE_KEY = "intraweb_analytics_session_id";
const ENDPOINT = "/api/v1/analytics/event";

type ClientDeviceType = "desktop" | "tablet" | "mobile";

type ClientEventBody = {
  eventType: "PAGE_VIEW" | "PAGE_LEAVE" | "CLICK";
  sessionId: string;
  path: string;
  referrerPath?: string | null;
  targetLabel?: string | null;
  targetType?: string | null;
  durationSeconds?: number | null;
  deviceType: ClientDeviceType;
};

function isExcludedClientPath(path: string): boolean {
  return (
    path === "/sprava/statistiky" ||
    path.startsWith("/sprava/statistiky/") ||
    path === "/api" ||
    path.startsWith("/api/")
  );
}

function getOrCreateSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && existing.length >= 8) {
      return existing;
    }
    const generated =
      typeof window.crypto?.randomUUID === "function"
        ? window.crypto.randomUUID()
        : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `s-${Date.now().toString(36)}`;
  }
}

function detectDeviceType(): ClientDeviceType {
  if (typeof window === "undefined") {
    return "desktop";
  }
  const width = window.innerWidth;
  if (width < 768) {
    return "mobile";
  }
  if (width < 1024) {
    return "tablet";
  }
  return "desktop";
}

function sendAnalyticsEvent(payload: ClientEventBody, preferBeacon: boolean): void {
  try {
    const body = JSON.stringify(payload);
    if (preferBeacon && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon(ENDPOINT, blob)) {
        return;
      }
    }
    void fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => {
      // Nezasahovat do běhu aplikace při výpadku sítě.
    });
  } catch {
    // Analytika je striktně neblokující.
  }
}

export function AnalyticsTracker() {
  const pathname = usePathname();
  const currentPathRef = useRef<string | null>(null);
  const previousPathRef = useRef<string | null>(null);
  const accumulatedMsRef = useRef<number>(0);
  const visibleSinceRef = useRef<number | null>(null);

  useEffect(() => {
    const flushPageLeave = (path: string | null) => {
      if (!path || isExcludedClientPath(path)) {
        return;
      }
      let totalMs = accumulatedMsRef.current;
      if (visibleSinceRef.current !== null) {
        totalMs += Math.max(0, Date.now() - visibleSinceRef.current);
      }
      accumulatedMsRef.current = 0;
      visibleSinceRef.current = document.hidden ? null : Date.now();

      const durationSeconds = Math.min(3600, Math.max(0, Math.round(totalMs / 1000)));
      if (durationSeconds <= 0) {
        return;
      }

      sendAnalyticsEvent(
        {
          eventType: "PAGE_LEAVE",
          sessionId: getOrCreateSessionId(),
          path,
          durationSeconds,
          deviceType: detectDeviceType(),
        },
        true,
      );
    };

    const prevPath = currentPathRef.current;
    if (prevPath && prevPath !== pathname) {
      flushPageLeave(prevPath);
      previousPathRef.current = prevPath;
    }

    currentPathRef.current = pathname;
    accumulatedMsRef.current = 0;
    visibleSinceRef.current = document.hidden ? null : Date.now();

    if (pathname && !isExcludedClientPath(pathname)) {
      const referrerPath =
        previousPathRef.current &&
        previousPathRef.current !== pathname &&
        !isExcludedClientPath(previousPathRef.current)
          ? previousPathRef.current
          : null;

      sendAnalyticsEvent(
        {
          eventType: "PAGE_VIEW",
          sessionId: getOrCreateSessionId(),
          path: pathname,
          referrerPath,
          deviceType: detectDeviceType(),
        },
        false,
      );
    }
  }, [pathname]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        if (visibleSinceRef.current !== null) {
          accumulatedMsRef.current += Math.max(0, Date.now() - visibleSinceRef.current);
          visibleSinceRef.current = null;
        }
        const path = currentPathRef.current;
        if (path && !isExcludedClientPath(path) && accumulatedMsRef.current >= 1000) {
          const durationSeconds = Math.min(3600, Math.max(0, Math.round(accumulatedMsRef.current / 1000)));
          accumulatedMsRef.current = 0;
          sendAnalyticsEvent(
            {
              eventType: "PAGE_LEAVE",
              sessionId: getOrCreateSessionId(),
              path,
              durationSeconds,
              deviceType: detectDeviceType(),
            },
            true,
          );
        }
      } else {
        visibleSinceRef.current = Date.now();
      }
    };

    const onPageHide = () => {
      if (visibleSinceRef.current !== null) {
        accumulatedMsRef.current += Math.max(0, Date.now() - visibleSinceRef.current);
        visibleSinceRef.current = null;
      }
      const path = currentPathRef.current;
      if (path && !isExcludedClientPath(path) && accumulatedMsRef.current >= 1000) {
        const durationSeconds = Math.min(3600, Math.max(0, Math.round(accumulatedMsRef.current / 1000)));
        accumulatedMsRef.current = 0;
        sendAnalyticsEvent(
          {
            eventType: "PAGE_LEAVE",
            sessionId: getOrCreateSessionId(),
            path,
            durationSeconds,
            deviceType: detectDeviceType(),
          },
          true,
        );
      }
    };

    const onDocumentClick = (event: MouseEvent) => {
      try {
        const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-analytics-type]") : null;
        if (!target) {
          return;
        }
        const path = currentPathRef.current ?? window.location.pathname;
        if (!path || isExcludedClientPath(path)) {
          return;
        }
        const targetType = target.dataset.analyticsType?.trim();
        const rawLabel =
          target.dataset.analyticsLabel?.trim() ||
          target.getAttribute("aria-label")?.trim() ||
          target.textContent?.trim() ||
          "";
        if (!targetType || !rawLabel) {
          return;
        }
        sendAnalyticsEvent(
          {
            eventType: "CLICK",
            sessionId: getOrCreateSessionId(),
            path,
            targetType,
            targetLabel: rawLabel.slice(0, 120),
            deviceType: detectDeviceType(),
          },
          true,
        );
      } catch {
        // Delegovaný klik nesmí nikdy ovlivnit interakci uživatele.
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("click", onDocumentClick);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("click", onDocumentClick);
    };
  }, []);

  return null;
}
