"use client";

import { useI18n } from "@/i18n/useI18n";
import type { Calendar, Locale } from "react-date-object";
import { Calendar as CalendarGrid, DateObject } from "react-multi-date-picker";
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon } from "lucide-react";
import { useMemo, type HTMLAttributes } from "react";
import InputContainer from "../InputContainer";

type MapDaysResult = HTMLAttributes<HTMLSpanElement> & {
  disabled?: boolean;
  hidden?: boolean;
};

export const POPOVER_WIDTH = 300;

export const TAB_BASE =
  "flex-1 py-2.5 text-[13px] font-medium text-center transition-all duration-200 select-none";
export const TAB_ACTIVE = `${TAB_BASE} text-ink-primary border-b-2 border-accent`;
export const TAB_INACTIVE = `${TAB_BASE} text-ink-tertiary hover:text-ink-primary border-b-2 border-transparent`;

export const NAV_BUTTON_CLASSES =
  "p-1.5 rounded-lg hover:bg-surface-hover transition-colors duration-150";
export const NAV_ICON_CLASSES = "text-ink-secondary";

export const GRID_CLASSES =
  "grid grid-cols-3 gap-3 p-4 text-center animate-fade-in";

export const CELL_BASE =
  "py-2.5 px-2 rounded-xl text-sm font-medium transition-all duration-150 cursor-pointer border border-transparent";
export const CELL_DEFAULT = `${CELL_BASE} text-ink-primary hover:bg-surface-hover`;
export const CELL_TODAY = `${CELL_BASE} text-ink-primary border-accent hover:bg-surface-hover`;
export const CELL_SELECTED = `${CELL_BASE} bg-accent text-accent-foreground shadow-sm`;

export const CONFIRM_BUTTON_CLASSES =
  "w-full py-2.5 bg-accent text-accent-foreground text-sm font-medium rounded-xl hover:bg-accent-hover active:scale-[0.98] transition-all duration-150";

export const DROPDOWN_ICON = (
  <svg
    className="size-5 text-ink-secondary"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M6 9l6 6 6-6"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

interface DatePickerTriggerProps {
  label: string;
  displayValue: string;
  fontClassName: string;
  onOpen: () => void;
}

export function DatePickerTrigger({
  label,
  displayValue,
  fontClassName,
  onOpen,
}: DatePickerTriggerProps) {
  const { t } = useI18n();
  return (
    <div onClick={onOpen}>
      <InputContainer
        leftIcon={CalendarIcon}
        rightAdornment={DROPDOWN_ICON}
      >
        <input
          aria-label={label || t("Date")}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onOpen();
            }
          }}
          value={displayValue}
          readOnly
          placeholder={label}
          className={`w-full bg-transparent outline-none text-ink-primary placeholder:text-ink-secondary border-0 focus:ring-0 min-h-[24px] p-0 cursor-pointer ${fontClassName}`}
        />
      </InputContainer>
    </div>
  );
}

interface ViewModeTabsProps {
  tabLabels: [string, string, string];
  fontClassName: string;
  activeViewMode: "day" | "month" | "year";
  onViewModeChange: (mode: "day" | "month" | "year") => void;
}

