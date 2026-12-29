import { useI18n } from "@/i18n/useI18n";
import { useAndroidBack } from "@/hooks/useAndroidBack";
import { useDeferredValue, useMemo, useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import type { useExpenseForm } from "@/hooks/useExpenseForm";
import { normalizeSearch, searchPurchase, type PurchaseOption } from "@/lib/refunds";

export type RefundLink = NonNullable<ReturnType<typeof useExpenseForm>["link"]>;
const PAGE = 6;

export function PurchasePicker({ link }: { link: RefundLink }) {
  const { formatCurrency, formatDate, t } = useI18n();
  const { settings } = useSettings();
  const [search, setSearch] = useState<string>();
  const [page, setPage] = useState(0);
  const query = useDeferredValue(normalizeSearch(search ?? ""));
  const { choices, selected, best, id, problem, date, amount } = link;
  const money = (v: number) => formatCurrency(v, settings?.currency ?? "USD");
  const day = (v: number) => formatDate(v, settings?.calendar ?? "gregorian");
  const searching = search !== undefined;
  useAndroidBack(searching, () => { setPage(0); setSearch(undefined); });
  const results = useMemo(() => {
    if (!searching) return [];
    const matches: PurchaseOption[] = [];
    let skipped = 0;
    for (const option of choices.values()) {
      if (option.row._id === id || option.row.date > date || option.available < amount ||
          !searchPurchase(option, query)) continue;
      if (skipped++ < page * PAGE) continue;
      matches.push(option);
      if (matches.length > PAGE) break;
    }
    return matches;
  }, [searching, query, choices, page, date, amount, id]);

  function choose(value: string) {
    link.select(value);
    setSearch(undefined);
    setPage(0);
  }
  function option({ row, available, card }: PurchaseOption) {
    const checked = row._id === id;
    return (
      <label key={row._id} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 ${checked ? "border-ink-link bg-surface-hover" : "border-border-subtle"}`}>
        <input type="radio" name="purchase" className="mt-1" checked={checked}
          onChange={() => choose(row._id)} />
        <span className="min-w-0 grow text-xs text-ink-secondary">
          <span className="flex justify-between gap-2 text-sm font-medium text-ink-primary">
            <span className="truncate">{row.title}</span>
            <span className="whitespace-nowrap">{money(row.amount)}</span>
          </span>
          <span className="mt-1 block">{[day(row.date), card].filter(Boolean).join(" · ")}</span>
          <span className="block break-words">{[...row.category, ...row.for].join(" · ")}</span>
          {available < row.amount && <span className="block">{t("Remaining")} {money(available)}</span>}
        </span>
      </label>
    );
  }

  const action = "min-h-10 text-sm font-medium text-ink-link";
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-semibold text-ink-primary">{t("Linked purchase")}</legend>
      {selected && option(selected)}
      {problem && <p role="alert" className="text-sm text-danger-text">{problem}</p>}
      {!searching && !selected && best.map(option)}
      {searching ? <>
        <input type="search" aria-label={t("Search purchases")} placeholder={t("Title, amount, card or category")}
          className="w-full rounded-xl border border-border-subtle bg-surface-app p-3 text-base text-ink-primary"
          value={search} onChange={e => { setPage(0); setSearch(e.target.value); }}
          onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }} />
        {results.slice(0, PAGE).map(option)}
        {!results.length && <p className="text-sm text-ink-secondary">{t("No eligible purchases found.")}</p>}
        <div className="flex justify-between gap-3">
          {!!page && <button type="button" className={action} onClick={() => setPage(page - 1)}>{t("Previous")}</button>}
          {results.length > PAGE && <button type="button" className={action} onClick={() => setPage(page + 1)}>{t("Next")}</button>}
          <button type="button" className={action} onClick={() => { setPage(0); setSearch(undefined); }}>{t("Close search")}</button>
        </div>
      </> : choices.size > 0 ? (
        <button type="button" className={action} onClick={() => setSearch("")}>{t("Search other expenses")}</button>
      ) : <p className="text-sm text-ink-secondary">{t("No eligible purchases found.")}</p>}
      <label className="flex min-h-10 items-center gap-2 text-sm text-ink-primary">
        <input type="radio" name="purchase" checked={!id} onChange={() => choose("")} />
        {t("Continue without linking")}
      </label>
      <p className="text-xs leading-5 text-ink-secondary">
        {selected ? t("Reduces spending on {date} using this purchase’s categories and people.", { date: day(selected.row.date) })
          : t("Reduces spending on the refund date.")}  {t("The selected card is credited on the refund date.")}</p>
    </fieldset>
  );
}
