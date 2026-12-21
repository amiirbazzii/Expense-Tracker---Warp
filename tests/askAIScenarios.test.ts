import { answer, type Chat, type Parse } from "@/features/ask-ai/answer";
import type { Data } from "@/features/ask-ai/analysis";

// Reproduce the 23 conversations with synthetic data, a fixed clock, and
// the six parser responses recorded in the live run. Never call an API in CI.
const now = new Date(2026, 11, 20, 16);
const expenses = [
  ["12-20", "صبحانه کافه بهار", 100, "رستوران", "a"],
  ["12-19", "بنزین ماشین", 200, "سوخت", "a"],
  ["12-17", "سفارش اسنپ‌فود", 350, "غذا", "b"],
  ["12-16", "اسنپ محل کار", 150, "تاکسی", "a"],
  ["12-15", "ادوکلن", 300, "هدیه", "b", "علی"],
  ["12-13", "کتاب تولد", 400, "هدیه", "a", "سارا"],
  ["12-11", "لاته", 80, "قهوه", "b"],
  ["12-05", "اسپرسو", 120, "قهوه", "a"],
  ["12-04", "شام تولد", 600, "رستوران", "a", "سارا"],
  ["12-01", "اجاره خانه", 5000, "اجاره", "b"],
  ["11-26", "بلیت کنسرت", 250, "تفریح", "a"],
  ["11-18", "سرویس تاکسی", 100, "تاکسی", "a"],
  ["11-15", "گل تولد", 200, "هدیه", "a", "سارا"],
  ["11-10", "قهوه ترک", 50, "قهوه", "b"],
  ["11-08", "شام بیرون", 400, "رستوران", "a"],
  ["11-01", "اجاره خانه", 5000, "اجاره", "b"],
  ["12-20", "انتقال بین کارت‌ها", 9000, "Card Transfer", "a"],
  ["12-20", "خرید ناموفق", 8000, "قهوه", "b", null, "failed"],
] as const;
const deposits = [
  ["12-08", "حقوق شرکت", 12000, "حقوق", "b"],
  ["12-18", "طراحی سایت", 3000, "پروژه", "a"],
  ["11-07", "حقوق شرکت", 12000, "حقوق", "b"],
] as const;
function attrs(id: number, date: string, value: number, cardId: string) {
  return {
    _id: String(id),
    _creationTime: id,
    userId: "test",
    date: +new Date("2026-" + date + "T12:00:00"),
    amount: value * 1000,
    cardId,
  };
}
const data: Data = {
  expenses: expenses.map(
    ([date, title, value, cat, card, person, syncStatus], i) => ({
      ...attrs(i, date, value, card),
      title,
      category: [cat],
      for: person ? [person] : [],
      syncStatus,
    }),
  ),
  income: deposits.map(([date, source, value, category, card], i) => ({
    ...attrs(i + 50, date, value, card),
    source,
    category,
  })),
  cards: ["ملت", "سامان"].map((cardName, i) => ({
    cardName,
    cardId: i ? "b" : "a",
    balance: 0,
    totalIncome: 0,
    totalExpenses: 0,
  })),
};
const responses: Record<string, unknown> = {
  B1: {},
  B2: {
    kind: "expense",
    operation: "sum",
    terms: ["کادو", "هدیه", "gift"],
    person: "سارا",
  },
  F1: {
    kind: "expense",
    operation: "sum",
    terms: ["coffee", "قهوه"],
    person: "",
  },
  H1: { kind: "expense", operation: "sum", terms: [] },
  I1: {
    kind: "reduce",
    percent: 25,
    group: {
      kind: "expense",
      label: "رستوران",
      terms: ["رستوران", "restaurant"],
      person: "",
    },
  },
  O1: {
    kind: "compare",
    operation: "sum",
    groups: [
      { kind: "expense", label: "قهوه", terms: ["قهوه", "coffee"], person: "" },
      {
        kind: "expense",
        label: "رستوران",
        terms: ["رستوران", "restaurant"],
        person: "",
      },
    ],
  },
};

