import type {
  CardDoc,
  ExpenseDoc,
  IncomeDoc,
} from "@/lib/store/LocalDataStore";
import {
  itemize,
  newestFirst,
  type Comparison,
  type Selection,
} from "./details";
import type { Settings } from "./answer";
import { formatCurrency } from "@/lib/formatters";
import { normalize, type Period, type Periods } from "./periods";
import type { Filter, Operation, Plan, Single } from "./plan";

export type Row = ExpenseDoc | IncomeDoc;
export type Data = {
  expenses: ExpenseDoc[];
  income: IncomeDoc[];
  cards?: CardDoc[];
};
type Calculation = Exclude<Plan, { kind: "unsupported" | "clarify" }>;

function select(data: Data, period: Period, filter: Filter) {
  const keywords = filter.terms.map(normalize);
  const excluded = filter.exclude?.map(normalize) ?? [];
  const recipient = normalize(filter.person);
  const rows: Row[] = filter.kind === "expense" ? data.expenses : data.income;
  return rows.filter((row) => {
    if (
      row.date < period.start ||
      row.date >= period.end ||
      (filter.cardId !== undefined && filter.cardId !== row.cardId) ||
      filter.bounds?.some(({ comparison, amount }) => {
        switch (comparison) {
          case "<":
            return row.amount >= amount;
          case "<=":
            return row.amount > amount;
          case ">":
            return row.amount <= amount;
          case ">=":
            return row.amount < amount;
        }
      }) ||
      row.syncStatus === "failed"
    )
      return false;
    const categories = Array.isArray(row.category)
      ? row.category
      : [row.category];
    if (categories.includes("Card Transfer")) return false;
    if (!keywords.length && !recipient && !excluded.length) return true;
    const title = normalize(
      "title" in row ? row.title : row.source + " " + (row.notes ?? ""),
    );
    const tags = categories.map(normalize);
    if (recipient) {
      const people = "for" in row ? row.for.map(normalize) : [];
      if (
        people.length
          ? !people.includes(recipient)
          : !(" " + title + " ").includes(" " + recipient + " ")
      )
        return false;
    }
    const english = " " + title.replace(/[^a-z]+/g, " ") + " ";
    const matches = (word: string) =>
      tags.includes(word) ||
      (/^[a-z ]+$/.test(word)
        ? english.includes(" " + word + " ")
        : title.includes(word));
    return (
      (!keywords.length || keywords.some(matches)) && !excluded.some(matches)
    );
  });
}

function measure(rows: Row[], op: Operation) {
  if (op === "count") return rows.length;
  if (!rows.length) return 0;
  if (op === "min" || op === "max")
    return rows.reduce((a, r) => Math[op](a, r.amount), rows[0].amount);
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  return op === "average" ? total / rows.length : total;
}

function categoryTotals(rows: Row[]) {
  const totals = new Map<string, number>();
  for (const row of rows) {
    // Match the dashboard: a tagged expense contributes to each distinct category.
    for (const category of new Set(
      Array.isArray(row.category) ? row.category : [row.category],
    )) {
      totals.set(category, (totals.get(category) ?? 0) + row.amount);
    }
  }
  return totals;
}

export const ask = (answer: string) => ({ pending: true, answer });
export const askGrowthPeriods = (fa: boolean) =>
  ask(
    fa
      ? "رشد رو بین کدوم دو بازه بررسی کنم؟ مثلاً این ماه و ماه قبل؟"
      : "Which two periods should I compare for growth?",
  );
const done = (title: string, ...lines: string[]) => ({
  pending: false,
  answer: [title, ...lines].join("\n"),
});

