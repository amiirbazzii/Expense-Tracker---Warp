import moment from "jalali-moment";
import type { Chat } from "./answer";
import type { Selection } from "./details";
import { normalize, simpleDate, type Period } from "./periods";
import type { Operation } from "./plan";

function plain(text: string) {
  return normalize(text)
    .replace(/[؟?!.,،]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Deterministic shortcuts for common requests. More nuanced phrasing goes
// through the existing time/filter parser with the same bounded history.
export function wantsDetails(question: string) {
  const text = plain(question);
  if (
    /جز[ئی]ی?ات|(?:^| )ریز(?:\s|هزینه|تراکنش|ش)|لیست|فهرست|\b(details?|itemi[sz]e|list|breakdown|break down)\b/.test(
      text,
    )
  )
    return true;
  if (/چقدر|چه مقدار|\bhow much\b/.test(text)) return false;
  return /چه (هزینه|خرج|خرید|تراکنش)|(چیا?|کجا) (خرید|خرج|بوده|بود)|(?:هزینه|خرج|تراکنش).* چی(?:ه|ست| |$)|بابت چی|\b(show (me )?(my |the |those )?(expenses|transactions|purchases)|what did i (spend|buy))\b/.test(
    text,
  );
}

export function isMore(text: string) {
  return /^(ادامه( بده)?|بقیه(ش)?|بیشتر|(show )?more|next( page)?)$/.test(
    plain(text),
  );
}

const metrics: [RegExp, Operation][] = [
  [
    /^((جمع|مجموع|کل)ش(ون)?( چقدر(ه| شد| بود)?)?|total|how much in total|what was the total)$/,
    "sum",
  ],
  [/^(چند ?تا( بودن| بود|ست)?|تعدادشون|how many( were there)?)$/, "count"],
  [/^(میانگینش(ون)?( چقدر بود)?|average|what was the average)$/, "average"],
];

// Only reuse a complete filter for an unqualified reference. A new
// category, recipient or independent question must still be parsed.
export function followUp(question: string, kind: "expense" | "income") {
  const text = plain(question).replace(/^(لطفا|خب|please) /, "");
  const time = simpleDate;
  const changedPeriod = time.test(text);
  const rest = text.replace(time, "").replace(/\s+/g, " ").trim();
  if (
    changedPeriod &&
    /^(و|پس|چی|چطور|چی میشه|what about|how about|and)?$/.test(rest)
  )
    return { changedPeriod };
  const operation = metrics.find(([pattern]) => pattern.test(rest))?.[1];
  if (operation) return { changedPeriod, operation };

  if (
    kind === "expense"
      ? /درآمد|\bincome\b/.test(rest)
      : /هزینه|خرج|خرید|\b(expenses?|spend|purchases?)\b/.test(rest)
  )
    return;
  const detail = [
    /^(دقیقا )?چی (براش|براشون) (گرفتم|خریدم)$/,
    /^(ریز|جزئیات|لیست) (درآمد|هزینه|خرید|خرج|تراکنش)(ها)?(م|شون)?(و| رو| را)?( بگو| بده| نشون بده)?$/,
    /^(چی|چیا|چیه|کدوم|کدوما|چه چیزی)( بود| بوده| بودن)?( (این|اون|آن|همون) (هزینه|خرج|تراکنش|خرید|درآمد)(ها)?)?$/,
    /^((این|اون|آن|همون) )?(هزینه|خرج|تراکنش|خرید|درآمد|اسم|عنوان|تاریخ|دسته|کارت)(ها|ش|شون)? (بابت |برای )?چی(ه|ست| بود| بوده| بودن)?$/,
    /^(بابت چی|برای کی|برای چی|کی|کجا|از کدوم کارت)( بود| بوده| بودن)?$/,
    /^(جز[ئی]ی?ات|ریز|لیست|فهرست)(ش|شون|اش|هاش| (این |اون )?(هزینه|تراکنش|خرج)(ها)?)?( رو| را|و)?( هم)?( بهم)?( بگو| بده| کن| میخوام| نشون بده| نمایش بده)?$/,
    /^(what (was|were|is|are) (that|this|those|it|they|these)( (expense|transaction|charge|purchase)s?)?( for)?|what did i spend (it|that) on|who was it for)$/,
    /^((show|give|tell) (me )?|list )?(the |their |more )?(details?|breakdown|them|those|these|these transactions|those expenses)( of (that|this) (expense|transaction))?$/,
    /^(break (it|that|them) down|tell me more|which one|when was it)$/,
  ].some((pattern) => pattern.test(rest));
  if (detail) return { changedPeriod, details: true };
}

// Older chats only store the human-readable date range and aggregate.
// Recover unfiltered, single-period answers without guessing missing filters.
export function previousSelection(
  turn: Chat["turns"][number] | undefined,
): Selection | undefined {
  if (!turn || turn.pending) return;
  if (turn.selection)
    return "plan" in turn.selection ? turn.selection : undefined;
  const [label, metric] = turn.answer.split("\n", 2);
  const match =
    /^(Total|Count|Average|Maximum|Minimum|جمع|تعداد|میانگین|بیشترین|کمترین) (expenses|income|هزینه|درآمد)(?: \(\d+\))? · /.exec(
      metric ?? "",
    );
  if (!match) return;
  const dates = /^(\d{4}-\d\d-\d\d) – (\d{4}-\d\d-\d\d)$/.exec(label);
  let period: Period;
  if (dates) {
    const format = dates[1] < "1500" ? "jYYYY-jMM-jDD" : "YYYY-MM-DD";
    const start = moment(dates[1], format);
    const end = moment(dates[2], format);
    if (
      start.format(format) !== dates[1] ||
      end.format(format) !== dates[2] ||
      end.isBefore(start)
    )
      return;
    period = { label, start: +start, end: +end.add(1, "day") };
  } else if (label === "All time" || label === "کل تاریخچه") {
    period = { label: "", start: -Infinity, end: Infinity };
  } else return;
  const operation = /Maximum|بیشترین/.test(match[1])
    ? "max"
    : /Minimum|کمترین/.test(match[1])
      ? "min"
      : /Average|میانگین/.test(match[1])
        ? "average"
        : /Count|تعداد/.test(match[1])
          ? "count"
          : "sum";
  const kind = /income|درآمد/.test(match[2]) ? "income" : "expense";
  // A second device has only the saved text. Page numbers are absolute,
  // so resume after the last row actually shown, even on short pages.
  const page = turn.answer.split("\n\n").slice(1);
  const last = page.at(-1);
  const more =
    !!last &&
    /^(?:برای دیدن .+ «ادامه» را بنویس\.|Type “more” for the remaining \d+\.)$/.test(
      last,
    );
  const next = more
    ? Number(/^(\d+)\. /.exec(page.at(-2) ?? "")?.[1])
    : undefined;
  if (more && !Number.isSafeInteger(next)) return;
  return {
    period,
    plan: { kind, terms: [], person: "", operation, details: !!page.length },
    next,
  };
}
