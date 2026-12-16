import { answer, type Chat } from "@/features/ask-ai/answer";

const now = new Date(2026, 11, 16, 14);
const settings = { calendar: "jalali", currency: "IRR" } as const;
const before = new Date(2026, 10, 9).valueOf();
const row = (
  title: string,
  amount: number,
  category: string[] = [],
  date = +now,
) => ({
  _id: title,
  _creationTime: 1,
  userId: "u",
  title,
  amount,
  category,
  for: [],
  date,
});
const filter = { kind: "expense", terms: [], person: "" };
const sum = { ...filter, operation: "sum" };
const parse = (plan: unknown) =>
  jest.fn().mockResolvedValue(JSON.stringify(plan));
const data = {
  expenses: [
    row("اسنپ سر کار", 120, ["اسنپ"]),
    row("اسنپ‌فود", 670),
    row("اسنپ مارکت", 500),
    row("بنزین ماشین", 80, ["خودرو"]),
    row("تعویض روغن", 100),
    row("بیمه عمر", 890),
  ],
  income: [],
};
const question =
  "هزینه های اسنپ من بیشتر بوده تا الان یا هزینه هایی که برای ماشین خودم کردم کلا بررسی کن";
function turn(question: string, result: { answer: string; pending: boolean }) {
  return { question, ...result, sent: 1, received: 2 };
}

test("Snapp vs car asks about ownership costs and respects the choice after restoring history", async () => {
  const model = parse({ kind: "unsupported" });
  const first = await answer(question, [], data, settings, model, now);
  expect(first.pending).toBe(true);
  expect(first.answer).toMatch(/بنزین.*تعمیرات/);
  const turns = [turn(question, first)];
  const all = await answer(
    "آره همه رو حساب کن",
    turns,
    data,
    settings,
    model,
    now,
  );
  expect(all.pending).toBe(false);
  expect(all.answer).toContain("اسنپ (1) · 120 T");
  expect(all.answer).toContain("ماشین شخصی (2) · 180 T");
  expect(all.answer).toContain("ماشین شخصی نسبت به اسنپ · 60 T بیشتر (50٪)");
  const fuel = await answer("فقط بنزین", turns, data, settings, model, now);
  expect(fuel.answer).toContain("اسنپ نسبت به بنزین · 40 T بیشتر (50٪)");
});

