"use client";

import { useI18n } from "@/i18n/useI18n";
import React, { useState, useEffect } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { CurrencyInput } from "@/components/CurrencyInput";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import { CustomDatePicker } from "@/components/CustomDatePicker";
import { SmartSelectInput } from "@/components/SmartSelectInput";
import InputContainer from "@/components/InputContainer";
import { Type, CreditCard, Tag, User } from "lucide-react";
import { Loan } from "../types";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { useToday } from "@/hooks/useCalendarMonth";
import { transactionTimestamp } from "@/lib/transactionDates";
import { useLocalData } from "@/hooks/useLocalData";
import { localDataStore } from "@/lib/store";

interface PayInstallmentSheetProps {
  open: boolean;
  onClose: () => void;
  loan: (Loan & { installmentIndex: number }) | null;
  onPaid: () => void;
}

const capitalizeWords = (str: string) =>
  str
    .toLowerCase()
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

export function PayInstallmentSheet({
  open,
  onClose,
  loan,
  onPaid,
}: PayInstallmentSheetProps) {
  const { errorText, t } = useI18n();
  // All reference data comes from the reactive local store — the previous
  // Convex-query fallback stack changed the `cards` identity every time a
  // query resolved, which re-fired the prefill effect and wiped user input.
  const {
    categories: localCats,
    forValues: localForVals,
    cards: localCards,
  } = useLocalData();

  const cards = (localCards || [])
    .filter((c) => !c.isArchived)
    .map((c) => ({ _id: c.cardId, name: c.cardName }));

  const categories = localCats;
  const forValues = localForVals;

  // Form state
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [cardId, setCardId] = useState("");
  const [category, setCategory] = useState<string[]>([]);
  const [paidFor, setPaidFor] = useState<string[]>([]);
  const today = useToday();
  const [date, setDate] = useState<Date>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Pre-fill ONLY when the sheet opens (or opens for a different loan).
  // Scoping to [open, loan?._id] is deliberate: with `loan`/`cards` in the
  // deps, every background store refresh re-ran this and wiped whatever the
  // user was typing mid-edit.
  const loanId = loan?._id;
  useEffect(() => {
    if (!open || !loan) return;
    setAmount(String(loan.installmentAmount));
    setTitle(loan.name);
    setCategory([t("Installment")]);
    setDate(undefined);
    setPaidFor([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, loanId]);

  // Card auto-select, isolated from the prefill: it only ever fills an EMPTY
  // selection, so it can safely react to cards loading in without touching
  // anything the user chose.
  useEffect(() => {
    if (open && !cardId && cards.length > 0) {
      setCardId(cards[0]._id);
    }
  }, [open, cardId, cards]);

  const fetchCategorySuggestions = async (query: string) => {
    if (!categories) return [];
    return (categories as any[])
      .filter((c: any) => c.name.toLowerCase().includes(query.toLowerCase()))
      .map((c: any) => c.name);
  };

  const handleCreateCategory = async (name: string) => {
    try {
      await localDataStore.addCategory(name);
    } catch {
      toast.error(t("Failed to create category."));
    }
  };

  const fetchForSuggestions = async (query: string) => {
    if (!forValues) return [];
    return (forValues as any[])
      .filter((f: any) => f.value.toLowerCase().includes(query.toLowerCase()))
      .map((f: any) => f.value);
  };

  const handleCreateForValue = async (value: string) => {
    try {
      await localDataStore.addForValue(value);
    } catch {
      toast.error(t("Failed to add 'for' value."));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Re-entrancy guard: `disabled={isSubmitting}` only takes effect after a
    // re-render, so a double-tap (or tap + Enter) used to run this twice and
    // charge two months.
    if (isSubmitting) return;
    if (!loan) return;

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      toast.error(t("Please enter a valid amount."));
      return;
    }
    if (!cardId) {
      toast.error(t("Please select a card."));
      return;
    }
    if (category.length === 0) {
      toast.error(t("Please select a category."));
      return;
    }

    setIsSubmitting(true);
    try {
      // Single consolidated payment path. It re-reads the loan from the
      // store (never this component's frozen prop), stamps the exact
      // installment index being paid, and enqueues one idempotent mutation.
      const paid = await localDataStore.payInstallment(loan._id, {
        amount: parsedAmount,
        title: title || loan.name,
        category,
        for: paidFor,
        date: transactionTimestamp(date),
        cardId: cardId || undefined,
      }, loan.installmentIndex);

      if (!paid) {
        toast.error(
          t("This month's installment can't be paid yet — pay earlier months first."),
        );
        onClose();
        return;
      }

      toast.success(t("Installment paid successfully!"));
      onPaid();
      onClose();
    } catch (err: any) {
      console.error("Failed to pay installment:", err);
      toast.error(errorText(err?.message, t("Failed to pay installment.")));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={t("Pay Installment")}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <CurrencyInput value={amount} onChangeValue={setAmount} required />

        <Input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("Name")}
          icon={Type}
          required
        />

        <InputContainer
          leftIcon={CreditCard}
          rightAdornment={
            <svg
              className="size-5 text-ink-secondary"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                d="M6 9l6 6 6-6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          }
        >
          <select
            value={cardId}
            onChange={(e) => setCardId(e.target.value)}
            className="w-full bg-transparent outline-none text-ink-primary placeholder:text-ink-tertiary py-1 px-0 appearance-none font-normal"
            required
          >
            <option value="" className="bg-surface-raised text-ink-primary">{t("Select card")}</option>
            {cards?.map((card) => (
              <option key={card._id} value={card._id} className="bg-surface-raised text-ink-primary">
                {card.name}
              </option>
            ))}
          </select>
        </InputContainer>

        <SmartSelectInput
          icon={Tag}
          name="category"
          label={t("Category *")}
          multiple
          value={category}
          onChange={setCategory}
          fetchSuggestions={fetchCategorySuggestions}
          onCreateNew={handleCreateCategory}
          formatNewItem={capitalizeWords}
          placeholder={t("Choose category")}
        />

        <SmartSelectInput
          icon={User}
          name="for"
          label={t("Paid For (Optional)")}
          multiple={false}
          value={paidFor}
          onChange={setPaidFor}
          fetchSuggestions={fetchForSuggestions}
          onCreateNew={handleCreateForValue}
          formatNewItem={capitalizeWords}
          placeholder={t("Who is this for")}
          rightText={t("Optional")}
        />

        <CustomDatePicker
          label={t("Date *")}
          value={format(date ?? today, "yyyy-MM-dd")}
          onChange={(day) => setDate(parseISO(day))}
        />

        <Button
          type="submit"
          className="w-full"
          disabled={isSubmitting || category.length === 0 || !cardId}
          loading={isSubmitting}
        >
          {t("Pay Installment")}
        </Button>
      </form>
    </BottomSheet>
  );
}
