import { ExpenseSummary } from "@/components/cards/ExpenseSummary";
import type { Calendar, Currency } from "@/contexts/SettingsContext";
import { useToday } from "@/hooks/useCalendarMonth";
import { useI18n } from "@/i18n/useI18n";

export function Preview({ currency, calendar }: { currency: Currency; calendar: Calendar }) {
  const { t } = useI18n();
  const today = useToday();

  return (
    <section>
      <h3 className="mb-2 text-sm text-ink-secondary">{t("Sample expense")}</h3>
      <div className="rounded-lg border border-border-subtle bg-surface-raised p-3 shadow-neumo">
        <ExpenseSummary
          expense={{
            title: t("Coffee"),
            amount: currency === "IRR" ? 85000 : 4.25,
            date: today,
          }}
          currency={currency}
          calendar={calendar}
          cardName={t("Main card")}
        />
      </div>
    </section>
  );
}
