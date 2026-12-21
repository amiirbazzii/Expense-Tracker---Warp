import { formatCurrency, formatDate } from "@/lib/formatters";
import type { Data, Row } from "./analysis";
import type { Settings } from "./answer";
import type { Period, Periods } from "./periods";
import type { Filter, Single } from "./plan";

// Only the query is needed to continue. Never attach matching rows to the prompt.
export type Selection = { period: Period; plan: Single; next?: number };
export type Comparison = { windows: Periods; groups: Filter[] };

export const newestFirst = (a: Row, b: Row) =>
  b.date - a.date ||
  b._creationTime - a._creationTime ||
  a._id.localeCompare(b._id);

const PAGE_SIZE = 5;
const MAX_ANSWER = 2000; // askAI.save
const clean = (text: string) => text.replace(/\s+/g, " ").trim();

export function itemize(
  rows: Row[],
  summary: string,
  settings: Settings,
  cards: Data["cards"],
  fa: boolean,
  offset: number,
) {
  let answer = summary;
  let index = offset;
  while (index < rows.length && index < offset + PAGE_SIZE) {
    const row = rows[index];
    const expense = "title" in row;
    const title =
      clean(expense ? row.title : row.source) ||
      (fa ? "بدون عنوان" : "Untitled");
    const category = Array.isArray(row.category)
      ? row.category.join(fa ? "، " : ", ")
      : row.category;
    const card =
      row.cardId && cards?.find((c) => c.cardId === row.cardId)?.cardName;
    const info = [
      formatDate(row.date, settings.calendar),
      category && (fa ? "دسته " : "Category ") + clean(category),
      expense &&
        row.for.length &&
        (fa ? "برای " : "For ") + clean(row.for.join(fa ? "، " : ", ")),
      card && (fa ? "کارت " : "Card ") + clean(card),
      !expense && row.notes && clean(row.notes),
    ]
      .filter(Boolean)
      .join(" · ");
    const prefix = rows.length > 1 ? index + 1 + ". " : "";
    const amount = formatCurrency(row.amount, settings.currency);
    let item = "\n\n" + prefix + title + " · " + amount + "\n" + info;
    // Leave room for the continuation hint even with long imported fields.
    if (answer.length + item.length > MAX_ANSWER - 120) {
      if (index > offset) break;
      item =
        "\n\n" +
        prefix +
        title.slice(0, 500) +
        " · " +
        amount +
        "\n" +
        info.slice(0, 900) +
        "…";
    }
    answer += item;
    index++;
  }
  if (index < rows.length) {
    const left = rows.length - index;
    answer +=
      "\n\n" +
      (fa
        ? `برای دیدن ${left.toLocaleString("fa-IR")} مورد دیگر، «ادامه» را بنویس.`
        : `Type “more” for the remaining ${left}.`);
  }
  return { answer, next: index < rows.length ? index : undefined };
}