type Scenario = [
  string,
  string,
  [question: string, required: string[]][],
  { empty?: boolean; single?: boolean; calendar?: "jalali" }?,
];
const scenarios: Scenario[] = [
  [
    "A",
    "کاربر روزمره",
    [
      ["این ماه چقدر خرج کردم؟", ["(10) · 7,300,000 T"]],
      [
        "چی بوده این هزینه‌ها؟",
        [
          "صبحانه کافه بهار",
          "بنزین ماشین",
          "سفارش اسنپ‌فود",
          "اسنپ محل کار",
          "ادوکلن",
          "۵ مورد دیگر",
        ],
      ],
      ["ادامه", ["کتاب تولد", "لاته", "اسپرسو", "شام تولد", "اجاره خانه"]],
      ["جمعشون چقدر بود؟", ["7,300,000 T"]],
      ["ماه قبل چی؟", ["(6) · 6,000,000 T"]],
      ["میانگینشون چقدر بود؟", ["1,000,000 T"]],
      ["چند تا بودن؟", ["تعداد هزینه · 6"]],
      [
        "ریز هزینه‌ها رو بگو",
        [
          "بلیت کنسرت",
          "سرویس تاکسی",
          "گل تولد",
          "قهوه ترک",
          "شام بیرون",
          "۱ مورد دیگر",
        ],
      ],
      ["ادامه", ["6. اجاره خانه", "5,000,000 T", "2026/11/01"]],
    ],
  ],
  [
    "B",
    "خرید هدیه برای خانواده",
    [
      ["چقدر برای سارا کادو خریدم؟", ["بازه"]],
      ["این ماه", ["سارا", "(1) · 400,000 T"]],
      ["دقیقاً چی براش گرفتم؟", ["کتاب تولد", "400,000 T", "2026/12/13"]],
      ["برای علی چی؟", ["علی", "(1) · 300,000 T"]],
      ["از کدوم کارت بود؟", ["ادوکلن", "علی", "سامان"]],
    ],
  ],
  [
    "C",
    "مشتری کافه",
    [
      ["این ماه چقدر پول قهوه دادم؟", ["(2) · 200,000 T"]],
      ["جزئیاتش رو بگو", ["لاته · 80,000 T", "اسپرسو · 120,000 T"]],
      ["ماه قبل چی؟", ["قهوه ترک · 50,000 T", "2026/11/10"]],
      ["این ماه چند بار قهوه خریدم؟", ["تعداد هزینه · 2"]],
      ["جمعش چقدر شد؟", ["200,000 T"]],
    ],
  ],
  [
    "D",
    "فریلنسر",
    [
      ["این ماه چقدر درآمد داشتم؟", ["(2) · 15,000,000 T"]],
      [
        "ریز درآمدهامو بگو",
        ["طراحی سایت · 3,000,000 T", "حقوق شرکت · 12,000,000 T"],
      ],
      ["حالا این ماه چقدر خرج کردم؟", ["(10) · 7,300,000 T"]],
      ["پس از درآمد این ماه چقدر برام مونده؟", ["7,700,000 T"]],
    ],
  ],
  [
    "E",
    "دارنده چند کارت",
    [
      ["این ماه با کارت ملت چقدر خرج کردم؟", ["ملت", "(6) · 1,570,000 T"]],
      ["با سامان چطور؟", ["سامان", "(4) · 5,730,000 T"]],
    ],
  ],
  [
    "F",
    "کاربر انگلیسی‌زبان",
    [
      ["How much did I spend on coffee this month?", ["(2) · 200,000 T"]],
      ["What about last month?", ["50,000 T"]],
      ["What was that purchase?", ["قهوه ترک · 50,000 T", "2026/11/10"]],
      [
        "Show me my expenses today",
        ["صبحانه کافه بهار", "100,000 T", "2026/12/20", "ملت"],
      ],
    ],
  ],
  [
    "G",
    "کاربر تقویم شمسی",
    [
      ["این ماه چقدر هزینه کردم؟", ["1405-09-01", "(11) · 7,550,000 T"]],
      ["ماه پیش چطور؟", ["1405-08-01", "(5) · 5,750,000 T"]],
      [
        "از ۱۵ تا ۲۵ آذر ۱۴۰۵ چقدر خرج کردم؟",
        ["1405-09-15 – 1405-09-25", "(4) · 930,000 T"],
      ],
    ],
    { calendar: "jalali" },
  ],
  [
    "H",
    "پیگیر رشد هزینه‌ها",
    [
      [
        "این ماه نسبت به ماه قبل چند درصد بیشتر خرج کردم؟",
        ["1,300,000 T بیشتر (21.67٪)"],
      ],
      [
        "کدوم دسته بیشترین رشد درصدی رو داشته؟",
        ["1. قهوه · 50,000 T → 200,000 T", "300٪"],
      ],
    ],
  ],
  [
    "I",
    "بودجه‌بندی خانواده",
    [
      [
        "اگه این ماه پول رستوران رو ۲۵ درصد کم می‌کردم چقدر پس‌انداز می‌کردم؟",
        ["700,000 T", "175,000 T", "525,000 T"],
      ],
    ],
  ],
  [
    "J",
    "مسافر شهری",
    [
      ["این ماه بیشتر پول اسنپ دادم یا ماشین شخصی؟", ["بنزین", "بیمه"]],
      ["فقط بنزین", ["اسنپ (1) · 150,000 T", "بنزین (1) · 200,000 T"]],
    ],
  ],
  [
    "K",
    "کاربر با خریدهای سنگین",
    [
      ["بیشترین هزینه این ماه چقدر بود؟", ["5,000,000 T"]],
      ["چی بود؟", ["اجاره خانه", "2026/12/01", "سامان"]],
      [
        "سه تا از گرون‌ترین خریدهام رو این ماه به ترتیب بگو",
        [
          "1. اجاره خانه · 5,000,000 T",
          "2. شام تولد · 600,000 T",
          "3. کتاب تولد · 400,000 T",
        ],
      ],
    ],
  ],
  [
    "L",
    "بررسی خریدهای خرد",
    [
      [
        "این ماه فقط هزینه‌های زیر ۲۰۰ هزار تومن رو لیست کن",
        ["(4) · 450,000 T", "صبحانه", "اسنپ محل کار", "لاته", "اسپرسو"],
      ],
      ["چند تا بودن؟", ["تعداد هزینه · 4"]],
    ],
  ],
  [
    "M",
    "کاربر تازه‌وارد بدون تراکنش",
    [
      ["امروز چی خریدم؟", ["2026-12-20", "تراکنشی پیدا نشد"]],
      ["دیروز چی؟", ["2026-12-19", "تراکنشی پیدا نشد"]],
    ],
    { empty: true },
  ],
  [
    "N",
    "مستأجر",
    [
      ["این ماه به جز اجاره خونه چقدر خرج کردم؟", ["(9) · 2,300,000 T"]],
      ["میانگینشون چقدر بود؟", ["255,555.556 T"]],
      ["فقط هزینه‌های رستوران چقدر شد؟", ["(2) · 700,000 T"]],
    ],
  ],
  [
    "O",
    "کاربر مقایسه‌گر",
    [
      [
        "این ماه بیشتر پول قهوه دادم یا رستوران؟",
        ["200,000 T", "700,000 T", "500,000 T بیشتر"],
      ],
      [
        "ریز هزینه‌های رستوران رو بگو",
        ["صبحانه کافه بهار · 100,000 T", "شام تولد · 600,000 T"],
      ],
    ],
  ],
  [
    "P",
    "گزارش هفتگی",
    [
      [
        "تو ۷ روز گذشته با احتساب امروز چه هزینه‌هایی کردم؟",
        [
          "2026-12-14 – 2026-12-20",
          "(5) · 1,100,000 T",
          "صبحانه کافه بهار",
          "بنزین ماشین",
          "سفارش اسنپ‌فود",
          "اسنپ محل کار",
          "ادوکلن",
        ],
      ],
    ],
  ],
  [
    "Q",
    "صاحب دو دستگاه",
    [
      [
        "ریز هزینه‌های این ماه رو نشون بده",
        [
          "صبحانه کافه بهار",
          "بنزین ماشین",
          "سفارش اسنپ‌فود",
          "اسنپ محل کار",
          "ادوکلن",
          "۵ مورد دیگر",
        ],
      ],
      ["ادامه", ["کتاب تولد", "لاته", "اسپرسو", "شام تولد", "اجاره خانه"]],
    ],
  ],
  [
    "R",
    "سهم هر دسته",
    [["این ماه چند درصد هزینه‌هام برای اجاره بوده؟", ["68.49٪"]]],
  ],
  [
    "S",
    "تحلیلگر هزینه‌ها",
    [
      [
        "این ماه نسبت به ماه قبل کدوم دسته بیشترین رشد درصدی رو داشته؟",
        ["1. قهوه · 50,000 T → 200,000 T", "300٪"],
      ],
    ],
  ],
  [
    "T",
    "کاربر با بودجه مشخص",
    [
      [
        "این ماه بودجه‌م ۸ میلیون تومنه، چقدر دیگه می‌تونم خرج کنم؟",
        ["700,000 T"],
      ],
    ],
  ],
  [
    "U",
    "کنترل خرج روزانه",
    [
      [
        "آخرین خرید این ماه من چی بود؟",
        ["صبحانه کافه بهار", "100,000 T", "2026/12/20", "ملت"],
      ],
    ],
  ],
  [
    "V",
    "گفت‌وگوی اصلی با یک هزینهٔ آزمایشی",
    [
      [
        "How did my spending change this month vs last month?",
        ["2026-11-30 (0)", "2026-12-31 (1) · 100,000 T", "Insufficient data"],
      ],
      [
        "این ماه چه هزینه ای کردم؟",
        ["صبحانه کافه بهار", "100,000 T", "2026/12/20", "ملت"],
      ],
      [
        "چی بوده این هزینه؟",
        ["صبحانه کافه بهار", "100,000 T", "2026/12/20", "ملت"],
      ],
    ],
    { single: true },
  ],
  [
    "W",
    "کاربر انگلیسی‌زبان در چت جدید",
    [
      [
        "Show me my expenses today",
        ["صبحانه کافه بهار", "100,000 T", "2026/12/20", "ملت"],
      ],
    ],
  ],
];
test.each(scenarios)("%s – %s", async (id, _, steps, options = {}) => {
  const fixture = options.empty
    ? { expenses: [], income: [] }
    : options.single
      ? { ...data, expenses: data.expenses.slice(0, 1), income: [] }
      : data;
  const settings = {
    currency: "IRR" as const,
    calendar: options.calendar ?? "gregorian",
  };
  const turns: Chat["turns"] = [];
  for (const [index, [question, required]] of steps.entries()) {
    const key = id + (index + 1);
    const parser: Parse = async (input) => {
      expect(input.history.length).toBeLessThanOrEqual(5);
      expect(
        input.history.reduce((n, m) => n + m.content.length, 0),
      ).toBeLessThanOrEqual(600);
      if (!(key in responses))
        throw Error("Unexpected model request at " + key);
      return JSON.stringify(responses[key]);
    };
    // Device Q2 only has the text synchronized by the server.
    if (key === "Q2") delete turns[0].selection;
    const result = await answer(
      question,
      turns,
      fixture,
      settings,
      parser,
      now,
    );
    expect(result.pending).toBe(["B1", "J1"].includes(key));
    expect(result.answer.length).toBeLessThanOrEqual(2000);
    expect(result.answer).not.toMatch(/انتقال بین کارت‌ها|خرید ناموفق/);
    let offset = 0;
    for (const token of required) {
      const pos = result.answer.indexOf(token, offset);
      if (pos < 0)
        throw Error(key + " missing " + token + " in " + result.answer);
      offset = pos + token.length;
    }
    if (key === "L1") expect(result.answer).not.toContain("بنزین");
    if (key === "A3" || key === "Q2")
      expect(result.answer).not.toMatch(/صبحانه|بنزین|اسنپ|ادوکلن/);
    if (["U1", "F4", "W1", "K2"].includes(key))
      expect(result.answer.split("\n\n")).toHaveLength(2);
    turns.push({ question, ...result, sent: index, received: index + 1 });
  }
});

