"use client";

import { createContext, useContext } from "react";
import type { Calendar, Currency } from "@/contexts/SettingsContext";
import { formatCurrency, formatDate, localizeDigits } from "@/lib/formatters";
import type { Locale } from "./language";
import { translator } from "./messages";

function createLocale(language: Locale) {
  const locale = language === "fa" ? "fa-IR" : "en-US";
  return {
    ...translator(language),
    language,
    locale,
    dir: language === "fa" ? ("rtl" as const) : ("ltr" as const),
    digits: (value: string | number) => localizeDigits(value, language),
    formatCurrency: (amount: number, currency: Currency, compact = false) =>
      formatCurrency(amount, currency, language, compact),
    formatDate: (date: Date | number, calendar: Calendar, pattern?: string) =>
      formatDate(date, calendar, pattern, language),
    formatTransactionDate: (date: Date | number, calendar: Calendar) =>
      formatDate(date, calendar, language === "fa" ? "d MMMM yyyy" : "MMM d, yyyy", language),
    formatTime: (date: Date | number, seconds = false) =>
      new Date(date).toLocaleTimeString(locale, {
        hourCycle: "h23",
        hour: "2-digit",
        minute: "2-digit",
        ...(seconds && { second: "2-digit" }),
      }),
  };
}

// Stable bindings keep memoized chart labels and callbacks in sync with the
// locale without invalidating them on unrelated settings changes.
const locales = { en: createLocale("en"), fa: createLocale("fa") };
export const LanguageContext = createContext<Locale>("en");
export function useI18n() {
  return locales[useContext(LanguageContext)];
}
