"use client";

import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";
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
import styles from "./onboarding.module.css";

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
  const previousStep = useRef(step);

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

  useLayoutEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  function goTo(next: SetupStep) {
    setError("");
    rememberStep(userId, next);
    setStep(next);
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
    <main className="flex min-h-dvh flex-col bg-surface-page px-4 text-ink-primary">
      <form className={`${styles.setup} m-auto flex w-full max-w-md flex-col`} onSubmit={advance}>
        <Image
          src="/logo.webp"
          width={80}
          height={80}
          alt=""
          unoptimized
          loading="eager"
          className={`${styles.wallet} mx-auto`}
        />

        <div key={step} className={`${styles.step} flex flex-1 flex-col`}>
          <div className="text-center">
            <h1
              className="text-3xl font-extrabold outline-none max-[370px]:text-2xl"
              ref={heading}
              tabIndex={-1}
              aria-describedby="setup-progress"
            >
              {step === "preferences" ? t("Welcome to Spendly") : t("How do you pay?")}
            </h1>
            <p className="mt-2 text-balance text-sm leading-5 text-ink-secondary">
              {step === "preferences"
                ? t("Log income and expenses in Add. See totals by category in Report.")
                : t("Name your card or choose Cash. Tap + to add another payment method.")}
            </p>
          </div>

          <fieldset
            disabled={saving}
            className="min-w-0 space-y-3"
            aria-label={step === "preferences" ? t("Preferences") : t("Cards")}
          >
            {step === "preferences" ? (
              <>
                <SettingsCard>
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
        </div>

        <div className={`${styles.actions} flex flex-col`}>
          {error && <p className="text-center text-sm text-danger-text" role="alert">{error}</p>}
          <div className="flex items-center justify-center gap-1.5">
            <span className="sr-only" id="setup-progress">
              {t("Step {current} of {total}", { current: index + 1, total: steps.length })}
            </span>
            {steps.map((item) => (
              <span
                key={item}
                aria-hidden="true"
                className={`h-1.5 rounded-full motion-safe:transition-[width,background-color] motion-safe:duration-300 ${
                  step === item ? "w-6 bg-accent" : "w-1.5 bg-border-strong"
                }`}
              />
            ))}
          </div>
          <div className="flex gap-3">
            {step === "cards" && (
              <Button
                type="button"
                size="medium"
                buttonType="icon"
                icon={<ArrowLeft />}
                aria-label={t("Go back")}
                disabled={saving}
                onClick={goBack}
              />
            )}
            <Button
              type="submit"
              size="medium"
              className="flex-1"
              loading={saving}
              disabled={!ready || (step === "cards" && (!hasCard || !!invalidCard))}
            >
              {step === "preferences" ? t("Continue") : t("Start tracking")}
            </Button>
          </div>
        </div>
      </form>
    </main>
  );
}