const settings = { calendar: "gregorian", currency: "IRR" } as const;
const offline: Parse = async () => {
  throw Error("Unexpected model request");
};
const ask = (
  q: string,
  turns: Chat["turns"] = [],
  fixture = data,
  parser = offline,
) => answer(q, turns, fixture, settings, parser, now);

test.each([
  ["این ماه چند خرید زیر ۲۰۰ هزار تومن داشتم؟", 4],
  ["این ماه چند خرید حداکثر ۲۰۰٬۰۰۰ تومان داشتم؟", 5],
  ["How many purchases over 200,000 this month?", 5],
  ["How many purchases at least 200,000 this month?", 6],
  ["این ماه چند خرید بالای ۱۰۰ هزار و زیر ۳۰۰ هزار داشتم؟", 3],
] as const)("strict and inclusive amount filters: %s", async (q, count) => {
  expect((await ask(q)).answer).toMatch(new RegExp(" · " + count + "$"));
});

test("a date clarification does not lose an amount constraint", async () => {
  const question = "لیست خریدهای زیر ۲۰۰ هزار تومن رو بده";
  const first = await ask(question, [], data, async () => "{}");
  expect(first.pending).toBe(true);
  const res = await ask("این ماه", [
    { question, ...first, sent: 1, received: 2 },
  ]);
  expect(res.answer).toContain("(4) · 450,000 T");
});

