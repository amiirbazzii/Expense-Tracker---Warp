import { useMemo, useState, useEffect } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import type { ExpenseDoc, IncomeDoc } from "@/lib/store";
import moment from 'jalali-moment';

/** Derive the month from the current local snapshot in the same render. */
export function useTimeFramedData<T extends ExpenseDoc | IncomeDoc>(rows: T[]) {
  const { settings } = useSettings();
  const isJalali = settings?.calendar === "jalali";
  const [currentDate, setCurrentDate] = useState(() => moment());

  // Adjust calendar locale when settings change
  useEffect(() => {
    moment.locale(isJalali ? 'fa' : 'en');
  }, [isJalali, currentDate]);

  const startDate = currentDate.clone().startOf(isJalali ? 'jMonth' : 'month').valueOf();
  const endDate = currentDate.clone().endOf(isJalali ? 'jMonth' : 'month').valueOf();

  const data = useMemo(() => rows
    .filter((row) => row.date >= startDate && row.date <= endDate)
    .sort((a, b) => b.date - a.date || b._creationTime - a._creationTime),
    [rows, startDate, endDate],
  );

  const goToPreviousMonth = () => {
    setCurrentDate(currentDate.clone().subtract(1, "month"));
  };

  const goToNextMonth = () => {
    setCurrentDate(currentDate.clone().add(1, "month"));
  };

  const monthName = isJalali ? currentDate.format("jMMMM") : currentDate.format("MMMM");
  const year = isJalali ? currentDate.format("jYYYY") : currentDate.format("YYYY");

  return { data, monthName, year, goToPreviousMonth, goToNextMonth };
}
