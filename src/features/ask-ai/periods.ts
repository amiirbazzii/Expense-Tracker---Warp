import moment from "jalali-moment";
import { z } from "zod";
import type { Parse } from "./answer";

export function normalize(s: string) {
  return s
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u064b-\u065f\u200c]/g, "")
    .trim();
}

export function digits(text: string) {
  return text
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) & 15))
    .replace(/٫/g, ".");
}

// Match rolling windows before single-day words such as "including today".
export const rollingDays =
  /(?:(\d+)\s*روز (?:اخیر|گذشته|آخر)|(?:last|past) (\d+) days?)(?: با احتساب امروز| including today)?/;
const months =
  "فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند".split(
    " ",
  );
export const persianRange = new RegExp(
  "از (\\d{1,2}) تا (\\d{1,2}) (" + months.join("|") + ") (1[34]\\d\\d)(?!\\d)",
);

export const simpleDate =
  /این ماه|ماه (?:قبل|گذشته|پیش|جاری)|امروز|دیروز|\b(?:(?:this|last|previous) month|today|yesterday)\b/;

export type Period = { start: number; end: number; label: string };
export type Periods = { current: Period; previous?: Period };
type Input = Omit<Parameters<Parse>[0], "stage">;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const quoted = z.object({
  quote: z.string().trim().min(1),
  start: date,
  end: date,
});
const response = quoted.extend({ previous: quoted.optional() });
const all =
  /(?:^|[\s،])(?:کلا|در کل|کل تاریخچه|همه زمان ها|از اول تا الان|تا الان|تا حالا|all time|all history|ever|so far)(?:$|[\s؟?!.,،])/i;

function range(start: moment.Moment, end: moment.Moment, fmt: string): Period {
  return {
    start: start.valueOf(),
    end: end.valueOf(),
    label:
      start.format(fmt) + " – " + end.clone().subtract(1, "day").format(fmt),
  };
}

export function dateFormat(calendar: Input["calendar"]) {
  return calendar === "jalali" ? "jYYYY-jMM-jDD" : "YYYY-MM-DD";
}

export async function periods(
  input: Input,
  pending: string[],
  parse: Parse,
  now: Date,
  pair = false,
  fallback?: Periods,
): Promise<Periods | { reference: "period" | "details" } | null> {
  const fmt = dateFormat(input.calendar);
  const day = moment(now).startOf("day");
  const unit = input.calendar === "jalali" ? "jMonth" : "month";
  const messages = [...pending, input.latest];

  function local(message: string): Periods | null | undefined {
    const text = normalize(message);
    const explicit = persianRange.exec(digits(text));
    if (explicit && !/مقایسه|نسبت به/.test(text)) {
      const [, first, last, month, year] = explicit;
      const prefix =
        year + "-" + String(months.indexOf(month) + 1).padStart(2, "0") + "-";
      const start = prefix + first.padStart(2, "0"),
        end = prefix + last.padStart(2, "0");
      const jalali = "jYYYY-jMM-jDD";
      const from = moment(start, jalali),
        to = moment(end, jalali);
      if (
        start > end ||
        from.format(jalali) !== start ||
        to.format(jalali) !== end
      )
        return null;
      return { current: range(from, to.add(1, "day"), fmt) };
    }
    const rolling = rollingDays.exec(digits(text));
    if (rolling && !/مقایسه|نسبت به|\bvs\b|compared/.test(text)) {
      const n = Number(rolling[1] ?? rolling[2]);
      if (!Number.isSafeInteger(n) || n < 1 || n > 3660) return null;
      const end = /بدون امروز|excluding today|تا دیروز/.test(text)
        ? day
        : day.clone().add(1, "day");
      return { current: range(end.clone().subtract(n, "days"), end, fmt) };
    }
    if (
      /(?:از .+ تا|بین .+ و|from .+ to|between .+ and|تا امروز|تا دیروز|پارسال|سال قبل|last year)/i.test(
        text,
      ) &&
      !/از اول تا الان/.test(text)
    )
      return null;
    const today = /امروز|\btoday\b/.test(text);
    const yesterday = /دیروز|\byesterday\b/.test(text);
    const thisMonth = /این ماه|ماه جاری|\bthis month\b/.test(text);
    const lastMonth = /ماه (?:پیش|قبل|گذشته)|\b(last|previous) month\b/.test(
      text,
    );
    if ((today || yesterday) && (thisMonth || lastMonth)) return null;
    if (today || yesterday) {
      const prior = range(day.clone().subtract(1, "day"), day, fmt);
      return today
        ? {
            current: range(day, day.clone().add(1, "day"), fmt),
            previous: yesterday ? prior : undefined,
          }
        : { current: prior };
    }
    if (thisMonth || lastMonth) {
      const first = day.clone().startOf(unit);
      const prior = range(first.clone().subtract(1, unit), first, fmt);
      return thisMonth
        ? {
            current: range(first, first.clone().add(1, unit), fmt),
            previous: lastMonth ? prior : undefined,
          }
        : { current: prior };
    }
    if (all.test(text))
      return {
        current: {
          start: -Infinity,
          end: /تا الان|تا حالا|so far/.test(text)
            ? now.valueOf() + 1
            : Infinity,
          label: "",
        },
      };
  }

  // A reply to a growth clarification can supply only the missing baseline.
  const latest = local(input.latest);
  if (latest && !latest.previous && pair && pending.length) {
    for (const message of pending.slice().reverse()) {
      const prior = local(message);
      if (!prior || prior.previous) continue;
      if (prior.current.end <= latest.current.start)
        return { current: latest.current, previous: prior.current };
      if (latest.current.end <= prior.current.start)
        return { current: prior.current, previous: latest.current };
      break;
    }
  }
  if (latest) return latest;
  if (latest === undefined) {
    if (fallback && !pending.length) return fallback;
    for (const message of pending.slice().reverse()) {
      const prior = local(message);
      if (prior) return prior;
      if (prior === null) break;
    }
  }

  const parsed = JSON.parse(await parse({ ...input, stage: "time" }));
  // A reference cannot introduce dates. Only the caller can resolve it
  // against an existing, completed single-period query.
  if (latest === undefined && !pending.length) {
    const ref = z
      .strictObject({ reference: z.enum(["period", "details"]) })
      .safeParse(parsed);
    if (ref.success) return ref.data;
  }
  const result = response.safeParse(parsed);
  if (!result.success) return null;
  function validate(value: z.infer<typeof quoted>) {
    if (!messages.some((m) => m.includes(value.quote))) return null;
    const from = moment(value.start, fmt);
    const to = moment(value.end, fmt);
    if (
      from.format(fmt) !== value.start ||
      to.format(fmt) !== value.end ||
      from.valueOf() > to.valueOf()
    )
      return null;
    return range(from, to.add(1, "day"), fmt);
  }
  const current = validate(result.data);
  if (!current) return null;
  if (!result.data.previous) return { current };
  const previous = validate(result.data.previous);
  if (!previous || previous.end > current.start) return null;
  return { current, previous };
}
