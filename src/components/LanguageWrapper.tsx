"use client";

import { useLayoutEffect, useSyncExternalStore, type ReactNode } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { deviceLanguage, setDeviceLanguage, subscribeLanguage } from "@/i18n/language";
import { LanguageContext } from "@/i18n/useI18n";
import { PersianFontDetector } from "./PersianFontDetector";

export function LanguageWrapper({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const device = useSyncExternalStore(subscribeLanguage, deviceLanguage, () => null);
  const saved = settings?.language;
  const language = saved === "fa" || saved === "en" ? saved : (device ?? "en");

  useLayoutEffect(() => {
    // Don't overwrite the pre-paint hint while React hydrates the static shell.
    if (!device) return;
    const root = document.documentElement;
    root.lang = language;
    root.dir = language === "fa" ? "rtl" : "ltr";
    if (device !== language) setDeviceLanguage(language);
    document.title = language === "fa" ? "اسپندلی | مدیریت هزینه‌ها" : "Spendly - Expense Tracker";

    const syncAndroid = () => {
      window.spendlySmsPort?.postMessage(JSON.stringify({ action: "language", language }));
    };
    syncAndroid();
    window.addEventListener("spendly:sms-ready", syncAndroid);
    return () => window.removeEventListener("spendly:sms-ready", syncAndroid);
  }, [device, language]);

  return (
    <LanguageContext.Provider value={language}>
      <PersianFontDetector>{children}</PersianFontDetector>
    </LanguageContext.Provider>
  );
}