const monthly = {
  expenses: [
    row("a", 100, ["رستوران"], before),
    row("b", 10, ["تاکسی"], before),
    row("c", 160, ["رستوران"]),
    row("d", 40, ["تاکسی"]),
    row("e", 20, ["ورزش"]),
    row("transfer", 500, ["Card Transfer"]),
    { ...row("failed", 1000), syncStatus: "failed" as const },
  ],
  income: [],
};
const months = "این ماه نسبت به ماه قبل";
test("uses earlier month as baseline and omits transfers and rejected rows", async () => {
  const model = parse(sum);
  const result = await answer(
    months + " چند درصد بیشتر خرج کردم؟",
    [],
    monthly,
    settings,
    model,
    now,
  );
  expect(result.answer).toContain("110 T بیشتر (100٪)");
  expect(result.answer).toContain("1405-08-01");
  expect(result.answer).toContain("1405-09-01");
  expect(model).toHaveBeenCalledTimes(1);
});
test.each([
  ["amount", "رستوران", "60 T بیشتر (60٪)"],
  ["percent", "تاکسی", "30 T بیشتر (300٪)"],
])(
  "ranks growth by %s and keeps local results out of follow-ups",
  async (by, category, change) => {
    const model = parse({ kind: "growth", by, filter });
    const first = await answer(
      "رشد دسته‌ها این ماه",
      [],
      monthly,
      settings,
      model,
      now,
    );
    expect(first.pending).toBe(true);
    const result = await answer(
      months,
      [turn("رشد دسته‌ها این ماه", first)],
      monthly,
      settings,
      model,
      now,
    );
    expect(result.answer).toContain("1. " + category);
    expect(result.answer).toContain(change);
    expect(result.answer).not.toMatch(/Infinity|NaN/);
    const next = parse(sum);
    await answer(
      "امروز چقدر خرج کردم؟",
      [turn(months, result)],
      monthly,
      settings,
      next,
      now,
    );
    expect(JSON.stringify(next.mock.calls)).not.toMatch(
      /تاکسی|رستوران|160 T|300٪/,
    );
  },
);
test("clarifies a hypothetical reduction and retains the original period and filter", async () => {
  const question = "این ماه اگه هزینه رستوران رو کم کنم چی؟";
  const model = parse({
    kind: "reduce",
    group: { ...filter, label: "رستوران", terms: ["رستوران", "restaurant"] },
    percent: 50,
  });
  model.mockResolvedValueOnce(
    JSON.stringify({
      kind: "clarify",
      question: "چند درصد هزینهٔ رستوران رو کم می‌کنی؟",
    }),
  );
  const first = await answer(question, [], monthly, settings, model, now);
  expect(first.pending).toBe(true);
  const result = await answer(
    "نصفش کنم",
    [turn(question, first)],
    monthly,
    settings,
    model,
    now,
  );
  expect(model.mock.calls[1][0]).toMatchObject({
    stage: "filters",
    history: [{ content: question }, { content: first.answer }],
  });
  expect(result.answer).toContain("160 T");
  expect(result.answer).toContain("50٪ · 80 T");
  expect(result.answer).toContain("هزینهٔ جدید · 80 T");
});
test("compares arbitrary independent filters and asks on overlaps", async () => {
  const groups = [
    { ...filter, label: "Taxi", terms: ["تاکسی"] },
    { ...filter, label: "Food", terms: ["رستوران"] },
  ];
  const model = parse({ kind: "compare", operation: "sum", groups });
  const result = await answer(
    "Compare food vs taxis this month",
    [],
    monthly,
    settings,
    model,
    now,
  );
  expect(result.answer).toContain("Food vs Taxi · 120 T more (300%)");
  const overlap = await answer(
    "Compare food vs taxis this month",
    [],
    { expenses: [row("x", 10, ["تاکسی", "رستوران"])], income: [] },
    settings,
    model,
    now,
  );
  expect(overlap.pending).toBe(true);
  expect(overlap.answer).toMatch(/multiple groups/);
});
test("honors paired custom periods with inclusive endpoints in Gregorian calendar", async () => {
  const model = parse(sum).mockResolvedValueOnce(
    JSON.stringify({
      quote: "Dec 16",
      start: "2026-12-16",
      end: "2026-12-16",
      previous: { quote: "Nov 9", start: "2026-11-09", end: "2026-11-09" },
    }),
  );
  const r = await answer(
    "Compare Dec 16 vs Nov 9",
    [],
    monthly,
    { calendar: "gregorian", currency: "USD" },
    model,
    now,
  );
  expect(r.answer).toContain("$110 more (100%)");
});
test("no fabricated percentage or winner for zero baseline or missing data", async () => {
  const zero = await answer(
    months,
    [],
    { expenses: [row("a", 0, [], before), row("b", 5)], income: [] },
    settings,
    parse(sum),
    now,
  );
  expect(zero.answer).toMatch(/مبنای صفر/);
  const noBase = await answer(months, [], data, settings, parse(sum), now);
  expect(noBase.answer).toMatch(/اطلاعات کافی/);
  expect(noBase.answer).not.toMatch(/بیشتر|٪/);
});
test("keeps original intent in a bounded history across several clarifications", async () => {
  const turns: Chat["turns"] = ["compare costs", "this month", "food"].map(
    (q) => turn(q, { answer: "Which?", pending: true }),
  );
  const model = parse({ kind: "unsupported" });
  const r = await answer("vs fuel", turns, monthly, settings, model, now);
  const history = model.mock.calls[0][0].history;
  expect(history.length).toBeLessThanOrEqual(5);
  expect(history[0].content).toBe("compare costs");
  expect(r.pending).toBe(true);
});

test("does not apply an invented reduction and accepts Persian digits in a follow-up", async () => {
  const model = parse({
    kind: "reduce",
    percent: 25,
    group: { ...filter, label: "رستوران", terms: ["رستوران"] },
  });
  const question = "اگه این ماه هزینه رستورانم رو کم کنم چقدر می‌مونه؟";
  const first = await answer(question, [], monthly, settings, model, now);
  expect(first.pending).toBe(true);
  const result = await answer(
    "۲۵ درصد",
    [turn(question, first)],
    monthly,
    settings,
    model,
    now,
  );
  expect(result.answer).toContain("25٪ · 40 T");
});
test("a short reply can complete a missing growth baseline", async () => {
  const model = parse({ kind: "growth", filter, by: "amount" });
  const question = "این ماه رشد کدوم دسته بیشتر بوده؟";
  const first = await answer(question, [], monthly, settings, model, now);
  expect(first.pending).toBe(true);
  const result = await answer(
    "ماه قبل",
    [turn(question, first)],
    monthly,
    settings,
    model,
    now,
  );
  expect(result.answer).toContain("1. رستوران");
});

test("reports both the change per group and the leader for the latest period", async () => {
  const groups = [
    { ...filter, label: "Taxi", terms: ["تاکسی"] },
    { ...filter, label: "Food", terms: ["رستوران"] },
  ];
  const model = parse({ kind: "compare", operation: "sum", groups });
  const result = await answer(
    "Compare food vs taxis this month and last month",
    [],
    monthly,
    settings,
    model,
    now,
  );
  expect(result.answer).toContain("Taxi · 10 T → 40 T · 30 T more (300%)");
  expect(result.answer).toContain("Food · 100 T → 160 T · 60 T more (60%)");
  expect(result.answer).toContain("Latest period · Food vs Taxi");
});
