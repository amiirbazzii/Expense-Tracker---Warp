import { reserveQuestion } from "../convex/aiLimits";
test("rolling hour counts per question including a time clarification", () => {
  const now = 10000000;
  let usage: Parameters<typeof reserveQuestion>[0] = [];
  for (let i = 0; i < 10; i++) {
    usage = reserveQuestion(usage, now + i, String(i), "time").active!;
  }
  expect(reserveQuestion(usage, now + 10, "new", "filters").retryAt).toBe(
    now + 3600000,
  );
  const clarified = reserveQuestion(usage, now + 11, "9", "time").active!;
  const done = reserveQuestion(clarified, now + 12, "9", "filters").active!;
  expect(done).toHaveLength(10);
  expect(reserveQuestion(done, now + 13, "9", "filters").retryAt).toBe(
    now + 3600000,
  );
  const next = reserveQuestion(done, now + 3600000, "next", "filters").active!;
  expect(next).toHaveLength(10);
  expect(
    reserveQuestion(next, now + 3600000, "another", "filters").retryAt,
  ).toBe(now + 3600001);
});
