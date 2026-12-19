import { useEffect, useMemo, useState } from "react";
import { startOfDay, startOfTomorrow } from "date-fns";
import type { Calendar } from "@/contexts/SettingsContext";
import { calendarMonth } from "@/lib/calendarMonth";

export function useToday() {
  const [today, setToday] = useState(() => startOfDay(new Date()).getTime());
  useEffect(() => {
    const refresh = () => setToday(startOfDay(new Date()).getTime());
    const timer = setTimeout(refresh, startOfTomorrow().getTime() - Date.now());
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [today]);
  return today;
}

export function useCalendarMonth(calendar: Calendar) {
  const today = useToday();
  const [selected, setSelected] = useState<number>();
  const date = selected ?? today;
  const month = useMemo(() => calendarMonth(date, calendar), [date, calendar]);

  function move(offset: number) {
    const next = calendarMonth(date, calendar, offset);
    setSelected(today >= next.start && today <= next.end ? undefined : next.date);
  }

  return {
    ...month,
    goToPreviousMonth: () => move(-1),
    goToNextMonth: () => move(1),
  };
}
