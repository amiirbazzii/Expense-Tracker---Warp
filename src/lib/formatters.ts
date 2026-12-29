import { faIR } from "date-fns/locale/fa-IR";
import type { Locale } from "@/i18n/language";
import type { Currency, Calendar } from "@/contexts/SettingsContext";
import { format } from "date-fns";
import moment from "jalali-moment";

const currencySymbols: Record<Currency, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  IRR: "T",
};

export function localizeDigits(value: string | number, language: Locale) {
  const text = String(value);
  return language === "fa" ? text.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]) : text;
}

export function parseDigits(value: string) {
  return value.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) & 15));
}

const amounts = { en: new Intl.NumberFormat("en-US"), fa: new Intl.NumberFormat("fa-IR") };

export function formatCurrency(amount: number, currency: Currency, language: Locale = "en", compact = false) {
  const symbol = currency === "IRR" && language === "fa" ? "تومان" : currencySymbols[currency];
  const formatter = compact
    ? new Intl.NumberFormat(language, { notation: "compact", maximumFractionDigits: 1 })
    : amounts[language];
  const value = formatter.format(amount);
  return currency === "IRR" ? `${value} ${symbol}` : `${symbol}${value}`;
}

// Simple token conversion from date-fns -> jalali-moment tokens
const replaceToken = (str: string, token: string, jalali: string) =>
  str.replace(new RegExp(`(^|[^A-Za-z])${token}`, "g"), (_, p1) => `${p1}${jalali}`);

const convertToJalaliTokens = (fmt: string) => {
  let out = fmt;
  // Order matters: replace longer tokens first
  out = replaceToken(out, "yyyy", "jYYYY");
  out = replaceToken(out, "MMMM", "jMMMM");
  out = replaceToken(out, "MMM", "jMMM");
  out = replaceToken(out, "MM", "jMM");
  out = replaceToken(out, "dd", "jDD");
  out = replaceToken(out, "d", "jD");
  return out;
};

export const formatDate = (
  date: number | Date,
  calendar: Calendar,
  formatString = "yyyy/MM/dd",
  language: Locale = "en",
) => {
  const text =
    calendar === "jalali"
      ? moment(date).locale(language).format(convertToJalaliTokens(formatString))
      : format(date, formatString, { locale: language === "fa" ? faIR : undefined });
  return localizeDigits(text, language);
};
