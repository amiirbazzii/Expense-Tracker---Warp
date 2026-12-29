"use client";

import { useI18n } from "@/i18n/useI18n";
import React from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { LoanSummary } from "../types";

interface LoanSummaryCardsProps {
  summary: LoanSummary | undefined;
}

export function LoanSummaryCards({ summary }: LoanSummaryCardsProps) {
  const { formatCurrency, t } = useI18n();
  const { settings } = useSettings();

  const getDisplayValue = (field: keyof LoanSummary | "active") => {
    if (!summary) return "—";
    if (field === "active")
      return t(summary.activeCount === 1 ? "{count} Loan" : "{count} Loans", { count: summary.activeCount });

    const amount = summary[field as keyof LoanSummary];
    if (typeof amount !== "number") return "—";

    return formatCurrency(amount, settings?.currency ?? "USD");
  };

  return (
    <div className="flex items-center justify-center py-6">
      {/* Active Loans */}
      <div className="text-start px-2">
        <p className="text-sm text-ink-secondary">{t("Active")}</p>
        <p className="text-base font-medium text-ink-primary whitespace-nowrap">
          {getDisplayValue("active")}
        </p>
      </div>

      {/* Divider */}
      <div className="h-10 w-[1px] bg-border-subtle mx-2" />

      {/* Total Amount */}
      <div className="text-start px-2">
        <p className="text-sm text-ink-secondary">{t("Total")}</p>
        <p className="text-base font-medium text-ink-primary whitespace-nowrap">
          {getDisplayValue("totalAmount")}
        </p>
      </div>

      {/* Divider */}
      <div className="h-10 w-[1px] bg-border-subtle mx-2" />

      {/* Remaining Balance */}
      <div className="text-start px-2">
        <p className="text-sm text-ink-secondary">{t("Remaining")}</p>
        <p className="text-base font-medium text-ink-primary whitespace-nowrap">
          {getDisplayValue("remainingBalance")}
        </p>
      </div>
    </div>
  );
}