export function analyze(
  plan: Calculation,
  windows: Periods,
  data: Data,
  settings: Settings,
  fa: boolean,
  offset = 0,
) {
  const { current, previous } = windows;
  const label = current.label || (fa ? "کل تاریخچه" : "All time");
  const money = (n: number) => formatCurrency(n, settings.currency);
  const percent = (n: number) => Number(n.toFixed(2)) + (fa ? "٪" : "%");
  const missing = fa ? "تراکنشی پیدا نشد." : "No matching transactions.";
  const noBase = fa
    ? "با مبنای صفر، درصد تغییر قابل محاسبه نیست."
    : "Percentage change is undefined from zero.";
  const zero = fa ? "بدون تغییر" : "No change";
  const change = (value: number, base: number) => {
    const diff = value - base;
    if (!diff) return zero;
    const amount = display(Math.abs(diff));
    const direction = diff > 0 ? (fa ? "بیشتر" : "more") : fa ? "کمتر" : "less";
    const ratio = base ? percent(Math.abs(diff / base) * 100) : noBase;
    return amount + " " + direction + " (" + ratio + ")";
  };
  const op = "operation" in plan ? plan.operation : "sum";
  const display = op === "count" ? String : money;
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
  )[op];
  const type = (f: Filter) =>
    f.kind === "expense"
      ? fa
        ? "هزینه"
        : "expenses"
      : fa
        ? "درآمد"
        : "income";
  const scope = (f: Single) => {
    const card =
      f.cardId && data.cards?.find((c) => c.cardId === f.cardId)?.cardName;
    const rank = f.ranking;
    const ranks = fa
      ? { highest: "گران‌ترین", lowest: "ارزان‌ترین", latest: "آخرین" }
      : { highest: "Highest", lowest: "Lowest", latest: "Latest" };
    return [
      label,
      f.terms[0],
      f.person,
      f.exclude?.length && (fa ? "بدون " : "Excluding ") + f.exclude[0],
      card && (fa ? "کارت " : "Card ") + card.replace(/\s+/g, " ").slice(0, 80),
      ...(f.bounds ?? []).map((b) => b.comparison + " " + money(b.amount)),
      rank && ranks[rank.order] + (rank.count > 1 ? " " + rank.count : ""),
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const describe = (title: string, rows: Row[]) =>
    title +
    (op === "count" ? "" : " (" + rows.length + ")") +
    " · " +
    (rows.length ? display(measure(rows, op)) : missing);

  if (plan.kind === "growth") {
    if (!previous) return askGrowthPeriods(fa);
    const before = categoryTotals(select(data, previous, plan.filter));
    const after = categoryTotals(select(data, current, plan.filter));
    const title = [
      fa ? "رشد دسته‌ها" : "Category growth",
      type(plan.filter),
      previous.label,
      current.label,
    ].join(" · ");
    if (!before.size || !after.size)
      return done(
        title,
        fa
          ? "برای مقایسه، هر دو بازه باید تراکنش داشته باشن."
          : "Both periods need matching transactions.",
      );
    const growth = [...after]
      .map(([category, value]) => {
        const base = before.get(category) ?? 0;
        return { category, base, value, diff: value - base };
      })
      .filter((r) => r.diff > 0);
    const score = (r: (typeof growth)[number]) =>
      plan.by === "percent" ? r.diff / r.base : r.diff;
    const ranked = growth
      .filter((r) => plan.by === "amount" || r.base > 0)
      .sort((a, b) => score(b) - score(a));
    if (!growth.length)
      return done(
        title,
        fa ? "هیچ دسته‌ای افزایش نداشته." : "No category increased.",
      );
    const lines = ranked
      .slice(0, 3)
      .map(
        ({ category, base, value }, i) =>
          i +
          1 +
          ". " +
          category.slice(0, 80) +
          " · " +
          money(base) +
          " → " +
          money(value) +
          " · " +
          change(value, base),
      );
    if (ranked.length < growth.length)
      lines.push(
        fa
          ? "دسته‌های بدون مبلغ پایه از رتبه‌بندی درصدی حذف شدن."
          : "Zero baselines were excluded from percentage ranking.",
      );
    if (plan.by === "amount")
      lines.unshift(fa ? "بیشترین افزایش مبلغ" : "Largest increases by amount");
    else
      lines.unshift(fa ? "بیشترین رشد درصدی" : "Largest percentage increases");
    return done(title, ...lines);
  }

  if (plan.kind === "reduce") {
    if (previous)
      return ask(
        fa
          ? "برای محاسبهٔ صرفه‌جویی کدوم یک از دو بازه رو در نظر بگیرم؟"
          : "Which period should I use for the savings estimate?",
      );
    const rows = select(data, current, plan.group);
    const title = label + " · " + plan.group.label;
    if (!rows.length) return done(title, missing);
    const total = measure(rows, "sum");
    const saved = (total * plan.percent) / 100;
    return done(
      title,
      (fa ? "هزینهٔ ثبت‌شده" : "Recorded spending") + " · " + money(total),
      (fa ? "صرفه‌جویی با کاهش " : "Savings if reduced by ") +
        percent(plan.percent) +
        " · " +
        money(saved),
      (fa ? "هزینهٔ جدید" : "Remaining spending") +
        " · " +
        money(total - saved),
    );
  }

  if (plan.kind === "compare") {
    const selection: Comparison = { windows, groups: plan.groups };
    const compared = (title: string, ...lines: string[]) => ({
      ...done(title, ...lines),
      selection,
    });
    const results = plan.groups.map((group) => {
      const rows = select(data, current, group);
      const prior = previous ? select(data, previous, group) : [];
      return { label: group.label, rows, prior, value: measure(rows, op) };
    });
    const seen = new Set<Row>();
    for (const result of results) {
      for (const row of [...result.rows, ...result.prior]) {
        if (seen.has(row))
          return ask(
            fa
              ? "بعضی تراکنش‌ها به چند گروه می‌خورن. برای هر گروه دقیقاً چه مواردی رو حساب کنم؟"
              : "Some transactions match multiple groups. What should count in each group?",
          );
        seen.add(row);
      }
    }
    const title = [previous?.label, label, name, ...results.map((r) => r.label)]
      .filter(Boolean)
      .join(" · ");
    const lines = results.map((r) => {
      if (!previous) return describe(r.label, r.rows);
      const before = r.prior.length ? display(measure(r.prior, op)) : missing;
      const after = r.rows.length ? display(r.value) : missing;
      const delta =
        r.prior.length && r.rows.length
          ? " · " + change(r.value, measure(r.prior, op))
          : "";
      return r.label + " · " + before + " → " + after + delta;
    });
    if (results.some((r) => !r.rows.length))
      return compared(
        title,
        ...lines,
        fa
          ? "برای مقایسه، اطلاعات کافی ندارم."
          : "Insufficient data to compare.",
      );
    const ranked = [...results].sort((a, b) => b.value - a.value);
    const [first, second] = ranked;
    if (first.value === second.value)
      return compared(
        title,
        ...lines,
        fa ? "بیشترین مقدار مشترکه." : "Tied for highest.",
      );
    return compared(
      title,
      ...lines,
      (previous ? (fa ? "در بازهٔ جدید، " : "Latest period · ") : "") +
        first.label +
        (fa ? " نسبت به " : " vs ") +
        second.label +
        " · " +
        change(first.value, second.value),
    );
  }

  const rows = select(data, current, plan);
  const title = scope(plan);
  const calc = plan.calculation;
  if (previous && (calc || plan.ranking))
    return ask(
      fa
        ? "برای کدام یک از این دو بازه حساب کنم؟"
        : "Which of these two periods should I use?",
    );
  if (calc) {
    const total = measure(rows, "sum");
    const calculated = (...lines: string[]) => ({
      ...done(title, ...lines),
      selection: { period: current, plan } satisfies Selection,
    });
    const whole = { terms: [], person: "", cardId: plan.cardId };
    const spending =
      (fa ? "جمع هزینه" : "Total expenses") + " · " + money(total);
    if (calc.type === "share") {
      const base = measure(
        select(data, current, { ...whole, kind: plan.kind }),
        "sum",
      );
      if (!base) return calculated(rows.length ? noBase : missing);
      return calculated(
        type(plan) + " · " + money(total),
        (fa ? "سهم از کل " : "Share of all ") +
          type(plan) +
          " · " +
          percent((100 * total) / base),
      );
    }
    if (calc.type === "budget") {
      const left = calc.amount - total;
      return calculated(
        (fa ? "بودجه" : "Budget") + " · " + money(calc.amount),
        spending,
        (left < 0
          ? fa
            ? "بیش از بودجه"
            : "Over budget"
          : fa
            ? "ماندهٔ بودجه"
            : "Remaining budget") +
          " · " +
          money(Math.abs(left)),
      );
    }
    const income = measure(
      select(data, current, { ...whole, kind: "income" }),
      "sum",
    );
    return calculated(
      (fa ? "جمع درآمد" : "Total income") + " · " + money(income),
      spending,
      (fa ? "درآمد پس از هزینه‌ها" : "Income after expenses") +
        " · " +
        money(income - total),
    );
  }
  if (!previous) {
    const selection: Selection = { period: current, plan };
    // A follow-up on a minimum or maximum refers to the matching item(s) only.
    let matches = rows;
    if (plan.ranking) {
      const { order, count } = plan.ranking;
      const direction = order === "highest" ? -1 : order === "lowest" ? 1 : 0;
      matches = rows
        .sort((a, b) => direction * (a.amount - b.amount) || newestFirst(a, b))
        .slice(0, count);
    } else if (plan.details && rows.length && (op === "min" || op === "max")) {
      const extreme = measure(rows, op);
      matches = rows.filter((row) => row.amount === extreme);
    }
    const summary = done(
      title,
      matches.length ? describe(name + " " + type(plan), matches) : missing,
    );
    if (!plan.details || !matches.length) return { ...summary, selection };
    if (!plan.ranking) matches.sort(newestFirst);
    const page = itemize(
      matches,
      summary.answer,
      settings,
      data.cards,
      fa,
      offset,
    );
    if (page.next !== undefined) selection.next = page.next;
    return { pending: false, answer: page.answer, selection };
  }
  const prior = select(data, previous, plan);
  const lines = [
    describe(previous.label, prior),
    describe(current.label, rows),
  ];
  const result = done(
    [name, type(plan), previous.label, title].join(" · "),
    ...lines,
    rows.length && prior.length
      ? change(measure(rows, op), measure(prior, op))
      : fa
        ? "برای مقایسه، اطلاعات کافی ندارم."
        : "Insufficient data to compare.",
  );
  // Only one populated period makes "that expense" unambiguous.
  if (Boolean(rows.length) !== Boolean(prior.length)) {
    return {
      ...result,
      selection: { period: rows.length ? current : previous, plan },
    };
  }
  return {
    ...result,
    selection: { windows, groups: [plan] } satisfies Comparison,
  };
}
