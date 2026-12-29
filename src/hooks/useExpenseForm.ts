import { useI18n } from "@/i18n/useI18n";
import { purchaseOptions, rankPurchases, RefundError } from "@/lib/refunds";
import { remaining } from "../../convex/refundRules";
import { useMemo, useState } from "react";
import { useTransactionDraft } from "./useTransactionDraft";
import { toast } from "sonner";
import { localDataStore } from "@/lib/store";
import { validateAmount } from "@/lib/validation";
import type { ExpenseDoc } from "@/lib/store";

interface ExpenseFormState {
  amount: string;
  title: string;
  category: string[];
  for: string[];
  cardId: string;
  originalExpenseId?: string;
}

interface UseExpenseFormOptions {
  existingExpense?: ExpenseDoc;
  expenseId?: string;
  refund?: boolean;
  purchases?: ExpenseDoc[];
  cards?: { _id: string; name: string }[];
  receiptKeys?: string[];
  prefill?: Partial<Pick<ExpenseDoc, "amount" | "title" | "date" | "cardId" | "category">>;
  onSuccess?: () => void;
}

function fromRecord(e?: Partial<ExpenseDoc>): ExpenseFormState {
  return {
    amount: e?.amount == null ? "" : String(Math.abs(e.amount)),
    title: e?.title ?? "",
    category: e?.category ?? [],
    for: Array.isArray(e?.for) ? e.for : e?.for ? [e.for] : [],
    cardId: e?.cardId ?? "",
    originalExpenseId: e?.originalExpenseId,
  };
}

export function useExpenseForm(options?: UseExpenseFormOptions) {
  const { errorText, t } = useI18n();
  const existing = options?.expenseId ? options.existingExpense : options?.prefill;
  const refund = options?.expenseId ? (existing?.amount ?? 0) < 0 : !!options?.refund;
  const { form, setField, handleDateChange, resetForm, getTimestamp } = useTransactionDraft(
    options?.expenseId,
    fromRecord(existing),
    existing?.date,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const purchases = options?.purchases;
  const cards = options?.cards;
  const editing = options?.expenseId;
  const keys = options?.receiptKeys ?? options?.existingExpense?.receiptKeys;
  const choices = useMemo(() => refund && purchases
    ? purchaseOptions(purchases, cards ?? [], editing) : undefined, [refund, purchases, cards, editing]);
  const date = form.date.getTime();
  const amount = Number(form.amount) || 0;
  const { title, cardId } = form;
  const ranked = useMemo(() => choices && rankPurchases(choices, {
    amount, date, title, cardId, receiptKeys: keys,
  }), [choices, amount, date, title, cardId, keys]);
  // Never silently change the selected purchase while the user types or syncs.
  const [suggested] = useState(() => editing ? undefined : ranked?.suggested);
  const id = form.originalExpenseId ?? (editing ? undefined : suggested);
  const selected = id ? choices?.get(id) : undefined;
  const problem = id && (!selected ? t("Purchase unavailable. Choose another purchase or unlink.")
    : selected.row.date > date ? t("The refund date must be on or after the purchase.")
    : remaining(selected.available, amount) < 0 ? t("Amount exceeds the remaining purchase amount.") : undefined);
  const link = choices && ranked && {
    choices, best: ranked.best, id, selected, problem, amount, date,
    select: (value: string) => setField("originalExpenseId", value),
  };
  const effectiveForm = selected ? { ...form, category: selected.row.category, for: selected.row.for } : form;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (isSubmitting) return;
    if (problem) { toast.error(problem); return; }
    if (!form.amount || !form.title.trim() || effectiveForm.category.length === 0) {
      toast.error(t("Please enter the amount, title, and category."));
      return;
    }

    if ((refund || !options?.expenseId) && !form.cardId) {
      toast.error(refund ? t("Select the card that received the refund.") : t("Please select the card used for this expense."));
      return;
    }
    if (refund && effectiveForm.category.includes("Card Transfer")) {
      toast.error(t("Choose an expense category for this refund."));
      return;
    }

    const { valid, amount, error } = validateAmount(form.amount);
    if (!valid || !Number.isFinite(amount)) {
      toast.error(errorText(error, t("Please enter a valid amount.")));
      return;
    }

    if (options?.expenseId && !existing) {
      toast.error(t("Could not find this expense. Please try again."));
      return;
    }
    const date = getTimestamp();
    if (!Number.isFinite(date)) {
      toast.error(t("Please enter a valid date."));
      return;
    }

    setIsSubmitting(true);

    try {
      const data = {
        amount,
        ...(refund ? { refund: true as const } : {}),
        ...(refund && (id || options?.existingExpense?.originalExpenseId) ? { originalExpenseId: id || undefined } : {}),
        ...(keys?.length ? { receiptKeys: keys } : {}),
        title: form.title,
        category: effectiveForm.category,
        for: effectiveForm.for,
        date,
        cardId: form.cardId || undefined,
      };
      if (options?.expenseId) {
        const updated = await localDataStore.updateExpense(options.expenseId, data);
        if (!updated) throw new Error(t("Could not find this expense."));
        toast.success(refund ? t("Refund updated.") : t("Your expense has been updated."));
        options.onSuccess?.();
      } else {
        await localDataStore.addExpense(data);
        toast.success(refund ? t("Refund saved.") : t("Your expense has been added."));
        resetForm();
        setField("cardId", form.cardId);
        options?.onSuccess?.();
      }
    } catch (error) {
      if (error instanceof RefundError) { toast.error(errorText(error.message)); return; }
      toast.error(
        refund ? t("Could not save this refund. Please try again.") : options?.expenseId
          ? t("Could not update your expense. Please try again.")
          : t("Could not add your expense. Please try again."),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    refund,
    link,
    form: effectiveForm,
    setField,
    handleDateChange,
    handleSubmit,
    resetForm,
    isSubmitting,
  };
}
