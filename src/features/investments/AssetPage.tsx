import { useI18n } from "@/i18n/useI18n";
import { CurrencyInput } from "@/components/CurrencyInput";
import { useState } from "react";
import { ArrowLeft, Pencil } from "lucide-react";
import { HeaderRow } from "@/components/HeaderRow";
import { AllocationLegend, AllocationRow } from "./History";
import { Button } from "@/components/Button";
import { appLink } from "@/lib/appNavigation";
import type { Calendar } from "@/contexts/SettingsContext";
import { localDataStore } from "@/lib/store";
import { appearance, CategoryMap, selectedIcon } from "./CategoryMap";
import { InvestmentForm, HoldingForm } from "./InvestmentForm";
import {
  assetKey,
  holdingsTotal,
  parseAmount,
  quantityText,
  valuationError,
  type Valuation,
} from "./model";

export function AssetPage({
  current,
  items,
  records,
  calendar,
}: {
  current: Valuation;
  items: Valuation[];
  records: Valuation[];
  calendar: Calendar;
}) {
  const { errorText, formatCurrency, formatDate, formatTime, t } = useI18n();
  const [edit, setEdit] = useState<number | "category" | null>(null);
  const [amount, setAmount] = useState(String(current.value));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { category, currency, holdings } = current;
  const { Icon, color } = appearance(category, current.icon);
  const money = (n: number) => formatCurrency(n, currency);
  const priced = holdings
    .flatMap((h, i) =>
      h.value
        ? [
            {
              category: h.name,
              assetKey: String(i),
              currency,
              value: h.value,
              recordedAt: current.recordedAt,
              holdings: [],
            },
          ]
        : [],
    )
    .sort((a, b) => b.value - a.value);
  const sum = holdingsTotal(holdings);
  const remaining = Math.round((current.value - sum) * 100) / 100;
  // Keep the unallocated portion visible so the tiles always add up to 100%.
  if (remaining && priced.length)
    priced.push({
      category: t("Unspecified"),
      assetKey: "rest",
      currency,
      value: remaining,
      recordedAt: current.recordedAt,
      holdings: [],
    });
  const changes = records.map((record) => {
    const segments = record.holdings.flatMap((h) =>
      h.value ? [{ name: h.name, share: h.value / record.value }] : [],
    );
    const rest = Math.round((record.value - holdingsTotal(record.holdings)) * 100) / 100;
    if (rest > 0)
      segments.push({
        name: segments.length ? t("Unspecified") : record.category,
        share: rest / record.value,
      });
    return { record, segments };
  });
  async function save() {
    const value = parseAmount(amount);
    const entry = {
      category,
      currency,
      value,
      holdings,
      assetKey: assetKey(current),
      ...(current.icon && { icon: current.icon }),
    };
    const message = valuationError(entry);
    if (message || !value) return setError(errorText(message, t("Enter a positive total.")));
    setBusy(true);
    try {
      await localDataStore.recordInvestment(entry);
    } catch {
      setError(t("Could not save this update. Try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <HeaderRow
        left={
          <a {...appLink("/investments")} className="flex items-center gap-2 py-3 font-medium">
            <ArrowLeft size={20} />
            {t("Portfolio")}
          </a>
        }
        right={
          <Button size="small" variant="secondary" onClick={() => setEdit("category")}>
            <Pencil size={14} className="me-2" />
            {t("Edit asset")}
          </Button>
        }
      />
      <main
        inert={edit !== null}
        className="mx-auto max-w-md space-y-6 px-4 pt-[92px] pb-6 text-ink-primary"
      >
        <section className="flex items-center gap-3">
          <span
            className="grid size-14 shrink-0 place-items-center rounded-2xl text-[#18222b]"
            style={{ backgroundColor: color }}
          >
            <Icon size={27} />
          </span>
          <div className="min-w-0 break-words">
            <h1 className="text-base font-medium">{category}</h1>
            <p className="text-2xl font-semibold">{money(current.value)}</p>
          </div>
        </section>
        {!holdings.length ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
            className="space-y-3"
          >
            <label className="block text-sm font-medium">
              {t("New value")}
              <CurrencyInput
                className="mt-2 text-base"
                aria-label={t("New value")}
                currencySymbol={currency}
                value={amount}
                onChangeValue={(value) => {
                  setAmount(value);
                  setError("");
                }}
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-danger-text">
                {error}
              </p>
            )}
            <Button
              size="medium"
              className="w-full"
              loading={busy}
              disabled={parseAmount(amount) === current.value}
            >
              {t("Save update")}
            </Button>
          </form>
        ) : null}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t("Holdings")}</h2>
            <Button size="small" variant="secondary" onClick={() => setEdit(holdings.length)}>
              {t("Add holding")}
            </Button>
          </div>
          {priced.length > 0 && (
            <CategoryMap
              expanded
              items={priced}
              total={current.value}
              select={(_, item) =>
                setEdit(item.assetKey === "rest" ? "category" : Number(item.assetKey))
              }
            />
          )}
          {holdings.map(
            (h, i) =>
              h.value === undefined && (
                <button
                  key={i}
                  className="flex w-full items-center justify-between gap-3 rounded-xl bg-surface-sunken p-4 text-start"
                  onClick={() => setEdit(i)}
                >
                  <span className="min-w-0 break-words">
                    <strong className="block">{h.name}</strong>
                    {quantityText(h.quantity)} {h.unit}
                  </span>
                  <span className="shrink-0 text-sm">{t("Add value")}</span>
                </button>
              ),
          )}
        </section>
        <section className="space-y-2 rounded-2xl border border-border-subtle bg-surface-app p-3">
          <h2 className="font-semibold">{t("Change history")}</h2>
          <AllocationLegend names={changes.flatMap((c) => c.segments.map((s) => s.name))} />
          {changes.map(({ record: r, segments }, i) => (
            <details key={i}>
              <summary className="cursor-pointer list-none">
                <AllocationRow date={formatDate(r.recordedAt, calendar)} segments={segments} />
                <div className="mt-1 flex justify-between text-xs text-ink-secondary">
                  <span>{formatTime(r.recordedAt, true)}</span>
                  <span>{r.value ? money(r.value) : t("Removed")}</span>
                </div>
              </summary>
              <div className="mt-2 space-y-1 rounded-xl bg-surface-sunken p-3 text-sm">
                <p>
                  {r.category} · {selectedIcon(r.category, r.icon).name}
                </p>
                {r.holdings.map((h, j) => (
                  <p key={j} className="break-words">
                    {[h.name, quantityText(h.quantity), h.unit, h.value && money(h.value)]
                      .filter(Boolean)
                      .join(" ")}
                  </p>
                ))}
              </div>
            </details>
          ))}
        </section>
      </main>
      {edit === "category" && (
        <InvestmentForm
          current={current}
          initial={category}
          items={items}
          currency={currency}
          close={() => setEdit(null)}
          onRemoved={() => window.history.replaceState(null, "", "/investments")}
        />
      )}
      {typeof edit === "number" && (
        <HoldingForm current={current} index={edit} close={() => setEdit(null)} />
      )}
    </>
  );
}
