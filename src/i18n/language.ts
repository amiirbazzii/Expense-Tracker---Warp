import type { Language } from "@/contexts/SettingsContext";

export type Locale = NonNullable<Language>;
const languageKey = "spendly-language";
let inMemory: Locale | undefined;

// A device hint for the static shell and signed-out pages. Once loaded, the
// account's offline-first settings take precedence.
export function deviceLanguage(): Locale {
  if (inMemory) return inMemory;
  try {
    return localStorage.getItem(languageKey) === "fa" ? "fa" : "en";
  } catch {
    return "en";
  }
}

export function setDeviceLanguage(language: Locale) {
  try {
    localStorage.setItem(languageKey, language);
    inMemory = undefined;
  } catch {
    // Storage may be blocked. Keep the current tab usable.
    inMemory = language;
  }
  window.dispatchEvent(new Event(languageKey));
}

export function subscribeLanguage(listener: () => void) {
  window.addEventListener(languageKey, listener);
  return () => window.removeEventListener(languageKey, listener);
}

export const languageInitScript = `try {
  if (localStorage.getItem("${languageKey}") === "fa") {
    document.documentElement.lang = "fa";
    document.documentElement.dir = "rtl";
  }
} catch {}`;
