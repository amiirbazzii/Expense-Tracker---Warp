import { useI18n } from "@/i18n/useI18n";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { appearance, percent } from "./CategoryMap";
import { assetKey, type Currency, type Portfolio } from "./model";
import type { Calendar } from "@/contexts/SettingsContext";

export function History({
  history,
  currency,
  calendar,
}: {
  history: Portfolio["history"];
  currency: Currency;
  calendar: Calendar;
}) {
  const { formatCurrency, formatDate, formatTime, t } = useI18n();
  const [selected, setSelected] = useState<number | null>(null);
  const last = history.length - 1;
  const index = selected ?? last;
  const { entry, total } = history[index];
  const money = (n: number) => formatCurrency(n, currency);
  const date = (i: number) => formatDate(history[i].entry.recordedAt, calendar);
  const card = "space-y-2 rounded-2xl border border-border-subtle bg-surface-app p-3";
  if (!last)
    return (
      <section className={card}>
        <h2 className="font-semibold">{t("Value history")}</h2>
        <p className="text-sm text-ink-secondary">
          {t("Your first value is saved. Record another update to see how your portfolio changes.")}
        </p>
      </section>
    );

  // A step represents a manual observation, including multiple on the same day.
  const max = history.reduce((n, point) => Math.max(n, point.total), 0) || 1;
  const x = (i: number) => 6 + (308 * i) / last;
  const y = (n: number) => 111 - (n / max) * 100;
  const line = history.map((point, i) => x(i) + "," + y(point.total)).join(" ");
  const values = new Map<string, { category: string; value: number }>();
  const bars = history.map(({ entry, total }, i) => {
    const key = assetKey(entry);
    if (entry.value) values.set(key, entry);
    else values.delete(key);
    return {
      i,
      segments: [...values.values()].map((v) => ({ name: v.category, share: v.value / total })),
    };
  });

  return (
    <>
      <section className={card}>
        <h2 className="font-semibold">{t("Value history")}</h2>
        <div className="flex items-center justify-between gap-2">
          <button
            aria-label={t("Previous update")}
            className="p-2 disabled:opacity-30"
            onClick={() => setSelected(index - 1)}
            disabled={!index}
          >
            <ChevronLeft size={19} />
          </button>
          <div className="min-w-0 text-center">
            <p className="break-words text-lg font-semibold">{money(total)}</p>
            <p className="text-xs text-ink-secondary">
              {date(index)} ·{" "}
              {formatTime(entry.recordedAt)}
            </p>
          </div>
          <button
            aria-label={t("Next update")}
            className="p-2 disabled:opacity-30"
            onClick={() => setSelected(index + 1)}
            disabled={index === last}
          >
            <ChevronRight size={19} />
          </button>
        </div>
        <div className="relative">
          <svg
            viewBox="0 0 320 120"
            className="w-full max-h-[16dvh] text-ink-success"
            preserveAspectRatio="none"
            aria-hidden
          >
            <defs>
              <linearGradient id="value-fill" x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="currentColor" stopOpacity=".2" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[11, 61, 111].map((h) => (
              <path key={h} d={`M6 ${h} H314`} stroke="var(--border-default)" strokeDasharray="3 4" />
            ))}
            <polygon points={"6,111 " + line + " 314,111"} fill="url(#value-fill)" />
            <polyline
              points={line}
              stroke="currentColor"
              strokeWidth="2.5"
              fill="none"
              strokeLinejoin="round"
            />
            <path d={`M${x(index)} 6 V111`} stroke="currentColor" strokeDasharray="3 3" />
            <circle
              cx={x(index)}
              cy={y(total)}
              r="5"
              fill="currentColor"
              stroke="var(--surface-raised)"
              strokeWidth="2"
            />
          </svg>
          <input
            dir="ltr" type="range"
            aria-label={t("Portfolio update")}
            min={0}
            max={last}
            value={index}
            aria-valuetext={date(index) + " · " + money(total)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0 focus-visible:opacity-100"
            onChange={(e) => setSelected(Number(e.target.value))}
          />
        </div>
        <div className="flex justify-between text-xs text-ink-secondary">
          <span>{date(0)}</span>
          <span>{date(last)}</span>
        </div>
      </section>
      <section className={card}>
        <h2 className="font-semibold">{t("Allocation history")}</h2>

        <AllocationLegend names={bars.flatMap((b) => b.segments.map((s) => s.name))} />
        {bars.reverse().map(({ i, segments }) => (
          <AllocationRow key={i} date={date(i)} segments={segments} />
        ))}
      </section>
    </>
  );
}

export function AllocationLegend({ names }: { names: string[] }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {[...new Set(names)].map((name) => (
        <span key={name} className="flex min-w-0 items-center gap-1">
          <span
            className="size-2.5 shrink-0 rounded-full"
            style={{ background: appearance(name).color }}
          />
          <span className="truncate">{name}</span>
        </span>
      ))}
    </div>
  );
}
export function AllocationRow({
  date,
  segments,
}: {
  date: string;
  segments: { name: string; share: number }[];
}) {
  const { digits, t } = useI18n();
  return (
    <div className="flex items-center gap-3">
      <span className="w-20 shrink-0 text-xs tabular-nums">{date}</span>
      <div className="flex h-6 flex-1 overflow-hidden rounded-lg bg-surface-sunken">
        {!segments.length && <span className="m-auto text-xs text-ink-secondary">{t("Empty")}</span>}
        {segments.map(({ name, share }, index) => (
          <span
            key={index}
            style={{ width: share * 100 + "%", background: appearance(name).color }}
            className="grid place-items-center overflow-hidden text-xs font-medium text-[#18222b]"
            title={name + " · " + digits(percent(share))}
          >
            <span className="sr-only">{name}</span>
            <span className={share < 0.23 ? "sr-only" : ""}>{digits(percent(share))}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
