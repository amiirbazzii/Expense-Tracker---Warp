import { CONTEXT_SIZE, MAX_INPUT } from "../../../convex/aiLimits";
import moment from "jalali-moment";
import { z } from "zod";
import type { Doc } from "../../../convex/_generated/dataModel";
import type { ExpenseDoc, IncomeDoc } from "@/lib/store/LocalDataStore";
import { formatCurrency } from "@/lib/formatters";

export type Chat = Pick<Doc<"aiChats">, "chatId" | "turns" | "updatedAt">;
type Settings = Pick<Doc<"userSettings">, "calendar" | "currency">;
type Parse = (data: {
  stage: "time" | "filters";
  latest: string;
  history: { role: "user" | "assistant"; content: string }[];
  today: string;
  calendar: Settings["calendar"];
}) => Promise<string>;
const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u064b-\u065f\u200c]/g, "")
    .trim();
const all =
  /(?:^|[\s،])(?:کلا|در کل|کل تاریخچه|همه زمان ها|از اول تا الان|all time|all history|ever)(?:$|[\s؟?!.,،])/i;
const filters = z.object({
  kind: z.enum(["expense", "income"]),
  operation: z.enum(["sum", "count", "average", "min", "max"]),
  terms: z.array(z.string().trim().min(1).max(80)).max(15),
  person: z.string().max(100),
});

async function period(
  latest: string,
  calendar: Settings["calendar"],
  parse: Parse,
  history: Parameters<Parse>[0]["history"],
  now: Date,
) {
  const text = normalize(latest);
  const jalali = calendar === "jalali";
  const fmt = jalali ? "jYYYY-jMM-jDD" : "YYYY-MM-DD";
  const day = moment(now).startOf("day");
  const range = (
    start: ReturnType<typeof moment>,
    end: ReturnType<typeof moment>,
  ) => ({
    start: start.valueOf(),
    end: end.valueOf(),
    label:
      start.format(fmt) + " – " + end.clone().subtract(1, "day").format(fmt),
  });
  const compound =
    /(?:از .+ تا|بین .+ و|from .+ to|between .+ and|تا امروز|تا دیروز)/i.test(
      text,
    );
  if (!compound && /امروز|\btoday\b/.test(text))
    return range(day, day.clone().add(1, "day"));
  if (!compound && /دیروز|\byesterday\b/.test(text))
    return range(day.clone().subtract(1, "day"), day);
  const month = text.match(
    /این ماه|ماه (?:پیش|قبل|گذشته|جاری)|\b(this|last) month\b/,
  );
  if (month && !compound) {
    const unit = jalali ? "jMonth" : "month";
    const start = day.clone().startOf(unit);
    if (/پیش|قبل|گذشته|last/.test(month[0])) start.subtract(1, unit);
    return range(start, start.clone().add(1, unit));
  }
  if (all.test(text) && !compound)
    return { start: -Infinity, end: Infinity, label: "" };
  const raw = JSON.parse(
    await parse({
      stage: "time",
      latest,
      history,
      calendar,
      today: day.format(fmt),
    }),
  );
  const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
  const result = z
    .object({ quote: z.string().trim().min(1), start: date, end: date })
    .safeParse(raw);
  if (!result.success) return null;
  const { quote, start, end } = result.data;
  if (!latest.includes(quote)) return null;
  const from = moment(start, fmt),
    to = moment(end, fmt);
  if (
    from.format(fmt) !== start ||
    to.format(fmt) !== end ||
    from.valueOf() > to.valueOf()
  )
    return null;
  return range(from, to.add(1, "day"));
}

export async function answer(
  question: string,
  turns: Chat["turns"],
  data: { expenses: ExpenseDoc[]; income: IncomeDoc[] },
  settings: Settings,
  parse: Parse,
  now = new Date(),
) {
  // Keep the period and matched terms, but omit calculated amounts and counts.
  const history = turns
    .slice(-Math.ceil(CONTEXT_SIZE / 2))
    .flatMap((t) => [
      { role: "user" as const, content: t.question.slice(0, MAX_INPUT) },
      {
        role: "assistant" as const,
        content: t.answer.split("\n")[0].slice(0, MAX_INPUT),
      },
    ])
    .slice(-CONTEXT_SIZE);
  const fa = /[\u0600-\u06ff]/.test(question);
  const window = await period(question, settings.calendar, parse, history, now);
  if (!window)
    return {
      pending: true,
      answer: fa
        ? "چه بازه‌ای مدنظرته؟ مثلاً این ماه، ماه قبل یا کلاً؟"
        : "Which period should I check? This month, last month or all time?",
    };
  const within = (t: { date: number }) =>
    t.date >= window.start && t.date < window.end;
  const expenses = data.expenses.filter(within),
    income = data.income.filter(within);
  const raw = JSON.parse(
    await parse({
      stage: "filters",
      latest: question,
      history,
      today: moment(now).format(
        settings.calendar === "jalali" ? "jYYYY-jMM-jDD" : "YYYY-MM-DD",
      ),
      calendar: settings.calendar,
    }),
  );
  if (raw?.kind === "unsupported")
    return {
      pending: false,
      answer: fa
        ? "می‌تونم جمع، تعداد، میانگین، کمترین یا بیشترین هزینه و درآمد رو بررسی کنم."
        : "I can check totals, counts, averages, minimums and maximums for income or expenses.",
    };
  const { kind, operation, terms, person } = filters.parse(raw);
  const keywords = terms.map(normalize);
  const recipient = normalize(person);
  const rows = (kind === "expense" ? expenses : income).filter((row) => {
    const title = normalize(
      "title" in row ? row.title : row.source + " " + (row.notes ?? ""),
    );
    const tags = ("title" in row ? row.category : [row.category]).map(
      normalize,
    );
    const people = "for" in row ? row.for.map(normalize) : [];
    const matches =
      !recipient ||
      people.includes(recipient) ||
      (!people.length && (" " + title + " ").includes(" " + recipient + " "));
    return (
      matches &&
      (!keywords.length ||
        keywords.some((k) => title.includes(k) || tags.includes(k)))
    );
  });
  const label = window.label || (fa ? "کل تاریخچه" : "All time");
  const scope = [label, terms[0], person].filter(Boolean).join(" · ");
  if (!rows.length)
    return {
      pending: false,
      answer:
        scope + "\n" + (fa ? "تراکنشی پیدا نشد." : "No matching transactions."),
    };
  const amounts = rows.map((r) => r.amount);
  const sum = amounts.reduce((a, b) => a + b, 0);
  const value = {
    sum,
    count: rows.length,
    average: sum / rows.length,
    min: amounts.reduce((a, b) => Math.min(a, b)),
    max: amounts.reduce((a, b) => Math.max(a, b)),
  }[operation];
  const name = (
    fa
      ? {
          sum: "جمع",
          count: "تعداد",
          average: "میانگین",
          max: "بیشترین",
          min: "کمترین",
        }
      : {
          sum: "Total",
          count: "Count",
          average: "Average",
          max: "Maximum",
          min: "Minimum",
        }
  )[operation];
  const amount =
    operation === "count"
      ? String(value)
      : formatCurrency(value, settings.currency);
  const type =
    kind === "expense" ? (fa ? "هزینه" : "expenses") : fa ? "درآمد" : "income";
  return {
    pending: false,
    answer:
      scope +
      "\n" +
      name +
      " " +
      type +
      (operation === "count" ? "" : " (" + rows.length + ")") +
      ": " +
      amount,
  };
}
