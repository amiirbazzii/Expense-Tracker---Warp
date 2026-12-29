"use client";

import { LucideIcon } from "lucide-react";

interface Option {
  value: string;
  label: string;
  lang?: string;
}

interface PreferenceSelectProps {
  label: string;
  icon?: LucideIcon;
  compact?: boolean;
  value: string;
  onChange: (value: string) => Promise<void> | void;
  options: Option[];
}

export function PreferenceSelect({ label, value, onChange, options, compact }: PreferenceSelectProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className={
        compact ? "flex justify-center" : "w-full flex flex-wrap items-center justify-between gap-2 px-4 py-3"
      }
    >
      {/* Label */}
      <p className={compact ? "sr-only" : "font-medium text-[16px] text-ink-primary whitespace-nowrap"}>
        {label}
      </p>

      {/* Selector Chips */}
      <div className="flex items-center gap-2">
        {options.map((opt) => {
          // Case insensitive match to cover both uppercase and lowercase values
          const isSelected = opt.value.toLowerCase() === value.toLowerCase();

          return (
            <button
              key={opt.value}
              lang={opt.lang}
              type="button"
              aria-pressed={isSelected}
              onClick={async () => {
                if (!isSelected) {
                  await onChange(opt.value);
                }
              }}
              className={`text-[12px] font-medium py-1.5 rounded-full transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                isSelected
                  ? "bg-accent text-accent-foreground px-3 border border-accent"
                  : "bg-surface-raised border border-border-subtle text-ink-secondary px-2 hover:bg-surface-hover"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
