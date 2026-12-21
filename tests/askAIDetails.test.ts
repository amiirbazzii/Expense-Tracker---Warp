import { answer, type Chat } from "@/features/ask-ai/answer";

const now = new Date(2026, 11, 20, 13);
const settings = { calendar: "gregorian", currency: "USD" } as const;
const sum = { kind: "expense", operation: "sum", terms: [], person: "" };
const model = (plan: unknown = sum) =>
  jest.fn().mockResolvedValue(JSON.stringify(plan));
const expense = {
  _id: "e",
  _creationTime: 1,
  userId: "test",
  title: "سرویس دوچرخه",
  amount: 1234,
  date: +now,
  category: ["تعمیر", "ورزش"],
  for: ["رضا"],
  cardId: "a",
};
const data = {
  expenses: [expense],
  income: [],
  cards: [
    {
      cardId: "a",
      cardName: "روزمره",
      totalIncome: 0,
      totalExpenses: 0,
      balance: 0,
      isArchived: false,
    },
  ],
};
const history = (
  question: string,
  reply: { pending: boolean; answer: string },
): Chat["turns"] => [{ question, ...reply, sent: +now, received: +now + 1 }];

test("the Persian conversation asks for actual items, then refers to the same expense", async () => {
  const parse = model();
  const question = "این ماه چه هزینه ای کردم؟";
  const first = await answer(question, [], data, settings, parse, now);
  const detail = await answer(
    "چی بوده این هزینه؟",
    history(question, first),
    data,
    settings,
    parse,
    now,
  );
  for (const result of [first, detail]) {
    expect(result.pending).toBe(false);
    for (const text of [
      "سرویس دوچرخه",
      "$1,234",
      "تعمیر، ورزش",
      "برای رضا",
      "روزمره",
      "2026/12/20",
    ])
      expect(result.answer).toContain(text);
  }
  expect(parse).not.toHaveBeenCalled();
});

test("resumes an existing saved monthly sum without asking for time again even after the month changes", async () => {
  const turns = history("این ماه", {
    pending: false,
    answer: "2026-12-01 – 2026-12-31\nجمع هزینه (1) · $1,234",
  });
  const parse = model();
  const result = await answer(
    "چی بوده این هزینه؟",
    turns,
    data,
    settings,
    parse,
    new Date(2027, 0, 6),
  );
  expect(result.answer).toContain(expense.title);
  expect(parse).not.toHaveBeenCalled();
});

test("uses original filters for a follow-up, respects new dates, then starts an independent query", async () => {
  const other = { ...expense, title: "other", for: ["someone else"] };
  const before = { ...expense, title: "older", date: +new Date(2026, 10, 7) };
  const filtered = {
    ...data,
    expenses: [
      expense,
      other,
      before,
      { ...expense, title: "blocked", syncStatus: "failed" as const },
      { ...expense, title: "transfer", category: ["Card Transfer"] },
      { ...expense, title: "excluded", category: ["تعمیر", "بیمه"] },
    ],
  };
  const parse = model({
    ...sum,
    terms: ["repairs", "تعمیر"],
    exclude: ["بیمه"],
    person: "رضا",
  });
  const question =
    "How much did I spend on repairs for Reza this month excluding insurance?";
  const first = await answer(question, [], filtered, settings, parse, now);
  expect(first.answer).not.toContain(expense.title);
  const second = await answer(
    "show me the details",
    history(question, first),
    filtered,
    settings,
    parse,
    now,
  );
  expect(second.answer).toContain(expense.title);
  expect(second.answer).not.toMatch(/other|blocked|transfer|older|excluded/);
  const third = await answer(
    "what about last month?",
    history("details", second),
    filtered,
    settings,
    parse,
    now,
  );
  expect(third.answer).toContain("older");
  expect(third.answer).not.toContain(expense.title);
  expect(parse).toHaveBeenCalledTimes(1);
  const independent = model(sum);
  const next = await answer(
    "How much did I spend today?",
    history("what about last month?", third),
    filtered,
    settings,
    independent,
    now,
  );
  expect(next.answer).toContain("Total expenses (3)");
  expect(next.answer).not.toContain(expense.title);
  expect(JSON.stringify(independent.mock.calls)).not.toMatch(
    /older|1,234|روزمره/,
  );
});

test("lists a long query in bounded pages, without sending transactions to the model", async () => {
  const bulk = {
    ...data,
    expenses: Array.from({ length: 14 }, (_, i) => ({
      ...expense,
      _id: String(i),
      title: "item-" + i + "!",
      date: +now - i * 1000,
    })),
  };
  const parse = model();
  const turns: Chat["turns"] = [];
  const pages: string[] = [];
  for (const question of ["List my expenses this month", "more", "more"]) {
    const result = await answer(question, turns, bulk, settings, parse, now);
    expect(result.answer.length).toBeLessThanOrEqual(2000);
    expect(result.pending).toBe(false);
    turns.push(...history(question, result));
    pages.push(result.answer);
  }
  expect(pages[0]).toContain("more");
  expect(pages[2]).not.toContain("more");
  expect(pages.join("\n").match(/item-\d+!/g)).toEqual(
    bulk.expenses.map((r) => r.title),
  );
  expect(parse).not.toHaveBeenCalled();
  await answer(
    "How much did I spend on public transport today?",
    turns,
    bulk,
    settings,
    parse,
    now,
  );
  const input = parse.mock.calls.at(-1)[0];
  expect(input.history.length).toBeLessThanOrEqual(5);
  expect(JSON.stringify(input)).not.toMatch(/item-|1,234|رضا|روزمره|ورزش/);
});

