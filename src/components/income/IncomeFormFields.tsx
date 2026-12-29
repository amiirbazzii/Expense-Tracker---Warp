"use client";

import { useI18n } from "@/i18n/useI18n";
import { format } from "date-fns";
import { Briefcase, Tag, Settings2 } from "lucide-react";
import { SmartSelectInput } from "@/components/SmartSelectInput";
import { CustomDatePicker } from "@/components/CustomDatePicker";
import { CurrencyInput } from "@/components/CurrencyInput";
import { Button } from "@/components/Button";
import InputContainer from "@/components/InputContainer";
import { CardSelect } from "@/components/add/CardSelect";

interface IncomeFormFieldsProps {
  form: {
    amount: string;
    source: string;
    category: string[];
    date: Date;
    cardId: string;
    notes: string;
  };
  setField: (key: string, value: unknown) => void;
  onDateChange: (dateString: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  isSubmitting: boolean;
  activeCards: { _id: string; name: string }[];
  catSuggestions: (query: string) => Promise<string[]>;
  submitLabel: string;
  review?: boolean;
  createCategory?: (name: string) => Promise<void>;
  onManageCategories?: () => void;
}

export function IncomeFormFields({
  form,
  setField,
  onDateChange,
  onSubmit,
  isSubmitting,
  activeCards,
  catSuggestions,
  submitLabel,
  review = false,
  createCategory,
  onManageCategories,
}: IncomeFormFieldsProps) {
  const { t } = useI18n();
  return (
    <form onSubmit={onSubmit} className={review ? "space-y-3" : "space-y-4"}>
      <CurrencyInput
        aria-label={t("Amount")}
        value={form.amount}
        onChangeValue={(v) => setField("amount", v)}
        required
      />
      <InputContainer leftIcon={Briefcase}>
        <input
          type="text"
          aria-label={t("Source")}
          value={form.source}
          onChange={(e) => setField("source", e.target.value)}
          className={`w-full bg-transparent outline-none placeholder:text-ink-secondary ${form.source ? 'font-medium text-ink-primary' : 'font-normal text-ink-primary'}`}
          placeholder={review ? t("Add a source") : t("Salary, Freelance, etc.")}
          required
        />
      </InputContainer>
      <CardSelect
        value={form.cardId}
        cards={activeCards}
        onChange={(v) => setField("cardId", v)}
      />
      <SmartSelectInput
        icon={Tag}
        name={review ? "review-category" : "category"}
        suggestOnFocus={review}
        onCreateNew={createCategory}
        label={t("Category *")}
        multiple={false}
        value={form.category}
        onChange={(v) => setField("category", v)}
        fetchSuggestions={catSuggestions}
        placeholder={t("Select or add a category")}
        rightIcon={
          onManageCategories ? (
            <button
              type="button"
              onClick={onManageCategories}
              className="p-1.5 rounded-lg text-ink-tertiary hover:text-ink-primary hover:bg-surface-hover transition-colors"
              aria-label={t("Manage categories")}
            >
              <Settings2 size={16} />
            </button>
          ) : undefined
        }
      />
      <CustomDatePicker
        label={t("Date *")}
        value={format(form.date, "yyyy-MM-dd")}
        onChange={onDateChange}
      />
      <div className="rounded-field border border-border-default bg-surface-field focus-within:shadow-focus-field transition-shadow">
        <div className="px-4 py-3">
          <textarea
            value={form.notes}
            onChange={(e) => setField("notes", e.target.value)}
            className={`w-full bg-transparent outline-none placeholder:text-ink-secondary resize-none ${review ? "min-h-10" : "min-h-[88px]"} text-sm ${form.notes ? "font-medium text-ink-primary" : "font-normal text-ink-primary"}`}
            placeholder={t("Notes (Optional)")}
          />
        </div>
      </div>
      <Button
        type="submit"
        size="medium"
        disabled={isSubmitting || form.category.length === 0 || !form.cardId}
        loading={isSubmitting}
        className="w-full"
      >
        {submitLabel}
      </Button>
    </form>
  );
}
