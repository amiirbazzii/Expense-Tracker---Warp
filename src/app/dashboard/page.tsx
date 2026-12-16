"use client";

import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/contexts/SettingsContext";
import { BottomNav } from "@/components/BottomNav";
import AppHeader from "@/components/AppHeader";
import Link from "next/link";
import { ChevronDown, BotMessageSquare } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { DateFilterHeader } from "@/components/DateFilterHeader";
import { CardFilter } from "../../features/dashboard/components/CardFilter";
import { Chip } from "@/components/Chip";
import {
  CategoryBreakdownChart,
  DailySpendingChart,
} from "../../features/dashboard/components/Charts";
import { CategoryList } from "../../features/dashboard/components/CategoryList";
import { ModeTabs } from "@/features/dashboard/components/ModeTabs";
import { TotalBalanceCard } from "@/features/dashboard/components/TotalBalanceCard/TotalBalanceCard";
import DashboardFilterSheet from "@/features/dashboard/components/DashboardFilterSheet";

import { useDashboardData } from "@/features/dashboard/hooks/useDashboardData";
import { useExpenseActions } from "@/features/dashboard/hooks/useExpenseActions";
import { useLoanData } from "@/features/loans/hooks/useLoanData";
import { DashboardLoanSection } from "@/features/loans/components/DashboardLoanSection";
import { useOfflineFirstData } from "@/hooks/useOfflineFirstData";
import { useDashboardFilters } from "@/hooks/useDashboardFilters";
import { useDashboardDerivedData } from "@/hooks/useDashboardDerivedData";
import {
  getIncomeCategoryNames,
  getExpenseCategoryNames,
  getExpenseForValues,
} from "@/utils/dashboard";

import type { Expense } from "@/features/dashboard/types";

