import { useI18n } from "@/i18n/useI18n";
import { useState } from "react";
import { useTransactionDraft } from "./useTransactionDraft";
import { toast } from "sonner";
import { localDataStore } from "@/lib/store";
import { validateAmount } from "@/lib/validation";
import type { IncomeDoc } from "@/lib/store";

interface IncomeFormState {
  amount: string;
  source: string;
  category: string[];
  cardId: string;
  notes: string;
}

interface UseIncomeFormOptions {
  existingIncome?: IncomeDoc;
  incomeId?: string;
  prefill?: Partial<Pick<IncomeDoc, "amount" | "source" | "date" | "cardId">>;
  onSuccess?: () => void;
}

function fromRecord(e?: Partial<IncomeDoc>): IncomeFormState {
  return {
    amount: e?.amount?.toString() ?? "",
    source: e?.source ?? "",
    category: e?.category ? [e.category] : [],
    notes: e?.notes ?? "",
    cardId: e?.cardId ?? "",
  };
}

export function useIncomeForm(options?: UseIncomeFormOptions) {
  const { errorText, t } = useI18n();
  const existing = options?.incomeId ? options.existingIncome : options?.prefill;
  const { form, setField, handleDateChange, resetForm, getTimestamp } = useTransactionDraft(
    options?.incomeId,
    fromRecord(existing),
    existing?.date,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (isSubmitting) return;
    if (!form.amount || !form.source.trim() || form.category.length === 0) {
      toast.error(t("Please enter the amount, source, and category."));
      return;
    }

    if (!options?.incomeId && !form.cardId) {
      toast.error(t("Please select the card where you received this income."));
      return;
    }

    const { valid, amount, error } = validateAmount(form.amount);
    if (!valid) {
      toast.error(errorText(error));
      return;
    }

    if (options?.incomeId && !existing) {
      toast.error(t("Could not find this income. Please try again."));
      return;
    }
    const date = getTimestamp();
    if (!Number.isFinite(date)) {
      toast.error(t("Please enter a valid date."));
      return;
    }

    setIsSubmitting(true);

    try {
      if (options?.incomeId) {
        const updated = await localDataStore.updateIncome(options.incomeId, {
          amount,
          source: form.source,
          category: form.category[0],
          date,
          cardId: form.cardId,
          notes: form.notes,
        });
        if (!updated) throw new Error("Could not find this income.");
        toast.success(t("Your income has been updated."));
        options.onSuccess?.();
      } else {
        await localDataStore.addIncome({
          amount,
          source: form.source,
          category: form.category[0],
          date,
          cardId: form.cardId,
          notes: form.notes,
        });
        toast.success(t("Your income has been added."));
        resetForm();
        setField("cardId", form.cardId);
        options?.onSuccess?.();
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? errorText(error.message)
          : options?.incomeId
            ? t("There was an error updating your income. Please try again.")
            : t("There was an error adding your income. Please try again.");
      toast.error(message);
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
