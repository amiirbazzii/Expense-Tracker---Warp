"use client";

import { setDeviceLanguage } from "@/i18n/language";
import { toast } from "sonner";
import { useSettings } from "@/contexts/SettingsContext";
import { useI18n } from "@/i18n/useI18n";
import { PreferenceSelect } from "./settings/PreferenceSelect";

const options = [
  { value: "en", lang: "en", label: "English" },
  { value: "fa", lang: "fa", label: "فارسی" },
];

interface LanguageSelectProps {
  compact?: boolean;
  onLanguageChange?: (language: "fa" | "en") => Promise<void>;
}

export function LanguageSelect({ compact = false, onLanguageChange }: LanguageSelectProps) {
  const { t, language } = useI18n();
  const { updateSettings } = useSettings();

  return (
    <PreferenceSelect
      compact={compact}
      label={t("Language")}
      value={language}
      options={options}
      onChange={async (value) => {
        if (value !== "en" && value !== "fa") return;
        if (onLanguageChange) return onLanguageChange(value);
        if (compact) {
          setDeviceLanguage(value);
          return;
        }
        try {
          await updateSettings({ language: value });
        } catch {
          toast.error(t("Could not save your language preference."));
        }
      }}
    />
  );
}
