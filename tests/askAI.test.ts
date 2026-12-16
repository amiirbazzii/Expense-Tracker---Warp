import { answer } from "@/features/ask-ai/answer";
const now = new Date(2026, 11, 16, 14);
const settings = { calendar: "jalali", currency: "IRR" } as const;
const gift = {
  _id: "1",
  _creationTime: 1,
  userId: "u",
  title: "تولد",
  category: ["هدیه"],
  for: ["سارا"],
  amount: 2000000,
  date: now.valueOf(),
};
const data = {
  expenses: [
    gift,
    { ...gift, date: new Date(2026, 10, 5).valueOf() },
    { ...gift, for: ["علی"] },
    { ...gift, category: ["غذا"] },
  ],
  income: [],
};
const filters = JSON.stringify({
  kind: "expense",
  operation: "sum",
  terms: ["کادو", "هدیه"],
  person: "سارا",
});
const question = "چند میلیون کادو برای سارا خریدم؟";
test("no period asks before accessing transactions or requesting filters", async () => {
  const parse = jest.fn().mockResolvedValue("{}");
  const result = await answer(
    question,
    [],
    {
      get expenses(): never {
        throw Error("early read");
      },
      income: [],
    },
    settings,
    parse,
    now,
  );
  expect(result.pending).toBe(true);
  expect(parse).toHaveBeenCalledTimes(1);
  expect(parse).toHaveBeenCalledWith(
    expect.objectContaining({ stage: "time" }),
  );
});
test.each([
  ["این ماه", "2,000,000"],
  ["کلاً", "4,000,000"],
  ["ماه قبل", "2,000,000"],
])("resolves %s against original question", async (period, total) => {
  const parse = jest.fn().mockResolvedValue(filters);
  const result = await answer(
    period,
    [{ question, answer: "?", sent: 1, received: 2, pending: true }],
    data,
    settings,
    parse,
    now,
  );
  expect(result.answer).toContain(total);
  expect(parse).toHaveBeenCalledWith(
    expect.objectContaining({
      stage: "filters",
      latest: period,
      history: [
        { role: "user", content: question },
        { role: "assistant", content: "?" },
      ],
    }),
  );
  expect(JSON.stringify(parse.mock.calls)).not.toContain("تولد");
});
test("rejects invented time", async () => {
  const result = await answer(
    question,
    [],
    data,
    settings,
    async () =>
      JSON.stringify({
        quote: "امروز",
        start: "1405-09-25",
        end: "1405-09-25",
      }),
    now,
  );
  expect(result.pending).toBe(true);
});
test("inclusive Jalali end date", async () => {
  const parse = jest
    .fn()
    .mockResolvedValueOnce(
      JSON.stringify({ quote: "آذر", start: "1405-09-01", end: "1405-09-25" }),
    )
    .mockResolvedValueOnce(filters);
  expect(
    (await answer("آذر " + question, [], data, settings, parse, now)).answer,
  ).toContain("2,000,000");
});

test("only the five most recent messages reach both stages without computed totals", async () => {
  const turns = Array.from({ length: 200 }, (_, i) => ({
    question: "q" + i,
    answer: "a" + i + "\nTotal expenses (2): $900",
    sent: i,
    received: i,
    pending: false,
  }));
  const parse = jest
    .fn()
    .mockResolvedValueOnce(
      JSON.stringify({ quote: "آذر", start: "1405-09-01", end: "1405-09-25" }),
    )
    .mockResolvedValueOnce(filters);
  await answer("آذر " + question, turns, data, settings, parse, now);
  expect(parse).toHaveBeenCalledTimes(2);
  for (const [request] of parse.mock.calls)
    expect(request.history.map((m: { content: string }) => m.content)).toEqual([
      "a197",
      "q198",
      "a198",
      "q199",
      "a199",
    ]);
});
