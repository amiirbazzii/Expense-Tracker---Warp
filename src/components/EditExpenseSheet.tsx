"use client";

import { useI18n } from "@/i18n/useI18n";
import { useMemo } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { ExpenseFormFields } from "@/components/expenses/ExpenseFormFields";
import { useExpenseForm } from "@/hooks/useExpenseForm";
import { useLocalData } from "@/hooks/useLocalData";
import type { Id } from "../../convex/_generated/dataModel";
import { toast } from "sonner";
import { localDataStore } from "@/lib/store";

interface EditExpenseSheetProps {
  expenseId: Id<"expenses"> | null;
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function EditExpenseSheet({ expenseId, open, onClose, onSuccess }: EditExpenseSheetProps) {
  const { t } = useI18n();
  return (
    <BottomSheet open={open} onClose={onClose} title={t("Edit Expense")}>
      {expenseId && (
        <ExpenseEditor
          key={expenseId}
          id={expenseId}
          onSaved={() => {
            onSuccess?.();
            onClose();
          }}
        />
      )}
    </BottomSheet>
  );
}

function ExpenseEditor({ id, onSaved }: { id: string; onSaved: () => void }) {
  const { t } = useI18n();
  const { expenses, categories, forValues, cards } = useLocalData();
  const record = expenses.find((row) => row._id === id);
  const cardOptions = useMemo(() => cards.map(card => ({ _id: card.cardId, name: card.cardName })), [cards]);
  const { form, setField, handleDateChange, handleSubmit, isSubmitting, refund, link } = useExpenseForm({
    existingExpense: record, purchases: expenses, cards: cardOptions,
    expenseId: id,
    onSuccess: onSaved,
  });

  const fetchCategorySuggestions = async (query: string): Promise<string[]> => {
    if (!categories) return [];
    return categories
      .filter((cat) => cat.name.toLowerCase().includes(query.toLowerCase()))
      .map((cat) => cat.name);
  };

  const fetchForSuggestions = async (query: string): Promise<string[]> => {
    if (!forValues) return [];
    return forValues
      .filter((f) => f.value.toLowerCase().includes(query.toLowerCase()))
      .map((f) => f.value);
  };

  const handleCreateCategory = async (name: string): Promise<void> => {
    try {
      await localDataStore.addCategory(name);
      toast.success(t('The category "{name}" has been created.', { name }));
    } catch (error) {
      toast.error(t("There was an error creating the category."));
      console.error(error);
    }
  };

  const handleCreateForValue = async (value: string): Promise<void> => {
    try {
      await localDataStore.addForValue(value);
      toast.success(t('The value "{value}" has been created.', { value }));
    } catch (error) {
      toast.error(t("There was an error creating the value."));
      console.error(error);
    }
  };

  return (
    <ExpenseFormFields
      form={form}
      setField={setField}
      onDateChange={handleDateChange}
      onSubmit={handleSubmit}
      isSubmitting={isSubmitting}
      activeCards={cardOptions}
      link={link}
      catSuggestions={fetchCategorySuggestions}
      createCategory={handleCreateCategory}
      forSuggestions={fetchForSuggestions}
      createForValue={handleCreateForValue}
      submitLabel={refund ? t("Update Refund") : t("Update Expense")}
    />
  );
}
