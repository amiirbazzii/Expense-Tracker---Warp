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
): Promise<Periods | null> {
  const fmt = dateFormat(input.calendar);
  const day = moment(now).startOf("day");
  const unit = input.calendar === "jalali" ? "jMonth" : "month";
  const messages = [...pending, input.latest];

  function local(message: string): Periods | null | undefined {
    const text = normalize(message);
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
    for (const message of pending.slice().reverse()) {
      const prior = local(message);
      if (prior) return prior;
      if (prior === null) break;
    }
  }

  const result = response.safeParse(
    JSON.parse(await parse({ ...input, stage: "time" })),
  );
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
