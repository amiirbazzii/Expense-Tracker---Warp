"use client";

import { useMemo, useState } from "react";
import { ChevronRight, Landmark } from "lucide-react";
import { format } from "date-fns";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { useBankMessages } from "@/hooks/useBankMessages";
import { useSettings } from "@/contexts/SettingsContext";
import { BankReview, type ReviewFields } from "./BankReview";
import { formatCurrency, formatDate } from "@/lib/formatters";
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
    <section className="mx-4 mb-5" aria-label={income ? "Bank income" : "Bank expenses"}>
      <div className="flex items-center gap-2">
        <h2 className="text-base font-medium text-ink-primary">
          {income ? "Income to review" : "Expenses to review"}
        </h2>
        <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">{total}</span>
        <button type="button" className="ml-auto min-h-11 shrink-0 text-xs font-medium text-ink-secondary"
          onClick={() => setDismiss([...rows.map(row => row.id), ...extra])}>Dismiss all</button>
      </div>
      <div className="scrollbar-hide -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 py-1">
        {rows.map(row => (
          <button key={row.id} type="button" onClick={() => setSelected(row.id)}
            className="w-52 shrink-0 snap-start rounded-xl border border-border-subtle bg-surface-app p-3 text-left text-ink-primary active:bg-surface-hover">
            <span className="flex items-center gap-2 text-xs text-ink-secondary">
              <Landmark size={15} /> {bankLabel(row)} <ChevronRight size={16} className="ml-auto" />
            </span>
            <span className="mt-3 block truncate text-lg font-semibold tabular-nums">
              {formatCurrency(row.amount, "IRR")}
            </span>
            <time className="mt-1 block text-xs text-ink-secondary" dateTime={new Date(row.date).toISOString()}>
              {formatDate(row.date, settings?.calendar ?? "gregorian")} · {format(row.date, "HH:mm")}
            </time>
            {transfers.has(row.id) && <span className="mt-2 block text-xs font-medium text-ink-link">Possible transfer</span>}
            {row.detail === "partialRepayment" && <span className="mt-2 block text-xs font-medium text-ink-link">Partial loan repayment</span>}
            {row.detail === "installment" && <span className="mt-2 block text-xs font-medium text-ink-link">Loan installment</span>}
            {row.detail === "refund" && <span className="mt-2 block text-xs font-medium text-ink-link">Refund</span>}
            {row.roundUp != null && (
              <span className="mt-2 block text-xs font-medium text-ink-secondary">
                Round-up · {formatCurrency(row.roundUp, "IRR")}
              </span>
            )}
            {row.assumedRial && <span className="mt-2 block text-xs font-medium text-ink-secondary">Check currency</span>}
          </button>
        ))}
      </div>
      {extra.length > 0 && <p className="mt-2 text-xs text-ink-secondary">Showing the latest {rows.length} of {total}</p>}
      <BottomSheet open={!!review} onClose={() => setSelected(undefined)}
        title={review?.detail === "refund" ? "Review refund" :
          review && transfers.has(review.id) ? "Review transaction" : "Review " + kind}
        contentClassName="max-h-[78dvh] overflow-y-auto overscroll-contain p-4 pb-8">
        {review && <BankReview key={review.id} row={review} transfer={transfers.get(review.id)} onDone={finish} {...fields} />}
      </BottomSheet>
      <BottomSheet open={!!dismiss} onClose={() => setDismiss(undefined)} title="Dismiss all?">
        <p className="text-sm leading-6 text-ink-secondary">
          Hide {dismiss?.length} pending {kind} suggestions on this phone. No transactions will be saved.
          Your messages, new arrivals and the {income ? "Expense" : "Income"} tab stay unchanged.
        </p>
        <div className="mt-5 flex gap-3">
          <Button className="flex-1" size="medium" variant="secondary" onClick={() => setDismiss(undefined)}>Cancel</Button>
          <Button className="flex-1" size="medium" variant="danger" onClick={() => dismiss && finish(dismiss)}>Dismiss {dismiss?.length}</Button>
        </div>
      </BottomSheet>
    </section>
  );
}