export function ViewModeTabs({
  tabLabels,
  fontClassName,
  activeViewMode,
  onViewModeChange,
}: ViewModeTabsProps) {
  const modes = ["day", "month", "year"] as const;

  return (
    <div className={`flex ${fontClassName}`}>
      {tabLabels.map((label, index) => {
        const mode = modes[index];
        const isActive = mode === activeViewMode;
        return (
          <button
            type="button"
            key={mode}
            onClick={() => onViewModeChange(mode)}
            className={isActive ? TAB_ACTIVE : TAB_INACTIVE}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

interface NavigationHeaderProps {
  rangeText: string;
  fontClassName: string;
  onBack: () => void;
  onForward: () => void;
}

export function NavigationHeader({
  rangeText,
  fontClassName,
  onBack,
  onForward,
}: NavigationHeaderProps) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-between px-4 py-2 select-none">
      <button
        type="button"
        onClick={onBack}
        className={NAV_BUTTON_CLASSES}
        aria-label={t("Previous")}
      >
        <ChevronLeft size={18} className={NAV_ICON_CLASSES} />
      </button>
      <span className={`text-sm font-semibold text-ink-primary ${fontClassName}`}>
        {rangeText}
      </span>
      <button
        type="button"
        onClick={onForward}
        className={NAV_BUTTON_CLASSES}
        aria-label={t("Next")}
      >
        <ChevronRight size={18} className={NAV_ICON_CLASSES} />
      </button>
    </div>
  );
}

interface DayViewProps {
  tempDate: DateObject | null;
  currentDate: DateObject;
  calendar: Calendar;
  locale?: Locale;
  onDateChange: (dateObject: DateObject | null) => void;
  onMonthYearChange: (date: DateObject) => void;
  mapDays: (props: {
    date: DateObject;
    today: DateObject;
    isSameDate: (date1: DateObject, date2: DateObject) => boolean;
  }) => MapDaysResult | void;
  calendarClassName: string;
}

export function DayView({
  tempDate,
  currentDate,
  calendar,
  locale,
  onDateChange,
  onMonthYearChange,
  mapDays,
  calendarClassName,
}: DayViewProps) {
  return (
    <div className="w-full px-3">
      <CalendarGrid
        value={tempDate}
        onChange={onDateChange}
        currentDate={currentDate}
        onMonthChange={onMonthYearChange}
        onYearChange={onMonthYearChange}
        calendar={calendar}
        locale={locale}
        mapDays={mapDays}
        buttons={false}
        showOtherDays
        className={calendarClassName}
      />
    </div>
  );
}

interface MonthGridProps {
  currentDate: DateObject;
  tempDate: DateObject | null;
  calendar: Calendar;
  locale?: Locale;
  monthFormat: string;
  fontClassName: string;
  onMonthSelect: (monthNumber: number) => void;
}

export function MonthGrid({
  currentDate,
  tempDate,
  calendar,
  locale,
  monthFormat,
  fontClassName,
  onMonthSelect,
}: MonthGridProps) {
  const todayDate = useMemo(() => new DateObject({ calendar, locale }), [calendar, locale]);

  return (
    <div key={`month-${currentDate.year}`} className={`${GRID_CLASSES} ${fontClassName}`}>
      {Array.from({ length: 12 }, (_, index) => {
        const monthNumber = index + 1;
        const monthDate = new DateObject({
          calendar,
          locale,
          year: currentDate.year,
          month: monthNumber,
          day: 1,
        });
        const monthName = monthDate.format(monthFormat);
        const isSelected =
          tempDate != null &&
          tempDate.month?.number === monthNumber &&
          tempDate.year === currentDate.year;
        const isCurrentMonth =
          todayDate.year === currentDate.year &&
          todayDate.month.number === monthNumber;
        const cellClass = isSelected
          ? CELL_SELECTED
          : isCurrentMonth
            ? CELL_TODAY
            : CELL_DEFAULT;

        return (
          <button
            type="button"
            key={monthNumber}
            onClick={() => onMonthSelect(monthNumber)}
            className={cellClass}
          >
            {monthName}
          </button>
        );
      })}
    </div>
  );
}

interface YearGridProps {
  currentDate: DateObject;
  tempDate: DateObject | null;
  onYearSelect: (year: number) => void;
}

export function YearGrid({
  currentDate,
  tempDate,
  onYearSelect,
}: YearGridProps) {
  const { digits } = useI18n();
  const decadeStart = Math.floor(currentDate.year / 12) * 12;
  const todayYear = useMemo(
    () => new DateObject({ calendar: currentDate.calendar, locale: currentDate.locale }).year,
    [currentDate.calendar, currentDate.locale],
  );

  return (
    <div key={`year-${decadeStart}`} className={GRID_CLASSES}>
      {Array.from({ length: 12 }, (_, index) => {
        const year = decadeStart + index;
        const isSelected = tempDate?.year === year;
        const isCurrentYear = year === todayYear;
        const cellClass = isSelected
          ? CELL_SELECTED
          : isCurrentYear
            ? CELL_TODAY
            : CELL_DEFAULT;

        return (
          <button
            type="button"
            key={year}
            onClick={() => onYearSelect(year)}
            className={cellClass}
          >
            {digits(year)}
          </button>
        );
      })}
    </div>
  );
}

interface ConfirmFooterProps {
  label: string;
  fontClassName: string;
  onConfirm: () => void;
}

export function ConfirmFooter({
  label,
  fontClassName,
  onConfirm,
}: ConfirmFooterProps) {
  return (
    <div className={`p-3 border-t border-border-subtle ${fontClassName}`}>
      <button
        type="button"
        onClick={onConfirm}
        className={CONFIRM_BUTTON_CLASSES}
      >
        {label}
      </button>
    </div>
  );
}
