"use client";

import { useI18n } from "@/i18n/useI18n";
import gregorian from "react-date-object/calendars/gregorian";
import { useDatePickerState } from "./useDatePickerState";
import type { DatePickerConfig } from "./useDatePickerState";
import {
  DatePickerTrigger,
  ViewModeTabs,
  NavigationHeader,
  DayView,
  MonthGrid,
  YearGrid,
  ConfirmFooter,
} from "./datePickerComponents";

import persian from "react-date-object/calendars/persian";
import persianFa from "react-date-object/locales/persian_fa";
import persianEn from "react-date-object/locales/persian_en";
import gregorianFa from "react-date-object/locales/gregorian_fa";
import gregorianEn from "react-date-object/locales/gregorian_en";

interface CalendarPickerProps {
  value: string;
  onChange: (date: string) => void;
  label: string;
  jalali: boolean;
}

export function CalendarPicker({ value, onChange, label, jalali }: CalendarPickerProps) {
  const { language, t } = useI18n();
  const isRtl = language === "fa";
  const config: DatePickerConfig = {
    calendar: jalali ? persian : gregorian,
    locale: jalali ? (isRtl ? persianFa : persianEn) : isRtl ? gregorianFa : gregorianEn,
    fontClassName: isRtl ? "font-persian" : "font-sans",
    tabLabels: [t("Day"), t("Month"), t("Year")],
    confirmLabel: t("Confirm"),
    displayFormat: jalali ? "YYYY/MM/DD" : "YYYY-MM-DD",
    monthFormat: jalali || isRtl ? "MMMM" : "MMM",
    isRtl,
    popoverClassName:
      "bg-surface-raised rounded-2xl shadow-raised border border-border-default overflow-hidden",
    calendarClassName: isRtl ? "rmdp-custom rmdp-rtl" : "rmdp-custom",
  };
  const {
    wrapperRef,
    displayValue,
    open,
    isOpen,
    popoverRef,
    popoverStyle,
    viewMode,
    setViewMode,
    rangeText,
    goBack,
    goForward,
    tempDate,
    currentDate,
    handleCalendarChange,
    handleMonthYearChange,
    handleMapDays,
    handleMonthSelect,
    handleYearSelect,
    handleConfirm,
  } = useDatePickerState(value, onChange, config);
  return (
    <div ref={wrapperRef} className="relative w-full">
      <DatePickerTrigger
        label={label}
        displayValue={displayValue}
        fontClassName={config.fontClassName}
        onOpen={open}
      />

      {isOpen && (
        <div ref={popoverRef} style={popoverStyle} className={config.popoverClassName}>
          <ViewModeTabs
            tabLabels={config.tabLabels}
            fontClassName={config.fontClassName}
            activeViewMode={viewMode}
            onViewModeChange={setViewMode}
          />

          <NavigationHeader
            rangeText={rangeText}
            fontClassName={config.fontClassName}
            onBack={goBack}
            onForward={goForward}
          />

          <div className="h-[256px] grid">
            {viewMode === "day" && (
              <DayView
                tempDate={tempDate}
                currentDate={currentDate}
                calendar={config.calendar}
                locale={config.locale}
                onDateChange={handleCalendarChange}
                onMonthYearChange={handleMonthYearChange}
                mapDays={handleMapDays}
                calendarClassName={config.calendarClassName}
              />
            )}
            {viewMode === "month" && (
              <MonthGrid
                currentDate={currentDate}
                tempDate={tempDate}
                calendar={config.calendar}
                locale={config.locale}
                monthFormat={config.monthFormat}
                fontClassName={config.fontClassName}
                onMonthSelect={handleMonthSelect}
              />
            )}
            {viewMode === "year" && (
              <YearGrid currentDate={currentDate} tempDate={tempDate} onYearSelect={handleYearSelect} />
            )}
          </div>

          <ConfirmFooter
            label={config.confirmLabel}
            fontClassName={config.fontClassName}
            onConfirm={handleConfirm}
          />
        </div>
      )}
    </div>
  );
}
