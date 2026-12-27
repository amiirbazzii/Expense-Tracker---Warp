"use client";

import { format } from "date-fns";
import { PencilLine, Tag, User, Settings2 } from "lucide-react";
import { SmartSelectInput } from "@/components/SmartSelectInput";
import { CustomDatePicker } from "@/components/CustomDatePicker";
import { CurrencyInput } from "@/components/CurrencyInput";
import { Button } from "@/components/Button";
import InputContainer from "@/components/InputContainer";
import { PurchasePicker, type RefundLink } from "./PurchasePicker";
import { CardSelect } from "@/components/add/CardSelect";

interface ExpenseFormFieldsProps {
  form: {
    amount: string;
    title: string;
    category: string[];
    for: string[];
    date: Date;
    cardId: string;
  };
  setField: (key: string, value: unknown) => void;
  onDateChange: (dateString: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  isSubmitting: boolean;
  activeCards: { _id: string; name: string }[];
  catSuggestions: (query: string) => Promise<string[]>;
  createCategory: (name: string) => Promise<void>;
  forSuggestions: (query: string) => Promise<string[]>;
  createForValue: (value: string) => Promise<void>;
  submitLabel: string;
  requireCard?: boolean;
  review?: boolean;
  link?: RefundLink;
  onManageCategories?: () => void;
}

export function ExpenseFormFields({
  form,
  setField,
  onDateChange,
  onSubmit,
  isSubmitting,
  activeCards,
  catSuggestions,
  createCategory,
  forSuggestions,
  createForValue,
  submitLabel,
  requireCard = true,
  review = false,
  link,
  onManageCategories,
}: ExpenseFormFieldsProps) {
  return (
    <form onSubmit={onSubmit} className={review ? "space-y-3" : "space-y-4"}>
      <CurrencyInput
        aria-label="Amount"
        value={form.amount}
        onChangeValue={(v) => setField("amount", v)}
        required
      />
      <InputContainer leftIcon={PencilLine}>
        <input
          type="text"
          value={form.title}
          onChange={(e) => setField("title", e.target.value)}
          className={`w-full bg-transparent outline-none placeholder:text-ink-secondary ${form.title ? 'font-medium text-ink-primary' : 'font-normal text-ink-primary'}`}
          aria-label="Title"
          placeholder={review ? "Add a title" : "Lunch, Gas, etc."}
          required
        />
      </InputContainer>
      <CardSelect
        label={link ? "Refund destination card" : undefined}
        value={form.cardId}
        cards={activeCards}
        onChange={(v) => setField("cardId", v)}
      />
      {link && <PurchasePicker link={link} />}
      {!link?.selected && <>
      <SmartSelectInput
        icon={Tag}
        name={review ? "review-category" : "category"}
        suggestOnFocus={review}
        label="Categories *"
        multiple
        value={form.category}
        onChange={(v) => setField("category", v)}
        fetchSuggestions={catSuggestions}
        onCreateNew={createCategory}
        formatNewItem={capitalizeWords}
        placeholder="Select or add categories"
        rightIcon={
          onManageCategories ? (
            <button
              type="button"
              onClick={onManageCategories}
              className="p-1.5 rounded-lg text-ink-tertiary hover:text-ink-primary hover:bg-surface-hover transition-colors"
              aria-label="Manage categories"
            >
              <Settings2 size={16} />
            </button>
          ) : undefined
        }
      />
      <SmartSelectInput
        icon={User}
        name={review ? "review-for" : "for"}
        suggestOnFocus={review}
        label="For (Optional)"
        multiple={false}
        value={form.for}
        onChange={(v) => setField("for", v)}
        fetchSuggestions={forSuggestions}
        onCreateNew={createForValue}
        formatNewItem={capitalizeWords}
        placeholder={review ? "Who is this for?" : "Select or add a person"}
        rightText="Optional"
      />
      </>}
      <CustomDatePicker
        label="Date *"
        value={format(form.date, "yyyy-MM-dd")}
        onChange={onDateChange}
      />
      <Button
        type="submit"
        size="medium"
        disabled={
          isSubmitting || !!link?.problem ||
          form.category.length === 0 ||
          (requireCard && !form.cardId)
        }
        loading={isSubmitting}
        className="w-full"
      >
        {submitLabel}
      </Button>
    </form>
  );
}

const capitalizeWords = (str: string) => {
  return str
    .toLowerCase()
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
};