test("detail intent survives a time clarification without inventing dates", async () => {
  const parse = model().mockResolvedValueOnce("{}");
  const question = "ریز هزینه‌ها رو بگو";
  const ask = await answer(question, [], data, settings, parse, now);
  expect(ask.pending).toBe(true);
  const result = await answer(
    "امروز",
    history(question, ask),
    data,
    settings,
    parse,
    now,
  );
  expect(result.answer).toContain(expense.title);
});

test("a maximum only expands the matching transaction, preserving the Jalali date", async () => {
  const parse = model({ ...sum, operation: "max" });
  const monthly = {
    ...data,
    expenses: [expense, { ...expense, title: "cheaper", amount: 5 }],
  };
  const jalali = { ...settings, calendar: "jalali" as const };
  const first = await answer(
    "بیشترین هزینه این ماه؟",
    [],
    monthly,
    jalali,
    parse,
    now,
  );
  const result = await answer(
    "جزئیاتش رو بگو",
    history("بیشترین هزینه این ماه؟", first),
    monthly,
    jalali,
    parse,
    now,
  );
  expect(result.answer).toContain(expense.title);
  expect(result.answer).toContain("1405/09/");
  expect(result.answer).not.toContain("cheaper");
});

test("understands a model-recognized reference, but never takes an invented period", async () => {
  const parse = model({ ...sum, terms: ["ورزش"] });
  const first = await answer(
    "هزینه ورزش این ماه چقدر بود؟",
    [],
    data,
    settings,
    parse,
    now,
  );
  const ref = model({ reference: "details" });
  const q = "میشه بگی این پول دقیقاً صرف چی شده؟";
  const result = await answer(
    q,
    history("هزینه ورزش این ماه چقدر بود؟", first),
    data,
    settings,
    ref,
    now,
  );
  expect(result.answer).toContain(expense.title);
  expect(ref).toHaveBeenCalledTimes(1);
  expect((await answer(q, [], data, settings, ref, now)).pending).toBe(true);
  const invalid = model({ reference: "details", start: "2021-11-10" });
  expect(
    (
      await answer(
        q,
        history("هزینه ورزش این ماه چقدر بود؟", first),
        data,
        settings,
        invalid,
        now,
      )
    ).pending,
  ).toBe(true);
});

test("can change just the filter and keep the prior period", async () => {
  const prior = await answer(
    "Coffee this month",
    [],
    data,
    settings,
    model({ ...sum, terms: ["coffee"] }),
    now,
  );
  const parse = model({
    ...sum,
    terms: ["ورزش"],
    details: true,
  }).mockResolvedValueOnce('{"reference":"period"}');
  const result = await answer(
    "What about sports?",
    history("Coffee this month", prior),
    data,
    settings,
    parse,
    now,
  );
  expect(result.answer).toContain(expense.title);
  expect(result.answer).not.toContain("coffee");
  expect(parse).toHaveBeenCalledTimes(2);
});

test("a comparison with only one populated period allows an unambiguous reference", async () => {
  const question = "This month vs last month";
  const first = await answer(question, [], data, settings, model(), now);
  const parse = model();
  const next = await answer(
    "What was that expense?",
    history(question, first),
    data,
    settings,
    parse,
    now,
  );
  expect(next.answer).toContain(expense.title);
  expect(parse).not.toHaveBeenCalled();
});

test("lists stop at the storage budget and continue with the first omitted item", async () => {
  const bulk = {
    ...data,
    expenses: Array.from({ length: 4 }, (_, i) => ({
      ...expense,
      _id: String(i),
      title: "item" + i + " " + "A".repeat(850),
    })),
  };
  const parse = model();
  const first = await answer(
    "ریز هزینه‌ها این ماه",
    [],
    bulk,
    settings,
    parse,
    now,
  );
  expect(first.answer.length).toBeLessThanOrEqual(2000);
  const count = first.answer.match(/item\d/g)!.length;
  const next = await answer(
    "ادامه",
    history("ریز هزینه‌ها این ماه", first),
    bulk,
    settings,
    parse,
    now,
  );
  expect(next.answer).toContain("item" + count);
  expect(next.answer.length).toBeLessThanOrEqual(2000);
  expect(parse).not.toHaveBeenCalled();
});

test("doesn't carry an expense over to a new income question", async () => {
  const prior = await answer(
    "spending today",
    [],
    data,
    settings,
    model(),
    now,
  );
  const parse = model({ ...sum, kind: "income", details: true });
  const result = await answer(
    "Show me my income this month",
    history("spending today", prior),
    data,
    settings,
    parse,
    now,
  );
  expect(result.answer).toContain("No matching transactions");
  expect(result.answer).not.toContain(expense.title);
  expect(parse).not.toHaveBeenCalled();
});
