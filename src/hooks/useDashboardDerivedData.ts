"use client";

import { useMemo } from "react";
import { filterRows, type DashboardFilters, type Mode } from "@/features/dashboard/filters";
import { getDateKey, type ExpenseLike, type IncomeLike } from "@/utils/dashboard";

export function useDashboardDerivedData<E extends ExpenseLike, I extends IncomeLike>(
  mode: Mode,
  expenses: E[],
  income: I[],
  filters: DashboardFilters,
) {
  return useMemo(() => {
    // The inactive tab displays the total it will have when selected.
    const shared = { ...filters, categories: [], forValues: undefined };
    const filteredExpenses = filterRows(expenses, mode === "expenses" ? filters : shared);
    const filteredIncome = filterRows(income, mode === "income" ? filters : shared);
    const totalExpenses = filteredExpenses.reduce((sum, row) => sum + row.amount, 0);
    const totalIncome = filteredIncome.reduce((sum, row) => sum + row.amount, 0);
    const categoryTotals: Record<string, number> = Object.create(null);
    const dailyTotals: Record<string, number> = Object.create(null);
    const list = mode === "expenses" ? filteredExpenses : filteredIncome;

    for (const row of list) {
      const day = getDateKey(row.date);
      dailyTotals[day] = (dailyTotals[day] ?? 0) + row.amount;
      const names = Array.isArray(row.category) ? row.category : [row.category];
      for (const name of new Set(names)) {
        if (filters.categories.length && !filters.categories.includes(name)) continue;
        categoryTotals[name] = (categoryTotals[name] ?? 0) + row.amount;
      }
    }

    return {
      totalExpenses,
      totalIncome,
      categoryTotalsForMode: categoryTotals,
      dailyTotalsForMode: dailyTotals,
      totalForMode: mode === "expenses" ? totalExpenses : totalIncome,
      filteredExpensesForMode: mode === "expenses" ? filteredExpenses : [],
      filteredIncomeForMode: mode === "income" ? filteredIncome : [],
    };
  }, [mode, expenses, income, filters]);
}
