import { reportExpenses } from "@/lib/refunds";
import { useMemo } from "react";
import { useLocalData } from "@/hooks/useLocalData";
import { inRange, type DateRange } from "../filters";

export function useDashboardData(selectedCardId: string | null, range: DateRange) {
  const { expenses: ledger, income, cards, isLoading } = useLocalData();
  const expenses = useMemo(() => reportExpenses(ledger), [ledger]);

  // Keep all periods for the selected card available to the sheet, even when
  // the current period is empty. Only the report uses the applied range.
  const cardExpenses = useMemo(
    () => (selectedCardId ? expenses.filter((row) => row.cardId === selectedCardId) : expenses),
    [expenses, selectedCardId],
  );
  const cardIncome = useMemo(
    () => (selectedCardId ? income.filter((row) => row.cardId === selectedCardId) : income),
    [income, selectedCardId],
  );

  return {
    cards,
    isLoading,
    cardExpenses,
    cardIncome,
    expenses: useMemo(
      () => cardExpenses.filter((row) => inRange(row, range)),
      [cardExpenses, range],
    ),
    income: useMemo(() => cardIncome.filter((row) => inRange(row, range)), [cardIncome, range]),
  };
}
