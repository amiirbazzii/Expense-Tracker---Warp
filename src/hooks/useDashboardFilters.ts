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

export function useDashboardFilters(calendar: Calendar = "gregorian") {
  const today = useToday();
  const [mode, setModeState] = useState<Mode>("expenses");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<DashboardFilters>(emptyFilters);

  function setMode(next: Mode) {
    if (next === mode) return;
    setModeState(next);
    setFilters((prev) => ({ ...prev, categories: [], forValues: undefined }));
  }

  const range = useMemo(() => filterRange(filters, calendar, today), [filters, calendar, today]);
  const activeCount = filterCount(filters);

  function changeMonth(offset: number) {
    const next = calendarMonth(range.start, calendar, offset);
    const current = today >= next.start && today <= next.end;
    setFilters((prev) => ({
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
