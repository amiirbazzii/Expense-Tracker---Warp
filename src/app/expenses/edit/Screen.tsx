"use client";

import { useI18n } from "@/i18n/useI18n";
import { Suspense, useMemo, useCallback } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import AppHeader from "@/components/AppHeader";
import { useSearchParams } from "next/navigation";
import { useLocalData } from "@/hooks/useLocalData";
import { useExpenseForm } from "@/hooks/useExpenseForm";
import { ExpenseFormFields } from "@/components/expenses/ExpenseFormFields";
import { localDataStore } from "@/lib/store";

// The record id travels as ?id=… instead of a path segment. A `[id]` segment
// made this the only server-rendered route in the app — unreachable offline —
// even though every byte of its content comes from IndexedDB. As a static
// route it is precached by the app-shell warm-up and works with no network.

function EditExpenseContent() {
  const { t } = useI18n();
  const id = useSearchParams().get("id") ?? undefined;
  const { expenses, categories, forValues, cards: localCards } = useLocalData();

  const expense = useMemo(
    () => expenses?.find((e) => e._id === id),
    [expenses, id],
  );

  const activeCards = useMemo(
    () =>
      (localCards || [])
        .filter((c) => !c.isArchived)
        .map((card) => ({ _id: card.cardId, name: card.cardName })),
    [localCards],
  );

  const catSuggestions = useCallback(
    async (query: string) => {
      if (!categories) return [];
      return categories
        .filter((cat) => cat.name.toLowerCase().includes(query.toLowerCase()))
        .map((cat) => cat.name);
    },
    [categories],
  );

  const forSuggestions = useCallback(
    async (query: string) => {
      if (!forValues) return [];
      return forValues
        .filter((f) => f.value.toLowerCase().includes(query.toLowerCase()))
        .map((f) => f.value);
    },
    [forValues],
  );

  const createCategory = useCallback(async (name: string) => {
    await localDataStore.addCategory(name);
    toast.success(t('The category "{name}" has been created.', { name }));
  }, [t]);

  const createForValue = useCallback(async (value: string) => {
    await localDataStore.addForValue(value);
    toast.success(t(`The value "{value}" has been created for the 'For' field.`, { value }));
  }, [t]);

  const { form, setField, handleDateChange, handleSubmit, isSubmitting, refund, link } =
    useExpenseForm({
      existingExpense: expense, purchases: expenses, cards: activeCards,
      expenseId: id as string,
    });

  return (
    <div className="min-h-screen bg-surface-page">
      <AppHeader title={refund ? t("Edit Refund") : t("Edit Expense")} />

      <div className="max-w-md mx-auto p-4 pt-[92px] pb-20">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-border-subtle bg-surface-app p-4 mb-4"
        >
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-ink-primary">
              {refund ? t("Edit Refund Details") : t("Edit Expense Details")}
            </h2>
            <p className="text-sm text-ink-secondary">
              {t("Update the information below")}
            </p>
          </div>
          <ExpenseFormFields
            form={form}
            setField={setField}
            onDateChange={handleDateChange}
            onSubmit={handleSubmit}
            isSubmitting={isSubmitting}
            activeCards={activeCards}
            link={link}
            catSuggestions={catSuggestions}
            createCategory={createCategory}
            forSuggestions={forSuggestions}
            createForValue={createForValue}
            submitLabel={refund ? t("Update Refund") : t("Update Expense")}
            requireCard={refund}
          />
        </motion.div>
      </div>
    </div>
  );
}

export default function EditExpensePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface-page" />}>
      <EditExpenseContent />
    </Suspense>
  );
}
