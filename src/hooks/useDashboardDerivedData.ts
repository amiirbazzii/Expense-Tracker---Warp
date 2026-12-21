"use client";

import { useMemo } from "react";
import { filterRows, type DashboardFilters, type Mode } from "@/features/dashboard/filters";
import { getDateKey, type ExpenseLike, type IncomeLike } from "@/utils/dashboard";

export function useDashboardDerivedData<E extends ExpenseLike, I extends IncomeLike>(
  mode: Mode,
  expenses: E[],
  income: I[],
  filtersByMode: Record<Mode, DashboardFilters>,
) {
  const { filteredExpenses, filteredIncome, totalExpenses, totalIncome } = useMemo(() => {
    const filteredExpenses = filterRows(expenses, filtersByMode.expenses);
    const filteredIncome = filterRows(income, filtersByMode.income);
    return {
      filteredExpenses,
      filteredIncome,
      totalExpenses: filteredExpenses.reduce((sum, row) => sum + row.amount, 0),
      totalIncome: filteredIncome.reduce((sum, row) => sum + row.amount, 0),
    };
  }, [expenses, income, filtersByMode]);

  const { categories } = filtersByMode[mode];
  return useMemo(() => {
    const categoryTotals: Record<string, number> = Object.create(null);
    const dailyTotals: Record<string, number> = Object.create(null);
    const list = mode === "expenses" ? filteredExpenses : filteredIncome;

    for (const row of list) {
      const day = getDateKey(row.date);
      dailyTotals[day] = (dailyTotals[day] ?? 0) + row.amount;
      const names = Array.isArray(row.category) ? row.category : [row.category];
      for (const name of new Set(names)) {
        if (categories.length && !categories.includes(name)) continue;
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
  }, [mode, filteredExpenses, filteredIncome, totalExpenses, totalIncome, categories]);
}
