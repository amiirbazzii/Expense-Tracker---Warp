"use client";

import { useI18n } from "@/i18n/useI18n";
import { useMemo, useCallback } from "react";
import { toast } from "sonner";
import { useLocalData } from "@/hooks/useLocalData";
import { localDataStore } from "@/lib/store";

// Both the Add page and notification reviews use the same offline choices.
export function useTransactionOptions() {
  const { t } = useI18n();
  const { isLoading, categories, forValues, cards: localCards, expenses: localExpenses, income: localIncome } =
    useLocalData();

  const cards = useMemo(() => localCards.map(c => ({
    _id: c.cardId,
    name: c.cardName,
    isArchived: c.isArchived,
  })), [localCards]);

  const incomeCategories = useMemo(
    () => [...new Set([
      ...categories.filter(c => c.type === "income").map(c => c.name),
      ...localIncome.map(i => i.category),
    ].filter(name => name && name !== "Card Transfer"))],
    [categories, localIncome],
  );

  const activeCards = useMemo(() => cards.filter(c => !c.isArchived), [cards]);

  const catSuggestions = useCallback(
    async (q: string) =>
      categories
        ?.filter((c) => c.type !== "income" && c.name !== "Card Transfer" && c.name.toLowerCase().includes(q.toLowerCase()))
        .map((c) => c.name) ?? [],
    [categories],
  );

  const createCategory = useCallback(async (name: string) => {
    try {
      await localDataStore.addCategory(name);
    } catch (e) {
      toast.error(t("Failed to create category."));
      console.error(e);
    }
  }, [t]);

  const createIncomeCategory = useCallback(async (name: string) => {
    try {
      await localDataStore.addCategory(name, "income");
    } catch (e) {
      toast.error(t("Failed to create income category."));
      console.error(e);
    }
  }, [t]);

  const forSuggestions = useCallback(
    async (q: string) =>
      forValues
        ?.filter((f) => f.value.toLowerCase().includes(q.toLowerCase()))
        .map((f) => f.value) ?? [],
    [forValues],
  );

  const createForValue = useCallback(async (value: string) => {
    try {
      await localDataStore.addForValue(value);
    } catch (e) {
      toast.error(t("Failed to add 'for' value."));
      console.error(e);
    }
  }, [t]);

  const incomeCatSuggestions = useCallback(
    async (q: string) =>
      incomeCategories.filter((c) => c.toLowerCase().includes(q.toLowerCase())),
    [incomeCategories],
  );

  return {
    isLoading, cards, activeCards, localExpenses, localIncome,
    catSuggestions, createCategory, incomeCatSuggestions, createIncomeCategory,
    forSuggestions, createForValue,
  };
}
