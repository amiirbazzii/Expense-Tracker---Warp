"use client";

import { useAndroidBack } from "@/hooks/useAndroidBack";
import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { DateObject } from "react-multi-date-picker";
import type { Calendar, Locale } from "react-date-object";
import gregorian from "react-date-object/calendars/gregorian";
import { usePopoverPosition } from "./usePopoverPosition";

export type ViewMode = "day" | "month" | "year";

interface MapDaysInput {
  date: DateObject;
  today: DateObject;
  isSameDate: (date1: DateObject, date2: DateObject) => boolean;
}

type MapDaysReturn = React.HTMLAttributes<HTMLSpanElement> & {
  disabled?: boolean;
  hidden?: boolean;
};

export interface DatePickerConfig {
  calendar: Calendar;
  locale?: Locale;
  fontClassName: string;
  tabLabels: [string, string, string];
  confirmLabel: string;
  displayFormat: string;
  monthFormat: string;
  isRtl: boolean;
  popoverClassName: string;
  calendarClassName: string;
}

const POPOVER_WIDTH = 300;

function cloneDateObject(date: DateObject, locale?: Locale): DateObject {
  const clone = new DateObject(date);
  if (locale) clone.setLocale(locale);
  return clone;
}

export function useDatePickerState(
  value: string,
  onChange: (date: string) => void,
  config: DatePickerConfig,
) {
  const [isOpen, setIsOpen] = useState(false);
  useAndroidBack(isOpen, () => setIsOpen(false));
  const [viewMode, setViewMode] = useState<ViewMode>("day");
  const [tempDate, setTempDate] = useState<DateObject | null>(null);
  const [currentDate, setCurrentDate] = useState<DateObject>(() => {
    if (value) {
      const gregorianDate = new DateObject({ date: value, calendar: gregorian });
      const converted = new DateObject(gregorianDate).convert(config.calendar);
      return config.locale ? converted.setLocale(config.locale) : converted;
    }
    const date = new DateObject({ calendar: config.calendar });
    return config.locale ? date.setLocale(config.locale) : date;
  });

  const wrapperRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const viewModeRef = useRef(viewMode);
  const tempDateRef = useRef<DateObject | null>(null);
  const currentDateRef = useRef(currentDate);

  viewModeRef.current = viewMode;
  tempDateRef.current = tempDate;
  currentDateRef.current = currentDate;

  const { popoverStyle } = usePopoverPosition({
    isOpen,
    wrapperRef,
    popoverRef,
    popoverWidth: POPOVER_WIDTH,
  });

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setIsOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen]);

  const open = useCallback(() => {
    if (value) {
      const gregorianDate = new DateObject({ date: value, calendar: gregorian });
      const converted = new DateObject(gregorianDate).convert(config.calendar);
      const targetDate = config.locale ? converted.setLocale(config.locale) : converted;
      setTempDate(targetDate);
      setCurrentDate(new DateObject(targetDate));
    } else {
      setTempDate(null);
    }
    setIsOpen(true);
  }, [value, config.calendar, config.locale]);

  // Change the month or year with the day parked on the first. Otherwise
  // moving from the 31st can produce February 31st and save a March date.
  const moveCalendar = useCallback(
    (change: (next: DateObject) => void) => {
      const move = (date: DateObject) => {
        const next = cloneDateObject(date, config.locale);
        next.set("day", 1);
        change(next);
        next.set("day", Math.min(date.day, next.month.length));
        return next;
      };
      setCurrentDate(move);
      setTempDate((prev) => (prev ? move(prev) : null));
    },
    [config.locale],
  );

  const step = useCallback(
    (direction: number) => {
      const mode = viewModeRef.current;
      moveCalendar((date) => {
        if (mode === "day") date.add(direction, "month");
        else date.add(direction * (mode === "year" ? 12 : 1), "year");
      });
    },
    [moveCalendar],
  );

  const goBack = useCallback(() => step(-1), [step]);
  const goForward = useCallback(() => step(1), [step]);

  const handleCalendarChange = useCallback((dateObject: DateObject | null) => {
    if (!dateObject) return;
    setTempDate(dateObject);
  }, []);

  const handleConfirm = useCallback(() => {
    const temporaryDate = tempDateRef.current;
    if (temporaryDate) {
      const gregorianDate = new DateObject(temporaryDate).convert(gregorian);
      const javaScriptDate = gregorianDate.toDate();
      const year = javaScriptDate.getFullYear();
      const month = String(javaScriptDate.getMonth() + 1).padStart(2, "0");
      const day = String(javaScriptDate.getDate()).padStart(2, "0");
      onChange(`${year}-${month}-${day}`);
    }
    setIsOpen(false);
  }, [onChange]);

  const handleMonthYearChange = useCallback(
    (date: DateObject) => {
      moveCalendar((next) => {
        next.set("year", date.year);
        next.set("month", date.month.number);
      });
    },
    [moveCalendar],
  );

  const handleMonthSelect = useCallback(
    (monthNumber: number) => {
      moveCalendar((next) => next.set("month", monthNumber));
      setViewMode("day");
    },
    [moveCalendar],
  );

  const handleYearSelect = useCallback(
    (year: number) => {
      moveCalendar((next) => next.set("year", year));
      setViewMode("month");
    },
    [moveCalendar],
  );

  const handleMapDays = useCallback(
    ({ date, today, isSameDate }: MapDaysInput): MapDaysReturn | void => {
      const temporaryDate = tempDateRef.current;
      const current = currentDateRef.current;
      if (!current) return;

      const isSelected = temporaryDate != null && isSameDate(date, temporaryDate);
      const isInCurrentMonth = date.month?.number === current.month?.number;

      return {
        className: [
          `relative !h-9 !w-9 !flex !items-center !justify-center !rounded-xl ${config.fontClassName}`,
          isSelected ? "!bg-accent !text-accent-foreground !font-medium" : "",
          !isInCurrentMonth && viewModeRef.current === "day" ? "!opacity-30" : "",
        ]
          .filter(Boolean)
          .join(" "),
      };
    },
    [config.fontClassName],
  );

  const rangeText = useMemo(() => {
    if (viewMode === "day") {
      return `${currentDate.format("MMMM")} ${currentDate.year}`;
    }
    if (viewMode === "month") {
      return String(currentDate.year);
    }
    const decadeStart = Math.floor(currentDate.year / 12) * 12;
    return `${decadeStart}-${decadeStart + 11}`;
  }, [viewMode, currentDate]);

  const displayValue = useMemo(() => {
    if (!value) return "";
    if (!config.locale) return value;
    const gregorianDate = new DateObject({ date: value, calendar: gregorian });
    return new DateObject(gregorianDate).convert(config.calendar).format(config.displayFormat);
  }, [value, config.displayFormat, config.locale, config.calendar]);

  return {
    isOpen,
    viewMode,
    setViewMode,
    tempDate,
    currentDate,
    wrapperRef,
    popoverRef,
    popoverStyle,
    open,
    goBack,
    goForward,
    handleCalendarChange,
    handleConfirm,
    handleMonthYearChange,
    handleMonthSelect,
    handleYearSelect,
    handleMapDays,
    displayValue,
    rangeText,
    config,
  };
}
