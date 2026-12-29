"use client";

import { useI18n } from "@/i18n/useI18n";
import { Button } from "@/components/Button";
import { navigate } from "@/lib/appNavigation";
import { motion } from "framer-motion";
import { useSettings } from "@/contexts/SettingsContext";
import { calendarMonth } from "@/lib/calendarMonth";
import { periods } from "@/features/dashboard/filters";
import { BottomNav } from "@/components/BottomNav";
import AppHeader from "@/components/AppHeader";
import { SlidersHorizontal, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { DateFilterHeader } from "@/components/DateFilterHeader";
import { CardFilter } from "../../features/dashboard/components/CardFilter";
import {
  CategoryBreakdownChart,
  DailySpendingChart,
} from "../../features/dashboard/components/Charts";
import { CategoryList } from "../../features/dashboard/components/CategoryList";
import { ModeTabs } from "@/features/dashboard/components/ModeTabs";
import { TotalBalanceCard } from "@/features/dashboard/components/TotalBalanceCard/TotalBalanceCard";
import DashboardFilterSheet from "@/features/dashboard/components/DashboardFilterSheet";

import { useDashboardData } from "@/features/dashboard/hooks/useDashboardData";
import { useLoanData } from "@/features/loans/hooks/useLoanData";
import { DashboardLoanSection } from "@/features/loans/components/DashboardLoanSection";
import { useDashboardFilters } from "@/hooks/useDashboardFilters";
import { useDashboardDerivedData } from "@/hooks/useDashboardDerivedData";

export default function DashboardPage() {
  const { digits, formatDate, language, t } = useI18n();
  const { settings } = useSettings();
  const calendar = settings?.calendar ?? "gregorian";
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const {
    mode,
    setMode,
    filters,
    filtersByMode,
    filtersOpen,
    setFiltersOpen,
    setFilters,
    range,
    today,
    changeMonth,
    activeCount,
    hasActiveFilters,
    clearFilters,
  } = useDashboardFilters(calendar);

  const { cards, cardExpenses, cardIncome, expenses, income, isLoading } = useDashboardData(
    selectedCardId,
    range,
  );
  const { loans: loanData, isLoading: loanLoading } = useLoanData();

  const { datePreset } = filters;
  const monthly =
    datePreset === "thisMonth" || datePreset === "lastMonth" || datePreset === "month";
  const viewed = useMemo(
    () => calendarMonth(monthly && datePreset !== "thisMonth" ? range.start : today, calendar, 0, language),
    [monthly, datePreset, range.start, today, calendar, language],
  );

  const {
    categoryTotalsForMode,
    dailyTotalsForMode,
    totalExpenses,
    totalIncome,
    totalForMode,
    filteredExpensesForMode,
    filteredIncomeForMode,
  } = useDashboardDerivedData(mode, expenses, income, filtersByMode);

  const cardMap = useMemo(
    () => Object.fromEntries(cards.map((card) => [card.cardId, card.cardName])),
    [cards],
  );

  function closeFilters() {
    setFiltersOpen(false);
    requestAnimationFrame(() => filterButton.current?.focus({ preventScroll: true }));
  }

  return (
    <>
      <div className="min-h-screen bg-surface-page" inert={filtersOpen}>
        <AppHeader
          right={
            <Button variant="secondary" size="small" onClick={() => navigate("/ask-ai")}>
              {t("Ask AI")}
            </Button>
          }
        />

        <div className="max-w-md mx-auto p-4 pt-[92px] pb-20">
          <TotalBalanceCard className="mb-6 rounded-2xl" />

          <motion.div
            animate={{ opacity: 1, y: 0 }}
            className="rounded-xl border border-border-subtle bg-surface-app mb-6 overflow-hidden"
          >
            <div className="px-4 pt-4">
              {monthly ? (
                <DateFilterHeader
                  monthName={viewed.monthName}
                  year={viewed.year}
                  onNextMonth={() => changeMonth(1)}
                  onPreviousMonth={() => changeMonth(-1)}
                  subtitle={t("Monthly Summary")}
                  isMainTitle
                  isLoading={isLoading}
                />
              ) : (
                <div className="mb-4 text-center">
                  <h1 className="text-xl font-bold text-ink-primary">
                    {datePreset === "custom" ? t("Custom period") : t(periods[datePreset])}
                  </h1>
                  {datePreset !== "allTime" && (
                    <p className="text-sm text-ink-secondary">
                      {formatDate(range.start, calendar)} – {formatDate(range.end, calendar)}
                    </p>
                  )}
                </div>
              )}
            </div>

            <DashboardLoanSection
              loans={loanData}
              isLoading={loanLoading}
              date={new Date(viewed.date)}
            />

            <CardFilter
              cards={cards}
              selectedCardId={selectedCardId}
              onSelectCard={setSelectedCardId}
              leadingSlot={
                <div className="flex items-center gap-1">
                  <button
                    ref={filterButton}
                    type="button"
                    aria-expanded={filtersOpen}
                    onClick={() => setFiltersOpen(true)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${
                      hasActiveFilters
                        ? "border-accent bg-accent text-accent-foreground"
                        : "border-border-default bg-surface-raised text-ink-secondary"
                    }`}
                  >
                    <SlidersHorizontal size={14} />  {t("Filter")}{hasActiveFilters && ` (${digits(activeCount)})`}
                  </button>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      aria-label={t("Clear filters")}
                      onClick={clearFilters}
                      className="rounded-full p-2 text-ink-secondary hover:bg-surface-hover"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              }
            />

            <ModeTabs
              mode={mode}
              totalExpenses={totalExpenses}
              totalIncome={totalIncome}
              expensesFiltered={Boolean(
                filtersByMode.expenses.categories.length || filtersByMode.expenses.forValues?.length,
              )}
              incomeFiltered={filtersByMode.income.categories.length > 0}
              onChange={setMode}
            />

            {Object.keys(categoryTotalsForMode).length > 0 ? (
              <>
                <CategoryBreakdownChart
                  categoryTotals={categoryTotalsForMode}
                  transactionTotal={totalForMode}
                />
                {Object.keys(dailyTotalsForMode).length > 0 && (
                  <DailySpendingChart dailyTotals={dailyTotalsForMode} mode={mode} />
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
                  {mode === "income" ? t("No income match these filters") : t("No expenses match these filters")}
                </p>
                <p className="mt-1 text-sm text-ink-secondary">
                  {t("Try a different search or time period.")}
                </p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-4 text-sm font-medium text-ink-link underline underline-offset-4 hover:text-ink-link-hover"
                >
                  {t("Clear filters")}
                </button>
              </div>
            ) : null}
          </motion.div>
        </div>

        <BottomNav />
      </div>

      <DashboardFilterSheet
        open={filtersOpen}
        onClose={closeFilters}
        mode={mode}
        rows={mode === "expenses" ? cardExpenses : cardIncome}
        calendar={calendar}
        currency={settings?.currency ?? "USD"}
        today={today}
        initial={filters}
        onApply={setFilters}
      />
    </>
  );
}
