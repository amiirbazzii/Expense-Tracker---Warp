import { formatDate, localizeDigits } from "./formatters";
import type { Locale } from "@/i18n/language";
import moment from "jalali-moment";
import type { Calendar } from "@/contexts/SettingsContext";

// Use explicit units and per-instance locales. Changing moment's global locale
// also changes the meaning of "month" in other screens and reports.
export function calendarMonth(date: number, calendar: Calendar, offset = 0, language: Locale = "en") {
  const jalali = calendar === "jalali";
  const unit = jalali ? "jMonth" : "month";
  const viewed = moment(date).locale("en").add(offset, unit);
  const first = viewed.clone().startOf(unit);
  const next = first.clone().add(1, unit).startOf("day");
  return {
    date: viewed.valueOf(),
    start: first.valueOf(),
    end: next.valueOf() - 1,
    monthName: formatDate(first.valueOf(), calendar, "MMMM", language),
    year: localizeDigits(first.format(jalali ? "jYYYY" : "YYYY"), language),
  };
}