test("card matching works with Persian digits, fails closed on ambiguity, and keeps the date", async () => {
  const cards = data.cards!.map((card, i) => ({
    ...card,
    cardName: String(i + 1),
  }));
  const question = "این ماه با کارت ۱ چقدر خرج کردم؟";
  const res = await ask(question, [], { ...data, cards });
  expect(res.answer).toContain("1,570,000 T");
  const turns = [{ question, ...res, sent: 1, received: 2 }];
  const other = await ask("با ۲ چی؟", turns, { ...data, cards });
  expect(other.answer).toContain("5,730,000 T");
  const duplicate = await ask(question, [], {
    ...data,
    cards: [...cards, cards[0]],
  });
  expect(duplicate.pending).toBe(true);
  expect(duplicate.answer).not.toMatch(/\d/);
});

test("a budget can be overdrawn and can carry over to another month", async () => {
  const question = "بودجه‌م ۶ میلیون تومنه این ماه چقدر مونده؟";
  const first = await ask(question);
  expect(first.answer).toContain("بیش از بودجه · 1,300,000 T");
  const prev = await ask("ماه قبل چی؟", [
    { question, ...first, sent: 1, received: 2 },
  ]);
  expect(prev.answer).toContain("ماندهٔ بودجه · 0 T");
});

