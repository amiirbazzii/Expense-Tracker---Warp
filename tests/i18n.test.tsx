import { fireEvent, render, screen } from "@testing-library/react";
import { CurrencyInput } from "@/components/CurrencyInput";
import { CalendarPicker } from "@/components/date-pickers/CalendarPicker";
import fa from "@/i18n/fa.json";
import { translator } from "@/i18n/messages";
import { LanguageContext } from "@/i18n/useI18n";
import { calendarMonth } from "@/lib/calendarMonth";
import { formatCurrency, formatDate, parseDigits } from "@/lib/formatters";

jest.mock("@/contexts/SettingsContext", () => ({
  useSettings: () => ({ settings: { currency: "IRR" } }),
}));

describe("localized messages", () => {
  it("preserves every interpolation slot in the Persian catalog", () => {
    const slots = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    const invalid = Object.entries(fa).filter(
      ([key, text]) => !text.trim() || slots(key).join() !== slots(text).join(),
    );
    expect(invalid).toEqual([]);
  });

  it("formats counts without translating or interpolating user-supplied names", () => {
    const { t } = translator("fa");
    expect(t("Archived ({count})", { count: 15 })).toBe("بایگانی‌شده (۱۵)");
    expect(t('Deleted "{name}"', { name: "Food {name} 42" })).toContain("Food {name} 42");
    expect(translator("en").t("Archived ({count})", { count: 15 })).toBe("Archived (15)");
  });
});

describe("amounts", () => {
  it("accepts both Persian and Arabic digits and keeps the model numeric", () => {
    const change = jest.fn();
    const field = <CurrencyInput value="1234.5" onChangeValue={change} />;
    const view = render(<LanguageContext.Provider value="fa">{field}</LanguageContext.Provider>);
    const input = screen.getByRole("textbox");
    expect(input).toHaveValue("۱٬۲۳۴٫۵");
    expect(screen.getByText("تومان")).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "۲٬٣٤٥٫۶" } });
    expect(change).toHaveBeenCalledWith("2345.6");
    expect(parseDigits("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩")).toBe("01234567890123456789");
    view.rerender(<LanguageContext.Provider value="en">{field}</LanguageContext.Provider>);
    expect(input).toHaveValue("1,234.5");
    expect(formatCurrency(1234.5, "IRR", "fa")).toBe("۱٬۲۳۴٫۵ تومان");
    expect(formatCurrency(1234.5, "IRR", "en")).toBe("1,234.5 T");
  });
});

describe("calendar and language are independent", () => {
  const date = new Date(2026, 2, 21, 12);
  it("changes month labels and numerals without moving reporting boundaries", () => {
    expect(formatDate(date, "jalali", undefined, "fa")).toBe("۱۴۰۵/۰۱/۰۱");
    expect(formatDate(date, "gregorian", undefined, "fa")).toBe("۲۰۲۶/۰۳/۲۱");
    const persian = calendarMonth(+date, "jalali", 0, "fa");
    const english = calendarMonth(+date, "jalali", 0, "en");
    expect(persian).toEqual({ ...english, monthName: "فروردین", year: "۱۴۰۵" });
    expect(english.monthName).toBe("Farvardin");
    expect(calendarMonth(+date, "gregorian", 0, "en").monthName).toBe("March");
  });

  it.each([
    ["fa", true, "۱۴۰۵/۰۱/۰۱"],
    ["en", true, "1405/01/01"],
    ["fa", false, "۲۰۲۶-۰۳-۲۱"],
    ["en", false, "2026-03-21"],
  ] as const)("round-trips an ISO date in %s (Jalali = %s)", (language, jalali, display) => {
    const onChange = jest.fn();
    render(
      <LanguageContext.Provider value={language}>
        <CalendarPicker value="2026-03-21" onChange={onChange} label="date" jalali={jalali} />
      </LanguageContext.Provider>,
    );
    fireEvent.click(screen.getByDisplayValue(display));
    fireEvent.click(screen.getByText(language === "fa" ? "تأیید" : "Confirm"));
    expect(onChange).toHaveBeenCalledWith("2026-03-21");
  });
});
