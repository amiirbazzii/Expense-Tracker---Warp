"use client";

import { useI18n } from "@/i18n/useI18n";
import { navigate } from "@/lib/appNavigation";
import { motion } from "framer-motion";
import { useSettings } from "@/contexts/SettingsContext";
import { Loan, computeMonthlyDue } from "../types";
import { Plus } from "lucide-react";

interface DashboardLoanSectionProps {
  loans: Loan[] | undefined;
  isLoading: boolean;
  date: Date;
}

export function DashboardLoanSection({ loans, isLoading, date }: DashboardLoanSectionProps) {
  const { formatCurrency, t } = useI18n();
  const { settings } = useSettings();
  const due = loans?.length ? computeMonthlyDue(loans, date) : null;

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.98 }}
      onClick={() => navigate("/loans")}
      aria-busy={isLoading}
      className="w-full flex items-center justify-center transition-colors hover:bg-surface-hover active:bg-surface-active border-t border-border-subtle"
    >
      {!due ? (
        // Empty state CTA
        <div className="flex items-center justify-center py-2 gap-2 text-ink-secondary">
          <Plus size={16} className="text-ink-secondary" />
          <p className="text-sm font-normal">{t("Add your loans")}</p>
        </div>
      ) : (
        // Monthly Summary
        <>
          <div className="flex flex-1 items-center gap-3 py-3 px-4">
            <div className="text-start">
              <p className="text-xs text-ink-secondary leading-tight">{t("Amount to pay this month")}</p>
              <p className="text-base font-bold text-ink-primary mt-0.5">
                {formatCurrency(due.totalDue, settings?.currency ?? "USD")}
              </p>
            </div>
          </div>
          <span className="border border-border-subtle text-xs font-medium px-3 py-2 mx-4 bg-surface-sunken text-ink-secondary rounded-full">
            {t(due.loanCount === 1 ? "{count} loan" : "{count} loans", { count: due.loanCount })}
          </span>
        </>
      )}
    </motion.button>
  );
}
