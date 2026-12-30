"use client";

import { useEffect, useMemo, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  AUDIENCE_COLUMN_LABELS,
  AUDIENCE_COLUMN_ORDER,
  catalogSortIndex,
  summarizeAudienceSelection,
} from "@/lib/group-catalog";

type GroupOption = { id: string; category: string; code: string; name: string };

export function AudienceMatrixPicker({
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

  const columns = useMemo(() => {
    return AUDIENCE_COLUMN_ORDER.map((category) => ({
      category,
      label: AUDIENCE_COLUMN_LABELS[category],
      groups: groups
        .filter((group) => group.category === category)
        .sort((left, right) => catalogSortIndex(left.category, left.code) - catalogSortIndex(right.category, right.code)),
    }));
  }, [groups]);

  const selected = groups.filter((group) => value.includes(group.id));

  function setColumn(category: string, checked: boolean) {
    const columnIds = groups.filter((group) => group.category === category).map((group) => group.id);
    if (checked) {
      onChange([...new Set([...value, ...columnIds])]);
      return;
    }
    onChange(value.filter((id) => !columnIds.includes(id)));
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-[length:14px] font-medium leading-5 text-[var(--text-primary)]">Cílová skupina</legend>
      <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
        Prázdný sloupec znamená všichni. Mezi sloupci platí současně všechna omezení, uvnitř sloupce stačí jedna shoda.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        {columns.map((column) => (
          <div
            key={column.category}
            className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-3"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[length:14px] font-semibold text-[var(--text-primary)]">{column.label}</p>
              <div className="flex gap-1">
                <Button type="button" size="xs" variant="outline" onClick={() => setColumn(column.category, true)}>
                  Vše
                </Button>
                <Button type="button" size="xs" variant="outline" onClick={() => setColumn(column.category, false)}>
                  Nic
                </Button>
              </div>
            </div>
            <p className="mb-2 text-[length:12px] leading-4 text-[var(--text-muted)]">
              Prázdný sloupec = bez omezení (všichni)
            </p>
            <div className="flex flex-col gap-2">
              {column.groups.map((group) => {
                const checked = value.includes(group.id);
                return (
                  <label key={group.id} className="flex items-center gap-2 text-[length:14px] text-[var(--text-primary)]">
                    <Checkbox
                      checked={checked}
                      onChange={() => {
                        onChange(checked ? value.filter((id) => id !== group.id) : [...value, group.id]);
                      }}
                    />
                    {group.name}
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <p className="text-[length:14px] leading-5 text-[var(--text-primary)]">{summarizeAudienceSelection(selected)}</p>
    </fieldset>
  );
}

export { AudienceMatrixPicker as AudiencePicker };
