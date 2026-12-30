"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { QuickLinkTargetPicker } from "@/features/dashboard/QuickLinkTargetPicker";
import { QUICK_LINK_ICON_LABELS, QUICK_LINK_ICON_NAMES, type QuickLinkIconName } from "@/lib/quick-link-icons";

export type QuickLinkManageItem = {
  id: string;
  title: string;
  url: string;
  icon: string;
  isForced: boolean;
  hidden: boolean;
  scope: "GLOBAL" | "USER";
};

export type QuickLinkManageData = {
  company: QuickLinkManageItem[];
  personal: QuickLinkManageItem[];
};

const EMPTY_FORM = {
  title: "",
  url: "",
  icon: "Link2" as QuickLinkIconName,
};

export function QuickLinksManager({ initial }: { initial: QuickLinkManageData }) {
  const router = useRouter();
  const [company, setCompany] = useState(initial.company);
  const [personal, setPersonal] = useState(initial.personal);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resetCount, setResetCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function refreshFromServer() {
    const response = await fetch("/api/v1/quick-links");
    const body = (await response.json()) as { data?: QuickLinkManageData };
    if (body.data) {
      setCompany(body.data.company);
      setPersonal(body.data.personal);
    }
    router.refresh();
  }

  async function savePersonal() {
    setPending(true);
    setError(null);
    try {
      const payload = {
        scope: "USER",
        title: form.title,
        url: form.url,
        icon: form.icon,
        sortOrder: personal.length,
      };
      const response = await fetch(editingId ? `/api/v1/quick-links/${editingId}` : "/api/v1/quick-links", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json()) as { error?: { message: string } };
      if (!response.ok) {
        setError(body.error?.message ?? "Odkaz se nepodařilo uložit.");
        return;
      }
      setForm(EMPTY_FORM);
      setEditingId(null);
      setResetCount((count) => count + 1);
      await refreshFromServer();
    } finally {
      setPending(false);
    }
  }

  async function removePersonal(id: string) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/quick-links/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const body = (await response.json()) as { error?: { message: string } };
        setError(body.error?.message ?? "Odkaz se nepodařilo smazat.");
        return;
      }
      await refreshFromServer();
    } finally {
      setPending(false);
    }
  }

  async function toggleHidden(link: QuickLinkManageItem, hidden: boolean) {
    setError(null);
    const response = await fetch(`/api/v1/quick-links/${link.id}/hide`, { method: hidden ? "POST" : "DELETE" });
    if (!response.ok) {
      const body = (await response.json()) as { error?: { message: string } };
      setError(body.error?.message ?? "Viditelnost odkazu se nepodařilo změnit.");
      return;
    }
    await refreshFromServer();
  }

  return (
    <div className="flex flex-col gap-4 border-t border-[var(--border)] px-4 py-4">
      <h3 className="text-[length:16px] font-semibold text-[var(--text-primary)]">Rychlé odkazy</h3>
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <div>
        <p className="mb-2 text-[length:13px] font-medium text-[var(--text-muted)]">Firemní odkazy</p>
        {company.length === 0 ? (
          <p className="text-[length:13px] text-[var(--text-muted)]">Žádné firemní odkazy.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {company.map((link) => (
              <li key={link.id} className="flex items-center justify-between gap-2 text-[length:13px]">
                <span className="min-w-0 truncate text-[var(--text-primary)]">{link.title}</span>
                {link.isForced ? (
                  <span className="text-[var(--text-muted)]">Vynucený</span>
                ) : (
                  <label className="flex items-center gap-2 text-[var(--text-muted)]">
                    Zobrazit
                    <Switch
                      checked={!link.hidden}
                      onCheckedChange={(checked) => void toggleHidden(link, !checked)}
                    />
                  </label>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className="mb-2 text-[length:13px] font-medium text-[var(--text-muted)]">Osobní odkazy</p>
        <ul className="mb-3 flex flex-col gap-2">
          {personal.map((link) => (
            <li key={link.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[length:13px] text-[var(--text-primary)]">{link.title}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditingId(link.id);
                  setResetCount((count) => count + 1);
                  setForm({
                    title: link.title,
                    url: link.url,
                    icon: (QUICK_LINK_ICON_NAMES as readonly string[]).includes(link.icon)
                      ? (link.icon as QuickLinkIconName)
                      : "Link2",
                  });
                }}
              >
                Upravit
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => void removePersonal(link.id)}>
                Smazat
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2">
          <Label htmlFor="personal-link-title">Název</Label>
          <Input
            id="personal-link-title"
            value={form.title}
            onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
          />
          <QuickLinkTargetPicker
            scope="USER"
            url={form.url}
            title={form.title}
            idPrefix="personal-link"
            resetKey={`${editingId ?? "new"}-${resetCount}`}
            onUrlChange={(url) => setForm((current) => ({ ...current, url }))}
            onSuggestTitle={(suggested) =>
              setForm((current) => (current.title.trim() ? current : { ...current, title: suggested }))
            }
          />
          <Label htmlFor="personal-link-icon">Ikona</Label>
          <select
            id="personal-link-icon"
            className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
            value={form.icon}
            onChange={(event) => setForm((current) => ({ ...current, icon: event.target.value as QuickLinkIconName }))}
          >
            {QUICK_LINK_ICON_NAMES.map((name) => (
              <option key={name} value={name}>
                {QUICK_LINK_ICON_LABELS[name]}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <Button type="button" disabled={pending} onClick={() => void savePersonal()}>
              {editingId ? "Uložit odkaz" : "Přidat osobní odkaz"}
            </Button>
            {editingId ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditingId(null);
                  setResetCount((count) => count + 1);
                  setForm(EMPTY_FORM);
                }}
              >
                Zrušit
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
