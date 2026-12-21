import type { Data } from "./analysis";
import type { Comparison, Selection } from "./details";
import { wantsDetails } from "./followUp";
import {
  digits,
  normalize,
  persianRange,
  rollingDays,
  simpleDate,
} from "./periods";
import type { Constraints, Operation, Plan, Single } from "./plan";

type Intent = {
  plan?: Plan;
  constraints?: Constraints;
  inheritTime?: boolean;
};

const number =
  /([\d]+(?:[,٬]\d{3})*(?:\.\d+)?)\s*(هزار|میلیون|میلیارد|thousand|million|billion|[km]\b)?/;
const units: Record<string, number> = {
  هزار: 1e3,
  thousand: 1e3,
  k: 1e3,
  میلیون: 1e6,
  million: 1e6,
  m: 1e6,
  میلیارد: 1e9,
  billion: 1e9,
};
const comparisons: Record<string, "<" | ">" | "<=" | ">="> = {
  "کمتر از": "<",
  زیر: "<",
  under: "<",
  below: "<",
  "less than": "<",
  "بیشتر از": ">",
  بالای: ">",
  "بالاتر از": ">",
  above: ">",
  over: ">",
  "more than": ">",
  حداکثر: "<=",
  "at most": "<=",
  حداقل: ">=",
  "at least": ">=",
};
const bound = new RegExp(
  "(" + Object.keys(comparisons).join("|") + ")\\s*[$€£]?" + number.source,
  "g",
);
const budget = new RegExp(
  /(?:بودجه(?:م| ام)?|budget)(?: من| is| of)?\s*[$€£]?/.source + number.source,
);
const amount = (value: string, unit?: string) =>
  Number(value.replace(/[,٬]/g, "")) * (unit ? units[unit] : 1);
const numerals: Record<string, number> = {
  یک: 1,
  دو: 2,
  سه: 3,
  چهار: 4,
  پنج: 5,
  شش: 6,
  هفت: 7,
  هشت: 8,
  نه: 9,
  ده: 10,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  ten: 10,
};
const countPattern = "(\\d+|" + Object.keys(numerals).join("|") + ")";
const rankPattern = new RegExp(
  "(?:" +
    countPattern +
    "\\s*(?:تا|مورد)?\\s*(?:از )?)?" +
    "(گرون ?ترین|گران ?ترین|ارزان ?ترین|ارزون ?ترین|آخرین|جدیدترین|most expensive|cheapest|largest|highest|lowest|latest|most recent|last|top)" +
    "(?:\\s+" +
    countPattern +
    ")?(?![a-z])",
);
const expense =
  /خرید|هزینه|خرج|پول|\b(spend|spent|spending|expenses?|purchases?|transactions?|buy|bought)\b/;
const income = /درآمد|واریزی|\bincome\b/;
const questionWords = new Set(
  (
    "من برای از به تو در این و با فقط رو را بهم لطفا حالا همه کل جمع مجموع پول هزینه هزینهها هزینههای هزینههایی هزینههام هزینهام هزینهای ها هام خرج خرجم کردم کردیم چقدر چقد چقدره شده شد بوده بود داشتم درآمد درآمدم درآمدها درآمدهام واریزی خرید خریدها خریدهای خریدهام خریدم دادم چند چندتا تا بار تعداد میانگین بیشترین کمترین چه چی چیا ای کدوم چطور " +
    "بهم بگو بده بدین نشون نمایش لیست فهرست کن ریز جزئیات تراکنش تراکنشها به ترتیب اول آخر تومن تومنه تومان تومانه دلار ریال " +
    "how much many did i my me the on for in of with using show what was were is are give list details purchases expenses transactions expense purchase spend spent spending buy bought income total count average maximum minimum please only and"
  ).split(" "),
);

function operation(text: string): Operation {
  if (/چند ?تا|چند (بار|خرید|تراکنش)|تعداد|\b(count|how many)\b/.test(text))
    return "count";
  if (/میانگین|\baverage\b/.test(text)) return "average";
  if (/بیشترین|\bmaximum\b/.test(text)) return "max";
  if (/کمترین|\bminimum\b/.test(text)) return "min";
  return "sum";
}

