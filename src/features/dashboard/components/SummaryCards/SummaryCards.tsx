"use client";

import { useI18n } from "@/i18n/useI18n";
import { TrendingUp, TrendingDown } from "lucide-react";
import { useSettings } from "@/contexts/SettingsContext";

interface SummaryCardsProps {
  totalIncome: number;
  totalExpenses: number;
  isLoading: boolean;
}

export function SummaryCards({ totalIncome, totalExpenses, isLoading }: SummaryCardsProps) {
  const { formatCurrency, t } = useI18n();
  const { settings } = useSettings();

  return (
    <div className="flex flex-row gap-4 w-full">
      <div className="p-1 rounded-xl flex-1">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center space-x-2">
              <div className="px-2 py-4 bg-surface-sunken rounded-lg">
                <TrendingUp className="text-sync-synced" size={24} />
              </div>
              <div>
                <span className="text-sm font-medium text-ink-secondary">{t("Total Income")}</span>
                <div className="text-lg font-bold text-ink-primary">
                  {formatCurrency(totalIncome, settings?.currency ?? "USD")}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      <div className="p-1 rounded-xl flex-1">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center space-x-2">
              <div className="px-2 py-4 bg-surface-sunken rounded-lg">
                <TrendingDown className="text-danger-text" size={24} />
              </div>
              <div>
                <span className="text-sm font-medium text-ink-secondary">{t("Total Expenses")}</span>
                <div className="text-lg font-bold text-ink-primary">
                {formatCurrency(totalExpenses, settings?.currency ?? "USD")}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
