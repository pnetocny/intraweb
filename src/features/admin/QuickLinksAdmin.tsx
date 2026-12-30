"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AudienceMatrixPicker } from "@/features/taxonomy/AudienceMatrixPicker";
import { QuickLinkTargetPicker } from "@/features/dashboard/QuickLinkTargetPicker";
import { QUICK_LINK_ICON_LABELS, QUICK_LINK_ICON_NAMES, type QuickLinkIconName } from "@/lib/quick-link-icons";

export type AdminQuickLink = {
  id: string;
  title: string;
  url: string;
  icon: string;
  isForced: boolean;
  sortOrder: number;
  groupIds: string[];
};

const EMPTY = {
  title: "",
  url: "",
  icon: "Link2" as QuickLinkIconName,
  isForced: true,
  sortOrder: 0,
  groupIds: [] as string[],
};

export function QuickLinksAdmin({ initial }: { initial: AdminQuickLink[] }) {
  const router = useRouter();
  const [links, setLinks] = useState(initial);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resetCount, setResetCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function reload() {
    router.refresh();
    const response = await fetch("/api/v1/admin/quick-links");
    const body = (await response.json()) as { data?: AdminQuickLink[] };
    if (body.data) {
      setLinks(body.data);
    }
  }

  async function save() {
    setPending(true);
    setError(null);
    try {
      const payload = { ...form, scope: "GLOBAL" };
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
      setForm(EMPTY);
      setEditingId(null);
      setResetCount((count) => count + 1);
      await reload();
    } finally {
      setPending(false);
    }
  }

  async function remove(id: string) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/quick-links/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const body = (await response.json()) as { error?: { message: string } };
        setError(body.error?.message ?? "Odkaz se nepodařilo smazat.");
        return;
      }
      await reload();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <ul className="flex flex-col gap-2">
        {links.map((link) => (
          <li
            key={link.id}
            className="flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2"
          >
            <span className="min-w-0 flex-1 truncate font-medium text-[var(--text-primary)]">{link.title}</span>
            <span className="text-[length:12px] text-[var(--text-muted)]">{link.url}</span>
            {link.isForced ? <span className="text-[length:12px] text-[var(--text-muted)]">Vynucený</span> : null}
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
                  isForced: link.isForced,
                  sortOrder: link.sortOrder,
                  groupIds: link.groupIds,
                });
              }}
            >
              Upravit
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => void remove(link.id)}>
              Smazat
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="flex max-w-[var(--article-max)] flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">
          {editingId ? "Upravit firemní odkaz" : "Přidat firemní odkaz"}
        </h2>
        <Label htmlFor="ql-title">Název</Label>
        <Input id="ql-title" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} required />
        <QuickLinkTargetPicker
          scope="GLOBAL"
          url={form.url}
          title={form.title}
          idPrefix="ql"
          resetKey={`${editingId ?? "new"}-${resetCount}`}
          onUrlChange={(url) => setForm((current) => ({ ...current, url }))}
          onSuggestTitle={(suggested) =>
            setForm((current) => (current.title.trim() ? current : { ...current, title: suggested }))
          }
        />
        <Label htmlFor="ql-icon">Ikona</Label>
        <select
          id="ql-icon"
          className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px]"
          value={form.icon}
          onChange={(event) => setForm((current) => ({ ...current, icon: event.target.value as QuickLinkIconName }))}
        >
          {QUICK_LINK_ICON_NAMES.map((name) => (
            <option key={name} value={name}>
              {QUICK_LINK_ICON_LABELS[name]}
            </option>
          ))}
        </select>
        <Label htmlFor="ql-order">Pořadí</Label>
        <Input
          id="ql-order"
          type="number"
          min={0}
          max={999}
          value={form.sortOrder}
          onChange={(event) => setForm((current) => ({ ...current, sortOrder: Number(event.target.value) }))}
        />
        <label className="flex items-center gap-2 text-[length:14px] text-[var(--text-primary)]">
          Vynucený
          <Switch checked={form.isForced} onCheckedChange={(checked) => setForm((current) => ({ ...current, isForced: Boolean(checked) }))} />
        </label>
        <AudienceMatrixPicker value={form.groupIds} onChange={(groupIds) => setForm((current) => ({ ...current, groupIds }))} />
        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Ukládám…" : editingId ? "Uložit odkaz" : "Přidat odkaz"}
          </Button>
          {editingId ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditingId(null);
                setResetCount((count) => count + 1);
                setForm(EMPTY);
              }}
            >
              Zrušit
            </Button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
