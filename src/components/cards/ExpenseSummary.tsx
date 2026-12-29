import { Calendar as CalendarIcon, CreditCard } from "lucide-react";
import type { Calendar, Currency } from "@/contexts/SettingsContext";
import { useI18n } from "@/i18n/useI18n";
import type { ExpenseDoc } from "@/lib/store";

interface ExpenseSummaryProps {
  expense: Pick<ExpenseDoc, "title" | "amount" | "date" | "refundedAmount">;
  status?: "pending" | "failed";
  cardName: string;
  currency: Currency;
  calendar: Calendar;
}

export function ExpenseSummary({ expense, status, cardName, currency, calendar }: ExpenseSummaryProps) {
  const { formatCurrency, formatTransactionDate, t } = useI18n();
  const refund = expense.amount < 0;
  const amount = Math.abs(expense.amount);

  return (
    <>
      {/* Title row with price at the end */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <h3 className="text-base leading-6 font-semibold text-ink-primary truncate pe-2">
            {refund && expense.title !== "Refund" && t("Refund") + " · "}
            <bdi>{refund && expense.title === "Refund" ? t("Refund") : expense.title}</bdi>
          </h3>
          {status && (
            <span
              className={`px-2 py-0.5 text-xs font-medium rounded ${status === "pending"
                  ? "bg-sync-syncing/20 text-sync-syncing"
                  : "bg-danger-surface text-danger-text"
                }`}
            >
              {status === "pending" ? t("pending") : t("failed")}
            </span>
          )}
        </div>
        <p dir="ltr" className={`text-[16px] leading-5 font-semibold whitespace-nowrap ${refund ? "text-ink-success" : "text-danger-text"}`}>
          {expense.refundedAmount ? t("Net") + " " : refund ? "+" : "-"}
          {formatCurrency(amount, currency)}
        </p>
      </div>
      <div className="mt-1.5 flex items-center gap-4 text-[13px] leading-5 text-ink-secondary">
        <span className="inline-flex items-center min-w-0">
          <CreditCard className="w-[14px] h-[14px] me-1.5 text-ink-tertiary" />
          <span className="truncate">{cardName}</span>
        </span>
        <span className="inline-flex items-center">
          <CalendarIcon className="w-[14px] h-[14px] me-1.5 text-ink-tertiary" />
          <span>
            {formatTransactionDate(expense.date, calendar)}
          </span>
        </span>
      </div>
    </>
  );
}
