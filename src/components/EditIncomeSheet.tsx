"use client";

import { useI18n } from "@/i18n/useI18n";
import { BottomSheet } from "@/components/BottomSheet";
import { IncomeFormFields } from "@/components/income/IncomeFormFields";
import { useIncomeForm } from "@/hooks/useIncomeForm";
import { useLocalData } from "@/hooks/useLocalData";
import type { Id } from "../../convex/_generated/dataModel";

interface EditIncomeSheetProps {
  incomeId: Id<"income"> | null;
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function EditIncomeSheet({ incomeId, open, onClose, onSuccess }: EditIncomeSheetProps) {
  const { t } = useI18n();
  return (
    <BottomSheet open={open} onClose={onClose} title={t("Edit Income")}>
      {incomeId && (
        <IncomeEditor
          key={incomeId}
          id={incomeId}
          onSaved={() => {
            onSuccess?.();
            onClose();
          }}
        />
      )}
    </BottomSheet>
  );
}

function IncomeEditor({ id, onSaved }: { id: string; onSaved: () => void }) {
  const { t } = useI18n();
  const { income, cards } = useLocalData();
  const record = income.find((row) => row._id === id);
  const { form, setField, handleDateChange, handleSubmit, isSubmitting } = useIncomeForm({
    existingIncome: record,
    incomeId: id,
    onSuccess: onSaved,
  });

  const fetchCategorySuggestions = async (query: string) =>
    Array.from(new Set(income.map((row) => row.category))).filter(
      (name) => name && name.toLowerCase().includes(query.toLowerCase()),
    );

  return (
    <IncomeFormFields
      form={form}
      setField={setField}
      onDateChange={handleDateChange}
      onSubmit={handleSubmit}
      isSubmitting={isSubmitting}
      activeCards={cards.map((card) => ({ _id: card.cardId, name: card.cardName }))}
      catSuggestions={fetchCategorySuggestions}
      submitLabel={t("Update Income")}
    />
  );
}
