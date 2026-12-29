"use client";

import { useI18n } from "@/i18n/useI18n";
import { useSettings } from "@/contexts/SettingsContext";
import { CalendarPicker } from "./date-pickers/CalendarPicker";

interface CustomDatePickerProps {
  value: string;
  onChange: (date: string) => void;
  label: string;
}

export function CustomDatePicker(props: CustomDatePickerProps) {
  const { language } = useI18n();
  const { settings } = useSettings();
  const isJalali = settings?.calendar === "jalali";

  return <CalendarPicker key={language + settings?.calendar} jalali={isJalali} {...props} />;
}