export default function DashboardPage() {
  const { token } = useAuth();
  const { settings } = useSettings();
  const router = useRouter();
  const { cards } = useOfflineFirstData();
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [navigating, setNavigating] = useState(false);

  const {
    mode,
    setMode,
    filters,
    filtersOpen,
    setFiltersOpen,
    setFilters,
    dateRangeOverride,
    resetDateFilterIfNeeded,
    hasActiveFilters,
    clearFilters,
  } = useDashboardFilters();

  const { handleEdit } = useExpenseActions();

  const handleEditNavigation = (expense: Expense) => {
    const expenseId = handleEdit(expense);
    if (expenseId) {
      router.push(`/expenses/edit?id=${expenseId}`);
    }
  };

  const {
    currentDate,
    expenses: effExpenses,
    income: effIncome,
    monthlyData: effMonthlyData,
    isLoading: effIsLoading,
    monthName: effMonthName,
    year: effYear,
    goToNextMonth,
    goToPreviousMonth,
  } = useDashboardData(token, selectedCardId, dateRangeOverride);

  const { loans: loanData, isLoading: loanLoading } = useLoanData();

  const loanViewedDate = currentDate
    ? new Date(currentDate.valueOf())
    : new Date(0);

  // All three come from the rows on screen, so every option the filter sheet
  // offers can actually match something in the current month and card.
  const expenseCategoryNames = useMemo(
    () => getExpenseCategoryNames(effExpenses || []),
    [effExpenses],
  );
  const forValueNames = useMemo(
    () => getExpenseForValues(effExpenses || []),
    [effExpenses],
  );
  const incomeCategoryNames = useMemo(
    () => getIncomeCategoryNames(effIncome || []),
    [effIncome],
  );

  useEffect(() => {
    if (navigating && !effIsLoading) {
      setNavigating(false);
    }
  }, [effIsLoading, navigating, setNavigating]);

  const handleNextMonth = () => {
    if (effIsLoading) return;
    resetDateFilterIfNeeded();
    setNavigating(true);
    goToNextMonth();
  };

  const handlePreviousMonth = () => {
    if (effIsLoading) return;
    resetDateFilterIfNeeded();
    setNavigating(true);
    goToPreviousMonth();
  };

  const {
    categoryTotalsForMode,
    dailyTotalsForMode,
    totalForMode,
    filteredExpensesForMode,
    filteredIncomeForMode,
  } = useDashboardDerivedData(mode, effExpenses || [], effIncome || [], filters);

  const cardMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (cards) {
      for (const c of cards) {
        map[c.cardId] = c.cardName;
      }
    }
    return map;
  }, [cards]);

  return (
    <>
      <div className="min-h-screen bg-surface-page">
        <AppHeader right={
          <Link href="/ask-ai" className="flex items-center gap-2 min-h-11 px-2 text-sm font-semibold text-ink-primary">
            <BotMessageSquare size={18} /> Ask AI
          </Link>
        } />

        <div className="max-w-md mx-auto p-4 pt-[92px] pb-20">
          <TotalBalanceCard className="mb-6 rounded-2xl" />

          <motion.div
            animate={{ opacity: 1, y: 0 }}
            className="rounded-xl border border-border-subtle bg-surface-app mb-6 overflow-hidden"
          >
            <div className="px-4 pt-4">
              <DateFilterHeader
                monthName={effMonthName}
                year={effYear}
                onNextMonth={handleNextMonth}
                onPreviousMonth={handlePreviousMonth}
                subtitle="Monthly Summary"
                isMainTitle={true}
                isLoading={effIsLoading || navigating}
              />
            </div>

            <DashboardLoanSection
              loans={loanData}
              isLoading={loanLoading}
              date={loanViewedDate}
            />

            {cards && (
              <CardFilter
                cards={cards}
                selectedCardId={selectedCardId}
                onSelectCard={setSelectedCardId}
                leadingSlot={
                  <Chip
                    onClick={() => setFiltersOpen(true)}
                    leftIcon={<ChevronDown size={16} />}
                  >
                    Filter
                  </Chip>
                }
              />
            )}

            <ModeTabs
              mode={mode}
              totalExpenses={
                mode === "expenses"
                  ? totalForMode
                  : effMonthlyData?.totalExpenses || 0
              }
              totalIncome={
                mode === "income"
                  ? totalForMode
                  : effMonthlyData?.totalIncome || 0
              }
              onChange={setMode}
            />

            {Object.keys(categoryTotalsForMode).length > 0 ? (
              <>
                <CategoryBreakdownChart
                  categoryTotals={categoryTotalsForMode}
                />
                {Object.keys(dailyTotalsForMode).length > 0 && (
                  <DailySpendingChart
                    dailyTotals={dailyTotalsForMode}
                    mode={mode}
                  />
                )}
                <CategoryList
                  categoryTotals={categoryTotalsForMode}
                  expenses={filteredExpensesForMode}
                  income={filteredIncomeForMode}
                  mode={mode}
                  cardMap={cardMap}
                />
              </>
            ) : hasActiveFilters ? (
              // Without this the charts and the category list simply vanished
              // whenever a filter matched nothing, which reads as the screen
              // being broken rather than as an empty result.
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-medium text-ink-primary">
                  No {mode === "income" ? "income" : "expenses"} match these
                  filters
                </p>
                <p className="mt-1 text-sm text-ink-secondary">
                  Try a different category or time period.
                </p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-4 text-sm font-medium text-ink-link underline underline-offset-4 hover:text-ink-link-hover"
                >
                  Clear filters
                </button>
              </div>
            ) : null}
          </motion.div>
        </div>

        <BottomNav />

        <DashboardFilterSheet
          open={filtersOpen}
          onClose={() => setFiltersOpen(false)}
          title={mode === "expenses" ? "Filter expenses" : "Filter income"}
          categoriesSuggestions={
            mode === "income" ? incomeCategoryNames : expenseCategoryNames
          }
          forSuggestions={mode === "expenses" ? forValueNames : []}
          showFor={mode === "expenses"}
          initial={filters}
          onApply={setFilters}
        />
      </div>
    </>
  );
}
