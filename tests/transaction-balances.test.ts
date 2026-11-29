import { describe, expect, test } from "@jest/globals";
import {
  calculateRecentTransactionBalances,
  RECENT_TRANSACTION_BALANCE_LIMIT,
  type BalanceTransaction,
} from "../src/lib/store/transactionBalances";

const transaction = (
  id: string,
  createdAt: number,
  amount: number,
  cardId = "card-local",
  syncStatus?: string,
  date = createdAt,
): BalanceTransaction => ({
  id,
  createdAt,
  date,
  amount,
  cardId,
  syncStatus,
});

const cards = [{ id: "card-local", cloudId: "card-cloud" }];

describe("calculateRecentTransactionBalances", () => {
  test("returns the card balance immediately after each transaction", () => {
    const balances = calculateRecentTransactionBalances(
      [
        transaction("expense-31k", 2, 31_000),
        transaction("expense-50k", 3, 50_000),
      ],
      [transaction("income-200k", 1, 200_000)],
      cards,
    );

    expect(balances.get("income-200k")).toBe(200_000);
    expect(balances.get("expense-31k")).toBe(169_000);
    expect(balances.get("expense-50k")).toBe(119_000);
  });

  test("uses transaction dates when a backdated row is registered later", () => {
    const balances = calculateRecentTransactionBalances(
      [
        transaction(
          "backdated-expense",
          30,
          31_000,
          "card-local",
          undefined,
          2,
        ),
      ],
      [
        transaction("opening-income", 10, 200_000, "card-local", undefined, 1),
        transaction("later-income", 20, 50_000, "card-local", undefined, 3),
      ],
      cards,
    );

    expect(balances.get("backdated-expense")).toBe(169_000);
    expect(balances.get("later-income")).toBe(219_000);
  });

  test("keeps an independent running balance for every card", () => {
    const balances = calculateRecentTransactionBalances(
      [transaction("expense-a", 3, 31_000, "card-a")],
      [
        transaction("income-a", 1, 200_000, "card-a"),
        transaction("income-b", 2, 50_000, "card-b"),
      ],
      [{ id: "card-a" }, { id: "card-b" }],
    );

    expect(balances.get("expense-a")).toBe(169_000);
    expect(balances.get("income-b")).toBe(50_000);
  });

  test("recognizes local and cloud IDs as the same card", () => {
    const balances = calculateRecentTransactionBalances(
      [transaction("expense-local", 2, 31_000, "card-local")],
      [transaction("income-cloud", 1, 200_000, "card-cloud")],
      cards,
    );

    expect(balances.get("expense-local")).toBe(169_000);
  });

  test("exposes balances only for the 30 newest valid transactions", () => {
    const expenses = Array.from({ length: 30 }, (_, index) =>
      transaction(`expense-${index + 1}`, index + 2, 1_000),
    );
    const balances = calculateRecentTransactionBalances(
      expenses,
      [transaction("opening-income", 1, 200_000)],
      cards,
    );

    expect(RECENT_TRANSACTION_BALANCE_LIMIT).toBe(30);
    expect(balances.size).toBe(30);
    expect(balances.has("opening-income")).toBe(false);
    expect(balances.get("expense-1")).toBe(199_000);
    expect(balances.get("expense-30")).toBe(170_000);
  });

  test("does not count or apply rejected transactions", () => {
    const balances = calculateRecentTransactionBalances(
      [transaction("rejected-expense", 2, 50_000, "card-local", "failed")],
      [
        transaction("income-200k", 1, 200_000),
        transaction("income-20k", 3, 20_000),
      ],
      cards,
    );

    expect(balances.has("rejected-expense")).toBe(false);
    expect(balances.get("income-20k")).toBe(220_000);
  });
});
