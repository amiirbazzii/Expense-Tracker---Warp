"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { LanguageSelect } from "@/components/LanguageSelect";
import { CurrencyAndCalendar } from "@/components/settings/CurrencyAndCalendar";
import { SettingsCard } from "@/components/settings/SettingsCard";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings, type Calendar, type Currency } from "@/contexts/SettingsContext";
import { useAndroidBack } from "@/hooks/useAndroidBack";
import { useLocalData } from "@/hooks/useLocalData";
import { setDeviceLanguage } from "@/i18n/language";
import { useI18n } from "@/i18n/useI18n";
import { pendingStep, rememberStep, type SetupStep } from "@/lib/onboarding";
import { localDataStore } from "@/lib/store";
import { Preview } from "./Preview";
import { CardNames, cardProblem } from "./SetupFields";
import { EntryHeader } from "../EntryHeader";

const steps: SetupStep[] = ["preferences", "cards"];

export default function Onboarding() {
  const { user } = useAuth();
  return user ? <Setup key={user._id} userId={user._id} /> : null;
}

function Setup({ userId }: { userId: string }) {
  const { t, language } = useI18n();
  const { settings, updateSettings, isLoading } = useSettings();
  const { cards, isLoading: loadingCards } = useLocalData();
  const [step, setStep] = useState<SetupStep>(() => pendingStep(userId) ?? "preferences");
  const [chosenCurrency, setCurrency] = useState<Currency>();
  const [chosenCalendar, setCalendar] = useState<Calendar>();
  const [editedName, setDraft] = useState<string>();
  const [names, setNames] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  const currency = chosenCurrency ?? settings?.currency ?? (language === "fa" ? "IRR" : "USD");
  const calendar = chosenCalendar ?? settings?.calendar ?? (language === "fa" ? "jalali" : "gregorian");
  const active = cards.filter((card) => !card.isArchived).map((card) => card.cardName);
  const draft = editedName ?? (active.length ? "" : t("Main card"));
  // The store publishes each card as it is saved. Keep it in just one list.
  const existing = saving ? active.filter((name) => name !== draft.trim() && !names.includes(name)) : active;
  const ready = !loadingCards && !isLoading;
  const hasCard = !!(existing.length || names.length || draft.trim());
  const invalidCard = cardProblem(draft, [...existing, ...names]);
  const index = steps.indexOf(step);

  function goTo(next: SetupStep) {
    setError("");
    rememberStep(userId, next);
    setStep(next);
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }

  function goBack() {
    if (!saving && index > 0) goTo(steps[index - 1]);
  }

  useAndroidBack(index > 0 || saving, goBack);

  async function switchLanguage(next: "en" | "fa") {
    if (!settings) {
      setDeviceLanguage(next);
      return;
    }
    setError("");
    setSaving(true);
    try {
      await updateSettings({ language: next });
    } catch {
      setError(t("Could not save your language preference."));
    } finally {
      setSaving(false);
    }
  }

  async function advance(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!ready || (step === "cards" && (!hasCard || invalidCard))) return;

    setSaving(true);
    setError("");
    if (step === "preferences") {
      try {
        await updateSettings({ currency, calendar, language });
        goTo("cards");
      } catch {
        setError(t("Could not save your preferences. Please try again."));
      } finally {
        setSaving(false);
      }
      return;
    }

    const remaining = draft.trim() ? [...names, draft.trim()] : [...names];
    setDraft(draft);
    try {
      // Each write is durable on its own. If a later card fails, only offer
      // the unsaved names on retry, including after a store refresh.
      while (remaining.length) {
        const saved = localDataStore.getSnapshot().cards.filter((card) => !card.isArchived);
        if (!cardProblem(remaining[0], saved.map((card) => card.cardName))) {
          await localDataStore.addCard(remaining[0]);
        }
        remaining.shift();
      }
      rememberStep(userId, null);
      window.history.replaceState(null, "", "/add");
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch {
      setDraft(remaining.pop() ?? "");
      setNames(remaining);
      setError(t("There was an error saving your cards. Please try again."));
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-surface-page text-ink-primary">
      <EntryHeader
        title={t("Account setup")}
        onBack={step === "cards" ? goBack : undefined}
        right={
          <span className="text-sm text-ink-secondary">
            {t("Step {current} of {total}", { current: index + 1, total: steps.length })}
          </span>
        }
      />
      <form className="mx-auto max-w-md space-y-5 px-4 pt-[92px] pb-8" onSubmit={advance}>
        <div>
          <h2 className="text-2xl font-medium outline-none" ref={heading} tabIndex={-1} aria-live="polite">
            {step === "preferences" ? t("Welcome to Spendly") : t("How do you pay?")}
          </h2>
          <p className="mt-1 text-sm font-light leading-5 text-ink-secondary">
            {step === "preferences"
              ? t("Use Add to record income and expenses. Open Report to see your spending by category.")
              : t("Name your card or choose Cash. Tap + to add another payment method.")}
          </p>
        </div>

        <fieldset key={step} disabled={saving} className="min-w-0 space-y-4">
          {step === "preferences" ? (
            <>
              <SettingsCard title={t("Preferences")}>
                <LanguageSelect onLanguageChange={switchLanguage} />
                <div className="my-1 border-t border-border-subtle" />
                <CurrencyAndCalendar
                  currency={currency}
                  calendar={calendar}
                  onCurrencyChange={setCurrency}
                  onCalendarChange={setCalendar}
                />
              </SettingsCard>
              <Preview currency={currency} calendar={calendar} />
            </>
          ) : (
            <CardNames existing={existing} names={names} setNames={setNames} draft={draft} setDraft={setDraft} />
          )}
        </fieldset>

        {error && <p className="text-sm text-danger-text" role="alert">{error}</p>}
        <Button
          type="submit"
          className="w-full"
          loading={saving}
          disabled={!ready || (step === "cards" && (!hasCard || !!invalidCard))}
        >
          {step === "preferences" ? t("Continue") : t("Start tracking")}
        </Button>
      </form>
    </main>
  );
}
