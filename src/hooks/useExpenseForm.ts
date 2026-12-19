import { useState } from "react";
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
}

interface UseExpenseFormOptions {
  existingExpense?: ExpenseDoc;
  expenseId?: string;
  onSuccess?: () => void;
}

function fromRecord(e?: ExpenseDoc): ExpenseFormState {
  return {
    amount: e?.amount.toString() ?? "",
    title: e?.title ?? "",
    category: e?.category ?? [],
    for: Array.isArray(e?.for) ? e.for : e?.for ? [e.for] : [],
    cardId: e?.cardId ?? "",
  };
}

export function useExpenseForm(options?: UseExpenseFormOptions) {
  const existing = options?.existingExpense;
  const { form, setField, handleDateChange, resetForm, getTimestamp } = useTransactionDraft(
    options?.expenseId,
    fromRecord(existing),
    existing?.date,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!form.amount || !form.title || form.category.length === 0) {
      toast.error("Please enter the amount, title, and category.");
      return;
    }

    if (!options?.expenseId && !form.cardId) {
      toast.error("Please select the card used for this expense.");
      return;
    }

    const { valid, amount, error } = validateAmount(form.amount);
    if (!valid) {
      toast.error(error);
      return;
    }

    if (options?.expenseId && !existing) {
      toast.error("Could not find this expense. Please try again.");
      return;
    }
    const date = getTimestamp();
    if (!Number.isFinite(date)) {
      toast.error("Please enter a valid date.");
      return;
    }

    setIsSubmitting(true);

    try {
      if (options?.expenseId) {
        const updated = await localDataStore.updateExpense(options.expenseId, {
          amount,
          title: form.title,
          category: form.category,
          for: form.for,
          date,
          cardId: form.cardId || undefined,
        });
        if (!updated) throw new Error("Could not find this expense.");
        toast.success("Your expense has been updated.");
        options.onSuccess?.();
      } else {
        await localDataStore.addExpense({
          amount,
          title: form.title,
          category: form.category,
          for: form.for,
          date,
          cardId: form.cardId,
        });
        toast.success("Your expense has been added.");
        resetForm();
        setField("cardId", form.cardId);
      }
    } catch {
      toast.error(
        options?.expenseId
          ? "Could not update your expense. Please try again."
          : "Could not add your expense. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    form,
    setField,
    handleDateChange,
    handleSubmit,
    resetForm,
    isSubmitting,
  };
}
