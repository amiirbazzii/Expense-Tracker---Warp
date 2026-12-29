import { useI18n } from "@/i18n/useI18n";
import { parseDigits } from "@/lib/formatters";
import React, { useEffect, useRef } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import InputContainer from "./InputContainer";

interface CurrencyInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Raw numeric string without separators (e.g. "8580909" or "1234.56") */
  value: string;
  /** Called with the raw numeric string when the user types */
  onChangeValue: (value: string) => void;
  /** Optional currency symbol (e.g. "$") – defaults to settings context */
  currencySymbol?: string;
}

/**
 * A reusable currency amount input that:
 * 1. Shows the currency symbol on the right side, inside the input.
 * 2. Formats the user's input with thousands separators while typing, e.g. 8,580,909.
 *
 * It keeps the *raw* numeric string (without commas) in the parent state to avoid issues
 * with form submission, while the displayed value is nicely formatted.
 */
export const CurrencyInput: React.FC<CurrencyInputProps> = ({
  value,
  onChangeValue,
  currencySymbol,
  className = "",
  ...rest
}) => {
  const { digits, language, t } = useI18n();
  const { settings } = useSettings();
  const inputRef = useRef<HTMLInputElement>(null);
  // focus state is handled visually by InputContainer via :focus-within

  const symbol = currencySymbol ?? settings?.currency ?? "USD";

  // Utility to get symbol from currency code
  const getSymbol = (code: string): string => {
    const map: Record<string, string> = {
      USD: t("Dollar"),
      EUR: t("Euro"),
      GBP: t("Pound"),
      IRR: t("Toman"),
    };
    return map[code] ?? code;
  };

  // Format raw numeric string with commas
  const formatNumber = (numStr: string) => {
    if (!numStr) return "";

    // Preserve decimal part if any
    const [intPart, decPart] = numStr.split(".");
    const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const formatted = decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
    return language === "fa" ? digits(formatted).replace(/,/g, "٬").replace(".", "٫") : formatted;
  };

  // Handle input change
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = parseDigits(e.target.value).replace(/[,٬]/g, "").replace(/٫/g, ".");

    // Allow only digits and optional decimal point
    const cleaned = raw.replace(/[^0-9.]/g, "");

    // If multiple decimals entered, keep first segment
    const parts = cleaned.split(".");
    const normalized = parts.length > 2 ? `${parts[0]}.${parts[1]}` : cleaned;

    onChangeValue(normalized);
  };

  // Keep caret at end on formatting changes
  useEffect(() => {
    const input = inputRef.current;
    if (input) {
      input.selectionStart = input.selectionEnd = input.value.length;
    }
  }, [value]);

  return (
    <div className={`w-full ${className}`.trim()}>
      <InputContainer
        rightAdornment={
          <span className="ms-2 text-ink-tertiary text-sm whitespace-nowrap font-normal">
            {getSymbol(symbol)}
          </span>
        }
      >
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          dir={value ? "ltr" : undefined}
          pattern="[0-9۰-۹,٬]*[.٫]?[0-9۰-۹]*"
          value={formatNumber(value)}
          onChange={handleChange}
          className={`w-full min-w-0 bg-transparent ${language === "fa" && value ? "text-right" : ""} outline-none text-ink-primary placeholder:text-ink-secondary ${value ? "font-medium text-ink-primary" : "font-normal text-ink-primary"}`}
          placeholder={t("Enter amount")}
          {...rest}
        />
      </InputContainer>
    </div>
  );
};
