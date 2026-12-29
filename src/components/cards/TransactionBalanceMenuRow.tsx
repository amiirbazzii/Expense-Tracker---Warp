"use client";

import { useI18n } from "@/i18n/useI18n";
import { Wallet } from "lucide-react";
import { useSettings } from "@/contexts/SettingsContext";

interface TransactionBalanceMenuRowProps {
  balance?: number;
}

export function TransactionBalanceMenuRow({
  balance,
}: TransactionBalanceMenuRowProps) {
  const { formatCurrency, locale, t } = useI18n();
  const { settings } = useSettings();

  if (balance === undefined) return null;

  const formattedBalance = settings
    ? formatCurrency(balance, settings.currency)
    : balance.toLocaleString(locale);

  return (
    <div
      className="mt-1 border-t border-border-subtle bg-surface-sunken/60 px-4 py-3"
      aria-label={t("Balance after transaction: {amount}", { amount: formattedBalance })}
      data-testid="transaction-balance"
    >
      <div className="flex items-center gap-2 text-[12px] leading-4 text-ink-secondary">
        <Wallet className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" />
        <span>{t("Balance after transaction")}</span>
      </div>
      <p className="mt-1.5 ps-[22px] text-sm leading-5 font-semibold text-ink-primary" dir="ltr">
        {formattedBalance}
      </p>
    </div>
  );
}
