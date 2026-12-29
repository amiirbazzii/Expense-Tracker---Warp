"use client";

import { useI18n } from "@/i18n/useI18n";
import { useMemo, useState } from "react";
import { ChevronRight, Landmark } from "lucide-react";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { useBankMessages } from "@/hooks/useBankMessages";
import { useSettings } from "@/contexts/SettingsContext";
import { BankReviewSheet, type ReviewFields } from "./BankReview";
import { bankLabel, findTransfers, type BankInbox, type Kind } from "./bankInbox";

type Fields = ReviewFields & { kind: Kind };

export function BankSuggestions(props: Fields) {
  const { inbox, markHandled } = useBankMessages("open");
  if (inbox?.status !== "ready") return null;
  const rows = inbox.rows.filter(row => (row.kind ?? "expense") === props.kind);
  if (!rows.length) return null;

  return <PendingSuggestions key={inbox.user} {...props} inbox={inbox} rows={rows} markHandled={markHandled} />;
}

function PendingSuggestions({ inbox, rows, markHandled, kind, ...fields }: Fields & {
  inbox: BankInbox;
  rows: BankInbox["rows"];
  markHandled: (ids: string[]) => void;
}) {
  const { digits, formatCurrency, formatDate, formatTime, language, t } = useI18n();
  const { settings } = useSettings();
  const [selected, setSelected] = useState<string>();
  const [dismiss, setDismiss] = useState<string[]>();
  const transfers = useMemo(
    () => findTransfers(settings?.currency === "IRR" ? inbox.rows : [], fields.activeCards),
    [inbox.rows, fields.activeCards, settings?.currency],
  );
  const income = kind === "income";
  const extra = income ? inbox.extraIncome : inbox.extraExpenses;
  const total = rows.length + extra.length;
  const review = rows.find(row => row.id === selected);
  const finish = (ids: string[]) => {
    markHandled(ids);
    setSelected(undefined);
    setDismiss(undefined);
  };

  return (
    <section className="mx-4 mb-5" aria-label={income ? t("Bank income") : t("Bank expenses")}>
      <div className="flex items-center gap-2">
        <h2 className="text-base font-medium text-ink-primary">
          {income ? t("Income to review") : t("Expenses to review")}
        </h2>
        <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">{digits(total)}</span>
        <button type="button" className="ms-auto min-h-11 shrink-0 text-xs font-medium text-ink-secondary"
          onClick={() => setDismiss([...rows.map(row => row.id), ...extra])}>{t("Dismiss all")}</button>
      </div>
      <div className="scrollbar-hide -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 py-1">
        {rows.map(row => (
          <button key={row.id} type="button" onClick={() => setSelected(row.id)}
            className="w-52 shrink-0 snap-start rounded-xl border border-border-subtle bg-surface-app p-3 text-start text-ink-primary active:bg-surface-hover">
            <span className="flex items-center gap-2 text-xs text-ink-secondary">
              <Landmark size={15} /> {bankLabel(row, language)} <ChevronRight size={16} className="ms-auto" />
            </span>
            <span className="mt-3 block truncate text-lg font-semibold tabular-nums">
              {formatCurrency(row.amount, "IRR")}
            </span>
            <time className="mt-1 block text-xs text-ink-secondary" dateTime={new Date(row.date).toISOString()}>
              {formatDate(row.date, settings?.calendar ?? "gregorian")} · {formatTime(row.date)}
            </time>
            {transfers.has(row.id) && <span className="mt-2 block text-xs font-medium text-ink-link">{t("Possible transfer")}</span>}
            {row.detail === "partialRepayment" && <span className="mt-2 block text-xs font-medium text-ink-link">{t("Partial loan repayment")}</span>}
            {row.detail === "installment" && <span className="mt-2 block text-xs font-medium text-ink-link">{t("Loan installment")}</span>}
            {row.detail === "refund" && <span className="mt-2 block text-xs font-medium text-ink-link">{t("Refund")}</span>}
            {row.roundUp != null && (
              <span className="mt-2 block text-xs font-medium text-ink-secondary">
                {t("Round-up ·")} {formatCurrency(row.roundUp, "IRR")}
              </span>
            )}
            {row.assumedRial && <span className="mt-2 block text-xs font-medium text-ink-secondary">{t("Check currency")}</span>}
          </button>
        ))}
      </div>
      {extra.length > 0 && <p className="mt-2 text-xs text-ink-secondary">{t("Showing the latest {shown} of {total}", { shown: rows.length, total })}</p>}
      <BankReviewSheet row={review} transfer={review && transfers.get(review.id)}
        onClose={() => setSelected(undefined)} onDone={finish} {...fields} />
      <BottomSheet open={!!dismiss} onClose={() => setDismiss(undefined)} title={t("Dismiss all?")}>
        <p className="text-sm leading-6 text-ink-secondary">
          {t(income
            ? "Hide {count} pending income suggestions on this phone. No transactions will be saved. Your messages, new arrivals and the Expense tab stay unchanged."
            : "Hide {count} pending expense suggestions on this phone. No transactions will be saved. Your messages, new arrivals and the Income tab stay unchanged.",
            { count: dismiss?.length ?? 0 })}
        </p>
        <div className="mt-5 flex gap-3">
          <Button className="flex-1" size="medium" variant="secondary" onClick={() => setDismiss(undefined)}>{t("Cancel")}</Button>
          <Button className="flex-1" size="medium" variant="danger" onClick={() => dismiss && finish(dismiss)}>{t("Dismiss")} {digits(dismiss?.length ?? 0)}</Button>
        </div>
      </BottomSheet>
    </section>
  );
}
