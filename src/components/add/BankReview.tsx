"use client";

import { useI18n } from "@/i18n/useI18n";
import { useAndroidBack } from "@/hooks/useAndroidBack";
import { type ComponentProps, useMemo, useState } from "react";
import type { ExpenseDoc } from "@/lib/store";
import { ArrowDownUp, ArrowDownLeft, ArrowUpRight, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { CurrencyInput } from "@/components/CurrencyInput";
import { CardSelect } from "./CardSelect";
import { ExpenseFormFields } from "@/components/expenses/ExpenseFormFields";
import { IncomeFormFields } from "@/components/income/IncomeFormFields";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/contexts/SettingsContext";
import { recordCardTransfer } from "@/hooks/useCardTransfer";
import { useExpenseForm } from "@/hooks/useExpenseForm";
import { useIncomeForm } from "@/hooks/useIncomeForm";
import {
  bankLabel, matchCard, suggestCategories, type BankRow, type Transfer,
} from "./bankInbox";

export type ReviewFields = Pick<ComponentProps<typeof ExpenseFormFields>,
  "activeCards" | "catSuggestions" | "createCategory" | "forSuggestions" | "createForValue"> & {
    history: Parameters<typeof suggestCategories>[0];
    purchases?: ExpenseDoc[];
  };

type ReviewProps = ReviewFields & {
  row: BankRow;
  onDone: (ids: string[]) => void;
};

export function BankReviewSheet({ row, transfer, onClose, ...fields }: Omit<ReviewProps, "row"> & {
  row?: BankRow;
  transfer?: Transfer;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const title = row?.detail === "refund" ? t("Review refund") : transfer ? t("Review transaction") :
    row?.kind === "income" ? t("Review income") : t("Review expense");
  return (
    <BottomSheet open={!!row} onClose={onClose} title={title}
      contentClassName="max-h-[min(78dvh,740px)] overflow-y-auto overscroll-contain px-4 pt-3 pb-6">
      {row && (
        <div data-bank-review={row.id}>
          <BankReview key={row.id} row={row} transfer={transfer} {...fields} />
        </div>
      )}
    </BottomSheet>
  );
}

export function BankReview({ transfer, ...props }: ReviewProps & { transfer?: Transfer }) {
  const { formatCurrency, formatDate, formatTime, language, t } = useI18n();
  const { row, onDone } = props;
  const { settings } = useSettings();
  const [mode, setMode] = useState<"auto" | "separate" | "manual">("auto");
  useAndroidBack(mode !== "auto", () => setMode("auto"));
  const income = row.kind === "income" && row.detail !== "refund";
  const canEnterOtherSide = !transfer && row.detail === "pol" && !row.assumedRial &&
    settings?.currency === "IRR" && props.activeCards.length >= 2;
  if ((transfer && mode !== "separate") || (canEnterOtherSide && mode === "manual")) {
    return <ReviewTransfer key={transfer ? transfer.debit.id + ":" + transfer.credit.id : row.id}
      row={row} transfer={transfer} activeCards={props.activeCards} onDone={onDone}
      onSeparate={() => setMode("separate")} />;
  }

  const amount = settings?.currency === "IRR" ? row.amount : undefined;
  const refund = row.detail === "refund";
  const Direction = refund ? Undo2 : income ? ArrowDownLeft : ArrowUpRight;
  return (
    <>
      <div className="mb-3 text-sm text-ink-secondary">
        <div className="flex items-center gap-3 rounded-2xl border border-border-subtle bg-surface-app p-3">
          <span className={`grid size-10 shrink-0 place-items-center rounded-full ${income || refund
            ? "bg-ink-success/10 text-ink-success" : "bg-ink-link/10 text-ink-link"}`}>
            <Direction size={22} strokeWidth={2.2} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-ink-primary" dir="auto">{bankLabel(row, language)}</p>
            <time className="text-xs tabular-nums" dateTime={new Date(row.date).toISOString()}>
              {formatDate(row.date, settings?.calendar ?? "gregorian")} · {formatTime(row.date)}
            </time>
          </div>
          <span className="text-xs font-medium">{refund ? t("Refund") : income ? t("Income") : t("Expense")}</span>
        </div>
        {canEnterOtherSide && (
          <button type="button" className="min-h-11 font-medium text-ink-link"
            onClick={() => setMode("manual")}>{t("Review as transfer")}</button>
        )}
        {row.detail === "partialRepayment" && (
          <p className="mt-1">{t("Blu deducted this amount toward your loan. Saving this expense won’t mark the full installment as paid.")}</p>
        )}
        {row.detail === "installment" && (
          <p className="mt-1">{t("Saving this payment as an expense won’t change your loan schedule.")}</p>
        )}
        {row.detail === "refund" && (
          <p className="mt-1">
            {row.bank === "other" && t("Check that the refund reached your card.") + " "}
            {t("This refund reduces spending and credits the selected card. Your income stays the same.")}
          </p>
        )}
        {(row.receiptCount ?? 1) > 1 && (
          <p className="mt-1">{t("{count} matching receipts. Saving or dismissing clears them together.", { count: row.receiptCount ?? 1 })}</p>
        )}
        {row.roundUp != null && (
          <p className="mt-1">
            {t("This debit includes {purchase} for the purchase and {savings} saved in Roundbox.", {
              purchase: formatCurrency(row.amount - row.roundUp, "IRR"),
              savings: formatCurrency(row.roundUp, "IRR"),
            })}
          </p>
        )}
        {row.assumedRial && <p className="mt-1">{t("No unit in this message. We assumed rials. Check the amount before saving.")}</p>}
        {!amount && (
          <p className="mt-1">{t("The message shows {amount}. Enter the amount in {currency}.", { amount: formatCurrency(row.amount, "IRR"), currency: settings?.currency ?? "USD" })}</p>
        )}
      </div>
      {income ? <ReviewIncome {...props} amount={amount} /> : <ReviewExpense {...props} amount={amount} />}
    </>
  );
}

function ReviewExpense({ row, onDone, amount, history, purchases, ...fields }: ReviewProps & { amount?: number }) {
  const { t } = useI18n();
  const refund = row.detail === "refund";
  const { form, setField, handleDateChange, handleSubmit, isSubmitting, link } = useExpenseForm({
    refund, purchases, cards: fields.activeCards, receiptKeys: row.receiptKeys,
    prefill: {
      amount, cardId: matchCard(row, fields.activeCards), title: row.detail === "partialRepayment" ? t("Partial loan repayment")
        : row.detail === "installment" ? t("Loan installment") : row.title, date: row.date,
      category: refund ? [t("Refund")] : undefined,
    },
    onSuccess: () => onDone([row.id]),
  });
  return (
    <>
      {!form.category.length && <Suggestion history={history} label={form.title}
        onPick={value => setField("category", value)} />}
      <ExpenseFormFields {...fields} review link={link} form={form} setField={setField}
        onDateChange={handleDateChange} onSubmit={handleSubmit}
        isSubmitting={isSubmitting} submitLabel={refund ? t("Save refund") : t("Save expense")} />
      <Dismiss disabled={isSubmitting} onClick={() => onDone([row.id])} />
    </>
  );
}

function ReviewIncome({ row, onDone, amount, history, ...fields }: ReviewProps & { amount?: number }) {
  const { t } = useI18n();
  const { form, setField, handleDateChange, handleSubmit, isSubmitting } = useIncomeForm({
    prefill: { amount, cardId: matchCard(row, fields.activeCards), source: row.title, date: row.date },
    onSuccess: () => onDone([row.id]),
  });
  return (
    <>
      {!form.category.length && <Suggestion history={history} label={form.source}
        onPick={value => setField("category", value)} />}
      <IncomeFormFields {...fields} review form={form} setField={setField}
        onDateChange={handleDateChange} onSubmit={handleSubmit}
        isSubmitting={isSubmitting} submitLabel={t("Save income")} />
      <Dismiss disabled={isSubmitting} onClick={() => onDone([row.id])} />
    </>
  );
}

function Suggestion({ history, label, onPick }: Pick<ReviewFields, "history"> & {
  label: string; onPick: (categories: string[]) => void;
}) {
  const { t } = useI18n();
  const categories = useMemo(() => suggestCategories(history, label), [history, label]);
  if (!categories.length) return null;
  return (
    <button type="button" onClick={() => onPick(categories)}
      className="mb-4 min-h-11 w-full rounded-field bg-surface-hover px-3 py-2 text-start text-sm text-ink-secondary">
      {t("Last used ·")} <span className="font-medium text-ink-primary">{categories.join(", ")}
    </span>
    </button>
  );
}

function Dismiss({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  const { t } = useI18n();
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      className="mt-2 min-h-11 w-full text-sm font-medium text-ink-secondary">
      {t("Dismiss without saving")}
    </button>
  );
}

function ReviewTransfer({ row, transfer, activeCards, onDone, onSeparate }: {
  activeCards: ReviewFields["activeCards"]; row: BankRow;
  transfer?: Transfer; onDone: ReviewProps["onDone"]; onSeparate: () => void;
}) {
  const { formatCurrency, formatDate, formatTime, language, t } = useI18n();
  const { token } = useAuth();
  const { settings } = useSettings();
  const [saving, setSaving] = useState(false);
  const income = row.kind === "income";
  const debit = transfer?.debit ?? (income ? undefined : row);
  const credit = transfer?.credit ?? (income ? row : undefined);
  const pol = debit?.detail === "pol" || credit?.detail === "pol";
  const [fromId, setFromId] = useState(() => debit ? matchCard(debit, activeCards) : "");
  const [toId, setToId] = useState(() => credit ? matchCard(credit, activeCards) : "");
  const [otherAmount, setOtherAmount] = useState("");
  const gross = Math.round((debit?.amount ?? Number(otherAmount)) * 10);
  const net = Math.round((credit?.amount ?? Number(otherAmount)) * 10);
  const valid = Number.isSafeInteger(gross) && Number.isSafeInteger(net) && net > 0 &&
    gross >= net && (!!transfer || /^\d+(?:\.\d)?$/.test(otherAmount));
  const fee = valid ? (gross - net) / 10 : 0;
  const from = activeCards.find(card => card._id === fromId);
  const to = activeCards.find(card => card._id === toId);
  const sameCard = !!from && from._id === to?._id;
  const save = async () => {
    if (saving || !valid || !from || !to || sameCard) return;
    setSaving(true);
    try {
      await recordCardTransfer({
        fromCard: from._id, fromCardName: from.name, toCard: to._id, toCardName: to.name,
        token, amount: net / 10, date: debit?.date ?? row.date, fee,
      });
      onDone(transfer ? [transfer.debit.id, transfer.credit.id] : [row.id]);
      toast.success(fee ? t("Transfer and fee saved on this device.") : t("Transfer saved on this device."));
    } catch {
      toast.error(t("Could not record the transfer. Please try again."));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="space-y-4 text-ink-primary">
      <div className="flex items-center gap-2 text-sm text-ink-secondary">
        <ArrowDownUp size={18} /> {pol ? t("Possible POL transfer") : t("Possible transfer between your cards")}
      </div>
      {transfer ? <p className="text-2xl font-medium">{formatCurrency(transfer.credit.amount, "IRR")}</p> : (
        <p className="text-sm text-ink-secondary">
          {t("No unique matching message. Enter the other amount only for a transfer between your own cards. Saving clears just this suggestion.")}
        </p>
      )}
      {[debit, credit].map((side, index) => (
        <div key={index} className="rounded-xl border border-border-subtle bg-surface-app p-3">
          <p className="flex justify-between gap-2 font-medium">
            {index === 0 ? t("From") : t("To")} {side && (pol ? bankLabel(side, language) : index === 0 ? from?.name : to?.name)}
            {side && (fee > 0 || !transfer) && <span className="tabular-nums">{formatCurrency(side.amount, "IRR")}</span>}
          </p>
          {side && <p className="mt-1 text-xs text-ink-secondary">
            {!pol && bankLabel(side, language) + " · "}{formatDate(side.date, settings?.calendar ?? "gregorian")} · {formatTime(side.date)}
          </p>}
          {pol && (
            <div className="mt-2">
              <CardSelect label={index === 0 ? t("From card") : t("To card")} cards={activeCards}
                value={index === 0 ? fromId : toId} onChange={index === 0 ? setFromId : setToId} />
            </div>
          )}
          {!side && <>
            <div className="flex items-center justify-between text-sm">
              <label htmlFor="transfer-amount">{income ? t("Total debited including fee") : t("Amount received")}</label>
              <button type="button" className="min-h-11 font-medium text-ink-link"
                onClick={() => setOtherAmount(String(row.amount))}>{t("No fee")}</button>
            </div>
            <CurrencyInput id="transfer-amount" value={otherAmount} onChangeValue={setOtherAmount} />
          </>}
        </div>
      ))}
      {sameCard && <p role="alert" className="text-sm text-danger-text">{t("Choose two different cards.")}</p>}
      {!transfer && otherAmount && !valid && (
        <p role="alert" className="text-sm text-danger-text">
          {t("Use a positive amount with at most one decimal place. The credit cannot exceed the debit.")}
        </p>
      )}
      {fee > 0 ? (
        <div className="text-sm leading-6 text-ink-secondary">
          <p className="font-medium text-ink-primary">{t("Possible fee ·")} {formatCurrency(fee, "IRR")}</p>
          {t("Confirm to record only the difference as an expense under Bank fees on the sending card.")}
        </div>
      ) : transfer && (
        <p className="text-sm leading-6 text-ink-secondary">
          {t("Recording this transfer clears both suggestions and leaves your income and expense totals unchanged.")}
        </p>
      )}
      <Button type="button" className="w-full" size="medium" loading={saving}
        disabled={saving || !valid || !from || !to || sameCard} onClick={save}>
        {fee > 0 ? t("Record transfer and fee") : t("Record transfer")}
      </Button>
      <Button type="button" className="w-full" variant="secondary" size="medium" disabled={saving} onClick={onSeparate}>
        {income ? t("Review as income") : t("Review as expense")}
      </Button>
    </div>
  );
}