test("ranking is ordered across pages and doesn't mutate the store", async () => {
  const before = data.expenses.map((r) => r._id);
  const question = "List the 7 cheapest purchases this month";
  const first = await ask(question);
  expect(first.answer).toMatch(/1\. لاته[^]*5\. بنزین/);
  const next = await ask("more", [
    { question, ...first, sent: 1, received: 2 },
  ]);
  expect(next.answer).toMatch(/6\. ادوکلن[^]*7\. سفارش/);
  expect(data.expenses.map((r) => r._id)).toEqual(before);
});

test("only a compact history is provided even for long ongoing clarifications", async () => {
  const h = Array.from({ length: 12 }, (_, i) => ({
    question: String(i) + "Q".repeat(499),
    answer: "A".repeat(200) + "\nprivate",
    sent: i,
    received: i,
    pending: true,
  }));
  const parse = jest.fn(async (input: Parameters<Parse>[0]) => {
    expect(input.history.length).toBeLessThanOrEqual(5);
    expect(input.history[0].content.startsWith("0Q")).toBe(true);
    expect(
      input.history.reduce((s, m) => s + m.content.length, 0),
    ).toBeLessThanOrEqual(600);
    expect(JSON.stringify(input.history)).not.toContain("private");
    return "{}";
  });
  await ask("Something else?", h, data, parse);
  expect(parse).toHaveBeenCalled();
});
