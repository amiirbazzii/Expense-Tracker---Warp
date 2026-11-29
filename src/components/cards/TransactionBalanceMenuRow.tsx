"use client";

import { Wallet } from "lucide-react";
import { useSettings } from "@/contexts/SettingsContext";
import { formatCurrency } from "@/lib/formatters";

interface TransactionBalanceMenuRowProps {
  balance?: number;
}

export function TransactionBalanceMenuRow({
  balance,
}: TransactionBalanceMenuRowProps) {
  const { settings } = useSettings();

  if (balance === undefined) return null;

  const formattedBalance = settings
    ? formatCurrency(balance, settings.currency)
    : balance.toLocaleString("en-US");

  return (
    <div
      className="mt-1 border-t border-border-subtle bg-surface-sunken/60 px-4 py-3"
      aria-label={`Balance after transaction: ${formattedBalance}`}
      data-testid="transaction-balance"
    >
      <div className="flex items-center gap-2 text-[12px] leading-4 text-ink-secondary">
        <Wallet className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" />
        <span>Balance after transaction</span>
      </div>
      <p className="mt-1.5 pl-[22px] text-sm leading-5 font-semibold text-ink-primary" dir="ltr">
        {formattedBalance}
      </p>
    </div>
  );
}
