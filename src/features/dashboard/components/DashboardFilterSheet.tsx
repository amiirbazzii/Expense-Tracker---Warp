"use client";

import { useI18n } from "@/i18n/useI18n";
import { useId, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { CalendarDays, Check, Search, Tag, Users, Wallet, X } from "lucide-react";
import { BottomSheet } from "@/components/BottomSheet";
import { CustomDatePicker } from "@/components/CustomDatePicker";
import { CurrencyInput } from "@/components/CurrencyInput";
import type { Calendar, Currency } from "@/contexts/SettingsContext";
import { getExpenseCategoryNames, getExpenseForValues } from "@/utils/dashboard";
import {
  emptyFilters,
  filterRange,
  filterRows,
  inRange,
  isReportable,
  periods,
  type DashboardFilters,
  type DashboardRow,
  type DatePreset,
  type Mode,
} from "../filters";

export type { DashboardFilters, DatePreset } from "../filters";

interface DashboardFilterSheetProps {
  open: boolean;
  onClose: () => void;
  mode: Mode;
  rows: DashboardRow[];
  calendar: Calendar;
  currency: Currency;
  today: number;
  initial: DashboardFilters;
  onApply: (filters: DashboardFilters) => void;
}

const heading = "flex items-center gap-2 text-sm font-medium text-ink-primary";
const option = "min-h-10 rounded-field border px-2 text-xs font-medium transition-colors";
const selected = "border-accent bg-accent text-accent-foreground";
const inactive =
  "border-border-default text-ink-secondary hover:bg-surface-hover hover:text-ink-primary";

function Choices({
  label,
  choices,
  values,
  onChange,
}: {
  label: "Category" | "For";
  choices: string[];
  values: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const Icon = label === "For" ? Users : Tag;
  // Keep active choices removable even when the user changes the period or card.
  const options = Array.from(new Set([...choices, ...values]));
  const visible = expanded ? options : options.filter((name, i) => i < 5 || values.includes(name));

  return (
    <fieldset className="min-w-0">
      <legend className="mb-3 w-full">
        <span className="flex items-center justify-between gap-2">
          <span className={heading}>
            <Icon size={16} />
            {t(label)}
          </span>
          <span className="text-xs text-ink-secondary">
            {values.length ? t("{count} selected", { count: values.length }) : t("All")}
          </span>
        </span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {visible.map((name) => {
          const active = values.includes(name);
          return (
            <button
              key={name}
              type="button"
              aria-pressed={active}
              onClick={() =>
                onChange(active ? values.filter((v) => v !== name) : [...values, name])
              }
              className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-2 text-sm transition-colors ${active ? selected : inactive}`}
            >
              {active && <Check size={14} className="shrink-0" />}
              <span className="wrap-anywhere" dir="auto">
                {name}
              </span>
            </button>
          );
        })}
        {options.length === 0 && (
          <p className="text-sm text-ink-secondary">
            {label === "For" ? t("No people in this period") : t("No categories in this period")}
          </p>
        )}
        {(expanded || visible.length < options.length) && (
          <button
            type="button"
            className="px-2 py-2 text-sm font-medium text-ink-link"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
          >
            {expanded ? t("Show less") : t("+{count} more", { count: options.length - visible.length })}
          </button>
        )}
      </div>
    </fieldset>
  );
}

function FilterEditor({
  formId,
  rows,
  initial,
  mode,
  calendar,
  currency,
  today,
  onApply,
  onClose,
}: DashboardFilterSheetProps & { formId: string }) {
  const { formatCurrency, formatDate, t } = useI18n();
  // The month reached with the arrows has a fixed start. Reserve the draft
  // dates for Custom so visiting that month doesn't overwrite a chosen day.
  const [draft, setDraft] = useState(() =>
    initial.datePreset === "month" ? { ...initial, start: undefined } : initial,
  );
  const [min, setMin] = useState(initial.minAmount?.toString() ?? "");
  const [max, setMax] = useState(initial.maxAmount?.toString() ?? "");
  const { datePreset, end } = draft;
  const start = datePreset === "month" ? initial.start : draft.start;
  const custom = datePreset === "custom";
  const filters: DashboardFilters = {
    datePreset,
    start: custom || datePreset === "month" ? start : undefined,
    end: custom ? end : undefined,
    categories: draft.categories,
    forValues: mode === "expenses" ? draft.forValues : undefined,
    query: draft.query?.trim() || undefined,
    minAmount: min ? Number(min) : undefined,
    maxAmount: max ? Number(max) : undefined,
  };
  const range = useMemo(
    () => filterRange({ datePreset, start, end }, calendar, today),
    [datePreset, start, end, calendar, today],
  );
  const dateError =
    custom && !(range.start <= range.end)
      ? start === undefined || end === undefined
        ? t("Choose a start and end date.")
        : t("Start must be on or before end.")
      : "";
  const amountError = [min, max].some((v) => !Number.isFinite(Number(v)) || Number(v) < 0)
    ? t("Enter a valid amount.")
    : min && max && Number(min) > Number(max)
      ? t("Minimum cannot exceed maximum.")
      : "";
  const invalid = Boolean(dateError || amountError);
  const periodRows = useMemo(
    () => rows.filter((row) => isReportable(row) && inRange(row, range)),
    [rows, range],
  );
  const categories = useMemo(() => getExpenseCategoryNames(periodRows), [periodRows]);
  const people = useMemo(() => getExpenseForValues(periodRows), [periodRows]);
  const matches = invalid ? [] : filterRows(periodRows, filters);
  const total = matches.reduce((sum, row) => sum + row.amount, 0);

  function choosePeriod(preset: DatePreset) {
    setDraft({ ...draft, datePreset: preset });
  }

  return (
    <form
      id={formId}
      className="flex min-h-0 flex-col"
      noValidate
      onReset={() => {
        setDraft(emptyFilters);
        setMin("");
        setMax("");
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (invalid) return;
        onApply(custom ? { ...filters, ...range } : filters);
        onClose();
      }}
    >
      <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-4 pt-3 pb-5">
        <div className="flex min-h-12 items-center gap-2.5 rounded-field border border-border-default bg-surface-field px-3 focus-within:border-accent">
          <Search className="shrink-0 text-ink-secondary" size={18} />
          <input
            aria-label={t("Search transactions")}
            placeholder={mode === "expenses" ? t("Search expenses") : t("Search income or notes")}
            className="min-w-0 flex-1 bg-transparent text-base text-ink-primary outline-none placeholder:text-ink-secondary"
            value={draft.query ?? ""}
            onChange={(event) => setDraft({ ...draft, query: event.target.value })}
          />
          {draft.query && (
            <button
              type="button"
              aria-label={t("Clear search")}
              className="p-2 text-ink-secondary"
              onClick={() => setDraft({ ...draft, query: "" })}
            >
              <X size={16} />
            </button>
          )}
        </div>

        <fieldset className="min-w-0">
          <legend className={`${heading} mb-3`}>
            <CalendarDays size={16} />
            {t("Time period")}
          </legend>
          <div className="grid grid-cols-2 min-[360px]:grid-cols-3 gap-2">
            {initial.datePreset === "month" && initial.start !== undefined && (
              <button
                type="button"
                className={`col-span-full ${option} ${datePreset === "month" ? selected : inactive}`}
                aria-pressed={datePreset === "month"}
                onClick={() => choosePeriod("month")}
              >
                {formatDate(initial.start, calendar, "MMMM yyyy")}
              </button>
            )}
            {(Object.keys(periods) as Array<keyof typeof periods>).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={datePreset === key}
                onClick={() => choosePeriod(key)}
                className={`${option} ${datePreset === key ? selected : inactive}`}
              >
                {t(periods[key])}
              </button>
            ))}
          </div>
          {custom && (
            <div className="mt-3 space-y-2">
              {(["start", "end"] as const).map((key) => {
                const value = draft[key];
                const label = key === "start" ? t("Start") : t("End");
                return (
                  <div key={key} className="flex items-center gap-3">
                    <span className="w-12 shrink-0 text-sm text-ink-secondary">{label}</span>
                    <CustomDatePicker
                      label={key === "start" ? t("Select start date") : t("Select end date")}
                      value={value === undefined ? "" : format(value, "yyyy-MM-dd")}
                      onChange={(day) =>
                        setDraft({ ...draft, [key]: day ? parseISO(day).getTime() : undefined })
                      }
                    />
                  </div>
                );
              })}
              {dateError && (
                <p role="alert" className="text-xs text-danger-text">
                  {dateError}
                </p>
              )}
            </div>
          )}
        </fieldset>

        <fieldset className="min-w-0">
          <legend className={`${heading} mb-3`}>
            <Wallet size={16} />
            {t("Amount")}
            <span className="text-xs font-normal text-ink-secondary">
              {currency === "IRR" ? t("Toman") : currency}
            </span>
          </legend>
          <div className="grid grid-cols-2 gap-2">
            <CurrencyInput
              aria-label={t("Minimum amount")}
              placeholder={t("Min")}
              currencySymbol=""
              value={min}
              onChangeValue={setMin}
            />
            <CurrencyInput
              aria-label={t("Maximum amount")}
              placeholder={t("Max")}
              currencySymbol=""
              value={max}
              onChangeValue={setMax}
            />
          </div>
          {amountError && (
            <p role="alert" className="mt-2 text-xs text-danger-text">
              {amountError}
            </p>
          )}
        </fieldset>

        <Choices
          label="Category"
          choices={categories}
          values={draft.categories}
          onChange={(categories) => setDraft({ ...draft, categories })}
        />
        {mode === "expenses" && (
          <Choices
            label="For"
            choices={people}
            values={draft.forValues ?? []}
            onChange={(forValues) => setDraft({ ...draft, forValues })}
          />
        )}
      </div>

      <div className="flex shrink-0 items-center gap-3 border-t border-border-subtle px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="min-w-0 flex-1" aria-live="polite">
          {invalid ? (
            <p className="text-sm text-ink-secondary">{t("Check filters")}</p>
          ) : (
            <>
              <p className="text-xs text-ink-secondary">
                {t(matches.length === 1 ? "{count} result" : "{count} results", { count: matches.length })}
              </p>
              <p className="wrap-anywhere text-sm font-semibold text-ink-primary">
                {formatCurrency(total, currency)}
              </p>
            </>
          )}
        </div>
        <button
          type="submit"
          disabled={invalid}
          className="min-h-12 w-1/2 rounded-xl bg-accent px-3 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-40"
        >
          {t("Apply filters")}
        </button>
      </div>
    </form>
  );
}

export function DashboardFilterSheet(props: DashboardFilterSheetProps) {
  const { t } = useI18n();
  const formId = useId();
  return (
    <BottomSheet
      open={props.open}
      onClose={props.onClose}
      title={props.mode === "expenses" ? t("Filter expenses") : t("Filter income")}
      contentClassName="flex max-h-[calc(92dvh-73px)] flex-col"
      leftAction={
        <button type="reset" form={formId} className="min-h-11 text-sm font-medium text-ink-link">
          {t("Reset")}
        </button>
      }
    >
      <FilterEditor {...props} formId={formId} />
    </BottomSheet>
  );
}

export default DashboardFilterSheet;
