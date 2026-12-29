import { endOfDay, startOfDay, subDays } from "date-fns";
import type { Calendar } from "@/contexts/SettingsContext";
import { calendarMonth } from "@/lib/calendarMonth";
import type { ExpenseLike, IncomeLike } from "@/utils/dashboard";

export const periods = {
  thisMonth: "This month",
  lastMonth: "Last month",
  allTime: "All time",
  last7Days: "Last 7 days",
  last30Days: "Last 30 days",
  custom: "Custom",
} as const;

// "month" represents a specific month reached using the dashboard arrows.
export type DatePreset = keyof typeof periods | "month";
export type DateRange = { start: number; end: number };
export type DashboardRow = ExpenseLike | IncomeLike;
export type Mode = "expenses" | "income";

export interface DashboardFilters {
  datePreset: DatePreset;
  start?: number;
  end?: number;
  categories: string[];
  forValues?: string[];
  query?: string;
  minAmount?: number;
  maxAmount?: number;
}

export const emptyFilters: DashboardFilters = { datePreset: "thisMonth", categories: [] };

export function filterRange(
  { datePreset, start, end }: Pick<DashboardFilters, "datePreset" | "start" | "end">,
  calendar: Calendar,
  today: number,
): DateRange {
  switch (datePreset) {
    case "allTime":
      return { start: -Infinity, end: Infinity };
    case "custom":
      return {
        start: start === undefined ? NaN : startOfDay(start).getTime(),
        end: end === undefined ? NaN : endOfDay(end).getTime(),
      };
    case "last7Days":
    case "last30Days":
      return {
        start: startOfDay(subDays(today, datePreset === "last7Days" ? 6 : 29)).getTime(),
        end: endOfDay(today).getTime(),
      };
    case "month":
      return calendarMonth(start ?? today, calendar);
    default:
      return calendarMonth(today, calendar, datePreset === "lastMonth" ? -1 : 0);
  }
}

export function filterCount(filters: DashboardFilters) {
  return [
    filters.datePreset !== "thisMonth",
    filters.query,
    filters.categories.length,
    filters.forValues?.length,
    filters.minAmount !== undefined || filters.maxAmount !== undefined,
  ].filter(Boolean).length;
}

export function inRange(row: DashboardRow, range: DateRange) {
  return row.date >= range.start && row.date <= range.end;
}

function values(value?: string | string[]) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

export function isReportable(row: DashboardRow) {
  return row.syncStatus !== "failed" && !values(row.category).includes("Card Transfer");
}

function normalize(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\u200c/g, "");
}

// Alternatives within a field are ORed, different fields are ANDed.
// Both the draft preview and the applied report use this predicate.
export function filterRows<T extends DashboardRow>(rows: T[], filters: DashboardFilters): T[] {
  const { categories, forValues, minAmount, maxAmount } = filters;
  const query = normalize(filters.query ?? "");
  return rows.filter((row) => {
    if (!isReportable(row)) return false;
    if (minAmount !== undefined && Math.abs(row.amount) < minAmount) return false;
    if (maxAmount !== undefined && Math.abs(row.amount) > maxAmount) return false;
    const names = values(row.category);
    if (categories.length && !names.some((v) => categories.includes(v))) return false;
    const people = values("for" in row ? row.for : undefined);
    if (forValues?.length && !people.some((v) => forValues.includes(v))) return false;
    if (!query) return true;
    const fields = [
      "title" in row ? row.title : undefined,
      "source" in row ? row.source : undefined,
      "notes" in row ? row.notes : undefined,
      ...names,
      ...people,
    ];
    return fields.some((field) => field && normalize(field).includes(query));
  });
}
