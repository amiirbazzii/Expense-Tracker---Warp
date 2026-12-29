import type { Calendar, Currency } from "@/contexts/SettingsContext";
import { useI18n } from "@/i18n/useI18n";
import { PreferenceSelect } from "./PreferenceSelect";

interface Props {
  currency: Currency;
  calendar: Calendar;
  onCurrencyChange: (value: Currency) => void;
  onCalendarChange: (value: Calendar) => void;
}

export function CurrencyAndCalendar({ currency, calendar, onCurrencyChange, onCalendarChange }: Props) {
  const { t, language } = useI18n();
  return (
    <>
      <PreferenceSelect
        label={t("Currency")}
        value={currency}
        onChange={(value) => onCurrencyChange(value as Currency)}
        options={[
          { value: "USD", label: "USD" },
          { value: "EUR", label: "EUR" },
          { value: "GBP", label: "GBP" },
          { value: "IRR", label: language === "fa" ? t("Toman") : "IRR" },
        ]}
      />
      <div className="my-1 border-t border-border-subtle" />
      <PreferenceSelect
        label={t("Calendar System")}
        value={calendar}
        onChange={(value) => onCalendarChange(value as Calendar)}
        options={[
          { value: "gregorian", label: t("Gregorian") },
          { value: "jalali", label: t("Jalali") },
        ]}
      />
    </>
  );
}
