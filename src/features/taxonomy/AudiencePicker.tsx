"use client";

import { useEffect, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";

type GroupOption = { id: string; category: string; code: string; name: string };

export function AudiencePicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (groupIds: string[]) => void;
}) {
  const [groups, setGroups] = useState<GroupOption[]>([]);

  useEffect(() => {
    void fetch("/api/v1/groups")
      .then((response) => response.json())
      .then((body: { data?: GroupOption[] }) => setGroups(body.data ?? []));
  }, []);

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-[length:14px] font-medium leading-5 text-[var(--text-primary)]">Cílení skupin</legend>
      <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
        Prázdná kategorie znamená, že osa nikoho neomezuje.
      </p>
      <div className="grid gap-2 md:grid-cols-3">
        {groups.map((group) => {
          const checked = value.includes(group.id);
          return (
            <label key={group.id} className="flex items-center gap-2 text-[length:14px] text-[var(--text-primary)]">
              <Checkbox
                checked={checked}
                onChange={() => {
                  onChange(checked ? value.filter((id) => id !== group.id) : [...value, group.id]);
                }}
              />
              {group.category}: {group.name}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
