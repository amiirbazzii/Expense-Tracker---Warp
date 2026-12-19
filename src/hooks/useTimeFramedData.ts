import { useMemo } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import type { ExpenseDoc, IncomeDoc } from "@/lib/store";
import { newestTransactionFirst } from "@/lib/transactionDates";
import { useCalendarMonth } from "./useCalendarMonth";

export function useTimeFramedData<T extends ExpenseDoc | IncomeDoc>(rows: T[]) {
  const { settings } = useSettings();
  const month = useCalendarMonth(settings?.calendar ?? "gregorian");
  const { start, end } = month;
  const data = useMemo(
    () => rows.filter((row) => row.date >= start && row.date <= end).sort(newestTransactionFirst),
    [rows, start, end],
  );

  return { data, ...month };
}