function literal(text: string, names: string[]) {
  const padded = " " + text + " ";
  return names
    .map((name) => digits(normalize(name)))
    .filter((name) => name && padded.includes(" " + name + " "))
    .sort((a, b) => b.length - a.length)[0];
}

// Parse only explicit instructions. Unrecognized vocabulary and compound
// requests still go to the model. No transaction data is added to its input.
export function intentFor(
  question: string,
  data: Data,
  fa: boolean,
  previous?: Selection,
  comparison?: Comparison,
): Intent {
  const clarify = (persian: string, english: string): Intent => ({
    plan: { kind: "clarify", question: fa ? persian : english },
    inheritTime: true,
  });
  const text = digits(normalize(question))
    .replace(/[؟?!،]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let rest = text
    .replace(persianRange, " ")
    .replace(rollingDays, " ")
    .replace(simpleDate, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (simpleDate.test(rest)) {
    rest = rest
      .replace(simpleDate, " ")
      .replace(/نسبت به|در مقایسه با|\b(vs|versus|compared to|change)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  if (
    /مقایسه|نسبت به| یا |اگه|اگر|\b(compare|vs|versus|if|reduce|cut)\b/.test(
      rest,
    )
  )
    return {};
  const old = previous?.plan;
  if (
    /دسته|categor/.test(rest) &&
    /رشد|افزایش|growth|increase/.test(rest) &&
    /درصد|percent/.test(rest) &&
    !/برای|بدون|کارت|\b(for|except|card)\b/.test(rest)
  ) {
    return {
      plan: {
        kind: "growth",
        by: "percent",
        filter: {
          kind: income.test(rest) ? "income" : "expense",
          terms: [],
          person: "",
        },
      },
      inheritTime: true,
    };
  }
  const person =
    /^(?:برای (.+?) (?:چی|چطور)|(?:how|what) about (?:for )?(.+))$/.exec(rest);
  const name = person?.[1] ?? person?.[2];
  if (
    old &&
    name &&
    ((old.person && (person?.[1] || /about for /.test(rest))) ||
      data.expenses.some((e) => e.for.some((p) => normalize(p) === name))) &&
    !/^(چی|کی|کدوم)$/.test(name) &&
    name.length <= 100
  ) {
    return { plan: { ...old, person: name }, inheritTime: true };
  }

  let cardId: string | undefined;
  const cardRequest = /(?:^| )کارت |\bcard\b/.test(rest);
  const cardSwitch =
    old?.cardId && /^(با |از |what about |how about )/.test(rest);
  if (cardRequest || cardSwitch) {
    const cards = data.cards ?? [];
    const cardName = literal(
      rest,
      cards.map((c) => c.cardName),
    );
    const matches = cards.filter(
      (c) => digits(normalize(c.cardName)) === cardName,
    );
    if (matches.length !== 1)
      return clarify("اسم دقیق کارت رو می‌گی؟", "Which card should I use?");
    cardId = matches[0].cardId;
    rest = rest
      .replace(cardName, " ")
      .replace(/کارت|\bcard\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (
      old &&
      /^(با|از|با چی|با چطور|از چی|از چطور|what about|how about)?$/.test(rest)
    )
      return { plan: { ...old, cardId }, inheritTime: true };
  }

  const bounds: NonNullable<Constraints["bounds"]> = [];
  rest = rest.replace(bound, (_all, op: string, n: string, unit: string) => {
    bounds.push({ comparison: comparisons[op], amount: amount(n, unit) });
    return " ";
  });
  if (
    bounds.length > 2 ||
    bounds.some(
      (b) => !Number.isFinite(b.amount) || b.amount > Number.MAX_SAFE_INTEGER,
    ) ||
    /(?:زیر|بالای|کمتر از|بیشتر از|حداکثر|حداقل|\bunder|\bover)\s*\S+/.test(
      rest,
    )
  )
    return clarify(
      "حد مبلغ رو با عدد می‌گی؟",
      "What amount should I filter by?",
    );
  const constraints: Constraints = {};
  if (cardId) constraints.cardId = cardId;
  if (bounds.length) constraints.bounds = bounds;
  const rank = rankPattern.exec(rest);
  if (rank && (rank[1] || rank[3] || !/^(last|top)$/.test(rank[2]))) {
    const n = rank[1] ?? rank[3] ?? "1";
    const count = numerals[n] ?? Number(n);
    if (!Number.isInteger(count) || count < 1 || count > 100)
      return clarify(
        "چند مورد بین ۱ تا ۱۰۰ نشون بدم؟",
        "How many items should I show, from 1 to 100?",
      );
    const order = /آخرین|جدیدترین|latest|recent|last/.test(rank[2])
      ? "latest"
      : /ارزان|ارزون|cheapest|lowest/.test(rank[2])
        ? "lowest"
        : "highest";
    constraints.ranking = { count, order };
    rest = rest.replace(rank[0], " ");
  }

  const group: Single = {
    kind: income.test(text) ? "income" : "expense",
    operation: operation(text),
    terms: [],
    person: "",
    ...constraints,
  };
  const planned = budget.exec(rest);
  const net =
    income.test(rest) &&
    /مونده|مانده|پس ?انداز|باقی|\b(left|remaining|net|saved)\b/.test(rest);
  if (planned || net) {
    const value = planned && amount(planned[1], planned[2]);
    if (
      value != null &&
      (!Number.isFinite(value) || value > Number.MAX_SAFE_INTEGER)
    )
      return clarify("مبلغ بودجه چقدره؟", "What is your budget?");
    const spending = {
      ...group,
      kind: "expense" as const,
      operation: "sum" as const,
    };
    if (planned) {
      const tags = data.expenses.flatMap((e) => e.category);
      const category = literal(rest, tags);
      if (category) spending.terms = [category];
    }
    return {
      plan: {
        ...spending,
        calculation:
          value == null ? { type: "net" } : { type: "budget", amount: value },
      },
      inheritTime: true,
    };
  }
  const share =
    /چند درصد|سهم|\b(what percentage|what percent|share of)\b/.test(rest) &&
    !/بیشتر|کمتر|رشد|تغییر|change|growth/.test(rest);
  if (share) {
    constraints.calculation = { type: "share" };
    group.calculation = constraints.calculation;
    rest = rest.replace(
      /چند درصد|سهم|what percentage|what percent|share of/,
      " ",
    );
  }

  const exclude = /به ?جز|بدون|غیر از|\b(except|excluding|without)\b/.test(
    rest,
  );
  const categories = new Set<string>();
  for (const row of group.kind === "income" ? data.income : data.expenses) {
    if (Array.isArray(row.category))
      for (const tag of row.category) categories.add(tag);
    else categories.add(row.category);
  }
  const category = literal(rest, [...categories]);
  if (category) {
    rest = rest.replace(category, " ");
    if (exclude) {
      group.exclude = [category];
      rest = rest.replace(
        /به ?جز|بدون|غیر از|\b(except|excluding|without)\b/,
        " ",
      );
    } else group.terms = [category];
    if (category === "اجاره") rest = rest.replace(/خونه|خانه/, " ");
  }
  if (share && !category && !/برای |\bon\b/.test(rest))
    return clarify(
      "سهم کدوم دسته رو حساب کنم؟",
      "Which category should I calculate a share for?",
    );
  if (
    !group.ranking &&
    !group.calculation &&
    !group.bounds &&
    !cardId &&
    !category &&
    !expense.test(text) &&
    !income.test(text)
  )
    return {};
  const unknown = rest
    .split(/[\s.,]+/)
    .filter((word) => word && !questionWords.has(word));
  if (unknown.length || (exclude && !category) || (share && !category)) {
    return { constraints };
  }
  const target =
    category &&
    comparison?.groups.find((g) => g.terms.map(normalize).includes(category));
  if (target && !exclude)
    Object.assign(group, {
      kind: target.kind,
      terms: target.terms,
      person: target.person,
      exclude: target.exclude,
    });
  group.details = !!group.ranking || wantsDetails(question);
  return {
    plan: group,
    inheritTime: !!category || !!cardId || !!bounds.length,
  };
}
