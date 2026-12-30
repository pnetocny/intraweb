"use client";

import { useId, useState } from "react";
import { Input } from "@/components/ui/input";

const CUSTOM_VALUE = "__custom__";

export function MerchLabelPicker({
  label,
  presets,
  value,
  onChange,
  allowEmpty = false,
}: {
  label: string;
  presets: readonly string[];
  value: string;
  onChange: (value: string) => void;
  allowEmpty?: boolean;
}) {
  const selectId = useId();
  const customId = useId();
  const matchedPreset = presets.includes(value);
  const [customMode, setCustomMode] = useState(!matchedPreset && value.trim().length > 0);
  const selectValue = customMode
    ? CUSTOM_VALUE
    : matchedPreset
      ? value
      : allowEmpty && !value.trim()
        ? ""
        : presets[0] ?? CUSTOM_VALUE;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={selectId} className="text-[length:14px] text-[var(--text-primary)]">
        {label}
      </label>
      <select
        id={selectId}
        className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
        value={selectValue}
        onChange={(event) => {
          const next = event.target.value;
          if (next === CUSTOM_VALUE) {
            setCustomMode(true);
            if (presets.includes(value)) {
              onChange("");
            }
            return;
          }
          setCustomMode(false);
          onChange(next);
        }}
      >
        {allowEmpty ? <option value="">Vyberte…</option> : null}
        {presets.map((preset) => (
          <option key={preset} value={preset}>
            {preset}
          </option>
        ))}
        <option value={CUSTOM_VALUE}>Vlastní hodnota</option>
      </select>
      {customMode ? (
        <label htmlFor={customId} className="text-[length:12px] text-[var(--text-muted)]">
          Vlastní {label.toLocaleLowerCase("cs-CZ")}
          <Input
            id={customId}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Doplňte vlastní hodnotu"
          />
        </label>
      ) : null}
    </div>
  );
}
