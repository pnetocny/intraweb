"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type NotificationItem = {
  id: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
};

export function NotificationBell() {
  const pathname = usePathname();
  const router = useRouter();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [enabled, setEnabled] = useState(true);
  const [showRead, setShowRead] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  async function reload() {
    try {
      const response = await fetch("/api/v1/notifications");
      const body = (await response.json()) as {
        data?: NotificationItem[];
        unreadCount?: number;
        inAppNotificationsEnabled?: boolean;
      };
      setNotifications(body.data ?? []);
      setUnreadCount(body.unreadCount ?? 0);
      setEnabled(body.inAppNotificationsEnabled !== false);
    } catch {
      setNotifications([]);
      setUnreadCount(0);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/v1/notifications")
      .then((response) => response.json())
      .then((body: { data?: NotificationItem[]; unreadCount?: number; inAppNotificationsEnabled?: boolean }) => {
        if (cancelled) {
          return;
        }
        setNotifications(body.data ?? []);
        setUnreadCount(body.unreadCount ?? 0);
        setEnabled(body.inAppNotificationsEnabled !== false);
      })
      .catch(() => {
        if (!cancelled) {
          setNotifications([]);
          setUnreadCount(0);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  async function markRead(id: string) {
    await fetch(`/api/v1/notifications/${id}`, { method: "PATCH" });
    setNotifications((current) =>
      current.map((item) => (item.id === id ? { ...item, readAt: new Date().toISOString() } : item)),
    );
    setUnreadCount((count) => Math.max(0, count - 1));
  }

  async function markAll() {
    await fetch("/api/v1/notifications/read-all", { method: "POST" });
    setNotifications((current) => current.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })));
    setUnreadCount(0);
  }

  async function setNotificationsEnabled(next: boolean) {
    setEnabled(next);
    if (!next) {
      setUnreadCount(0);
    }
    await fetch("/api/v1/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inAppNotificationsEnabled: next }),
    });
    await reload();
  }

  const visible = enabled
    ? notifications.filter((item) => showRead || item.readAt == null)
    : [];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon" aria-label="Notifikace" className="relative" />}>
        <Bell className="size-5" aria-hidden />
        {enabled && unreadCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--badge-danger)] px-1 text-[10px] font-semibold leading-none text-[var(--badge-danger-foreground)]">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <div className="flex items-center justify-between gap-2 px-1">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Notifikace</DropdownMenuLabel>
          </DropdownMenuGroup>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Nastavení notifikací"
            onClick={() => setSettingsOpen((value) => !value)}
          >
            <Settings className="size-4" aria-hidden />
          </Button>
        </div>
        {settingsOpen ? (
          <div className="flex flex-col gap-2 px-2 py-2">
            <label className="flex items-center justify-between gap-2 text-[length:13px] text-[var(--text-primary)]">
              In-app notifikace
              <Switch checked={enabled} onCheckedChange={(checked) => void setNotificationsEnabled(Boolean(checked))} />
            </label>
            {enabled ? (
              <label className="flex items-center justify-between gap-2 text-[length:13px] text-[var(--text-primary)]">
                Zobrazit i přečtené
                <Switch checked={showRead} onCheckedChange={(checked) => setShowRead(Boolean(checked))} />
              </label>
            ) : null}
          </div>
        ) : null}
        <DropdownMenuSeparator />
        {!enabled ? (
          <div className="flex flex-col gap-2 px-2 py-3">
            <p className="text-[length:14px] leading-5 text-[var(--text-muted)]">In-app notifikace máte vypnuté.</p>
            <Button type="button" size="sm" onClick={() => void setNotificationsEnabled(true)}>
              Zapnout notifikace
            </Button>
          </div>
        ) : visible.length === 0 ? (
          <p className="px-2 py-3 text-[length:14px] leading-5 text-[var(--text-muted)]">
            {showRead ? "Nemáte žádné notifikace." : "Nemáte žádné nepřečtené notifikace."}
          </p>
        ) : (
          <>
            {visible.map((notification) => (
              <DropdownMenuItem
                key={notification.id}
                onClick={() => {
                  void markRead(notification.id).then(() => {
                    if (notification.href) {
                      router.push(notification.href);
                    }
                  });
                }}
              >
                <span className="flex flex-col">
                  <span>{notification.title}</span>
                  <span className="text-[length:12px] text-[var(--text-muted)]">{notification.body}</span>
                </span>
              </DropdownMenuItem>
            ))}
            {unreadCount > 0 ? (
              <div className="px-1 py-1">
                <Button type="button" variant="ghost" size="sm" className="w-full" onClick={() => void markAll()}>
                  Označit vše jako přečtené
                </Button>
              </div>
            ) : null}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/profil" />}>Nastavení na profilu</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
