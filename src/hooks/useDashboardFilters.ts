"use client";

import { useState, useMemo } from "react";
import type { Calendar } from "@/contexts/SettingsContext";
import { calendarMonth } from "@/lib/calendarMonth";
import {
  emptyFilters,
  filterCount,
  filterRange,
  type DashboardFilters,
  type Mode,
} from "@/features/dashboard/filters";
import { useToday } from "./useCalendarMonth";

type TabSelection = Pick<DashboardFilters, "categories" | "forValues">;
type SharedFilters = Omit<DashboardFilters, keyof TabSelection>;

export function useDashboardFilters(calendar: Calendar = "gregorian") {
  const today = useToday();
  const [mode, setMode] = useState<Mode>("expenses");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [shared, setShared] = useState<SharedFilters>({ datePreset: emptyFilters.datePreset });
  const [selections, setSelections] = useState<Record<Mode, TabSelection>>({
    expenses: { categories: [] },
    income: { categories: [] },
  });

  // Date, amount and search apply to both totals. Categories belong to their
  // own tab even when a name (e.g. Investment) exists in both.
  function setFilters({ categories, forValues, ...common }: DashboardFilters) {
    setShared(common);
    setSelections((prev) => ({
      ...prev,
      [mode]: mode === "expenses" ? { categories, forValues } : { categories },
    }));
  }

  const filtersByMode = useMemo(() => ({
    expenses: { ...shared, ...selections.expenses },
    income: { ...shared, ...selections.income },
  }), [shared, selections]);
  const filters = filtersByMode[mode];
  const range = useMemo(() => filterRange(shared, calendar, today), [shared, calendar, today]);
  const activeCount = filterCount(filters);

  function changeMonth(offset: number) {
    const next = calendarMonth(range.start, calendar, offset);
    const current = today >= next.start && today <= next.end;
    setShared((prev) => ({
      ...prev,
      datePreset: current ? "thisMonth" : "month",
      start: current ? undefined : next.start,
      end: undefined,
    }));
  }

  return {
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
    hasActiveFilters: activeCount > 0,
    clearFilters: () => setFilters(emptyFilters),
  };
}
