"use client";

import { useI18n } from "@/i18n/useI18n";
import React from "react";
import { motion } from "framer-motion";
import { SlidersHorizontal } from "lucide-react";
import { useSettings } from "@/contexts/SettingsContext";

export type ModeType = "expenses" | "income";

interface ModeTabsProps {
  mode: ModeType;
  totalExpenses?: number;
  totalIncome?: number;
  expensesFiltered: boolean;
  incomeFiltered: boolean;
  onChange: (mode: ModeType) => void;
  className?: string;
}

export function ModeTabs({
  mode,
  totalExpenses = 0,
  totalIncome = 0,
  expensesFiltered,
  incomeFiltered,
  onChange,
  className = "",
}: ModeTabsProps) {
  const { formatCurrency, t } = useI18n();
  const { settings } = useSettings();

  const fmt = (val: number) => formatCurrency(val, settings?.currency ?? "USD");

  return (
    <div className={className}>
      <div className="relative grid grid-cols-2 border-b border-t border-border-subtle select-none" role="tablist" aria-label={t("Data mode")}>
        {/* Expenses Tab */}
        <button
          type="button"
          onClick={() => onChange("expenses")}
          className="relative py-3 text-center"
          aria-selected={mode === "expenses"}
          role="tab"
        >
          <div className="relative mx-auto flex w-[120px] flex-col items-center">
            <div className="flex items-center justify-center gap-1 text-[14px] text-ink-secondary">
              {t("Expenses")}{expensesFiltered && <SlidersHorizontal size={13} role="img" aria-label={t("Filtered")} />}
            </div>
            <div className="text-[16px] font-medium text-ink-primary tracking-tight">
              {fmt(totalExpenses)}
            </div>
          </div>
        </button>

        {/* Vertical divider */}
        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-border-subtle pointer-events-none" aria-hidden="true" />

        {/* Income Tab */}
        <button
          type="button"
          onClick={() => onChange("income")}
          aria-selected={mode === "income"}
          role="tab"
        >
          <div className="relative mx-auto flex w-[120px] flex-col items-center">
            <div className="flex items-center justify-center gap-1 text-[14px] text-ink-secondary">
              {t("Income")}{incomeFiltered && <SlidersHorizontal size={13} role="img" aria-label={t("Filtered")} />}
            </div>
            <div className="text-[16px] font-medium text-ink-primary tracking-tight">{fmt(totalIncome)}</div>
          </div>
        </button>

        {/* Animated indicator (single element) */}
        <motion.span
          initial={false}
          animate={{ insetInlineStart: mode === 'expenses' ? 'calc(25% - 60px)' : 'calc(75% - 60px)' }}
          transition={{ type: 'spring', stiffness: 600, damping: 32 }}
          className="absolute -bottom-[0px] w-[120px] h-[4px] bg-accent rounded-tl-full rounded-tr-full rounded-br-none rounded-bl-none"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
