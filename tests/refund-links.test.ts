import { purchaseOptions, rankPurchases, reportExpenses } from "@/lib/refunds";
import { filterRows, inRange } from "@/features/dashboard/filters";
import type { ExpenseDoc } from "@/lib/store";

const purchase: ExpenseDoc = {
  _id: "buy", _creationTime: 1, userId: "u", title: "دیجی‌کالا", amount: 1000,
  date: Date.UTC(2026, 10, 25), category: ["Shopping"], for: ["Family"], cardId: "a",
};
const credit = { ...purchase, title: "Refund", _id: "credit", amount: -350,
  date: Date.UTC(2026, 11, 29), originalExpenseId: "buy", cardId: "b", category: ["Refund"], for: [] };

it("nets the purchase before period, card, category, person and amount filters without moving cash", () => {
  const ledger = [credit, purchase];
  const report = reportExpenses(ledger);
  const november = report.filter(row => row.cardId === "a" && inRange(row, {
    start: Date.UTC(2026, 10, 1), end: Date.UTC(2026, 10, 30),
  }));
  expect(filterRows(november, { categories: ["Shopping"], forValues: ["Family"], maxAmount: 650 }))
    .toEqual([{ ...purchase, amount: 650, refundedAmount: 350 }]);
  expect(report.filter(r => r.date === credit.date)).toHaveLength(0);
  expect(ledger.map(r => r.amount)).toEqual([-350, 1000]);
  expect(reportExpenses([credit, { ...purchase, date: 1, category: ["Books"] }])[0]).toMatchObject({ date: 1, category: ["Books"], amount: 650 });
});

it("handles full and multiple partial refunds, failure, missing purchase, and unlinking", () => {
  const other = { ...credit, _id: "credit2", amount: -650 };
  const all = [credit, purchase, other];
  expect(reportExpenses(all)[0].amount).toBe(0);
  expect(purchaseOptions(all, []).size).toBe(0);
  expect(purchaseOptions(all, [], "credit").get("buy")?.available).toBe(350);
  expect(reportExpenses([purchase, { ...credit, syncStatus: "failed" }])).toEqual([purchase]);
  expect(reportExpenses([credit])).toEqual([credit]);
  const unlinked = [purchase, { ...credit, originalExpenseId: undefined }];
  expect(reportExpenses(unlinked)).toBe(unlinked);
  expect(reportExpenses([{ ...purchase, amount: 0.3 }, { ...credit, amount: -0.1 }, { ...other, amount: -0.2 }])[0].amount).toBe(0);
});

it("uses matching reference, merchant, date, card and remaining amount. Equal amounts alone never auto-link", () => {
  const query = { amount: 1000, title: "Digikala", date: purchase.date + 200, cardId: "a" };
  const rank = (rows: ExpenseDoc[], match = query) => rankPurchases(purchaseOptions(rows, []), match);
  expect(rank([purchase]).suggested).toBe("buy");
  expect(rank([purchase, { ...purchase, _id: "second" }]).suggested).toBeUndefined();
  expect(rank([{ ...purchase, title: "Other" }]).suggested).toBeUndefined();
  expect(rank([purchase], { ...query, cardId: "b" }).suggested).toBeUndefined();
  const choices = purchaseOptions([{ ...purchase, receiptKeys: ["o:example"] }, credit], []);
  expect(rankPurchases(choices, { ...query, title: "Store refund", amount: 500, receiptKeys: ["o:example"] }).suggested).toBe("buy");
  expect(rank([purchase, credit]).best).toEqual([]);
  expect(rank([{ ...purchase, date: query.date + 1 }]).best).toEqual([]);
  expect(purchaseOptions([{ ...purchase, loanId: "l" }, { ...purchase, category: ["Card Transfer"] },
    { ...purchase, syncStatus: "failed" }, credit], []).size).toBe(0);
});
