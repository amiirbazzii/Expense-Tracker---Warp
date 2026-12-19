import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useExpenseForm } from "@/hooks/useExpenseForm";
import { useIncomeForm } from "@/hooks/useIncomeForm";
import { EditExpenseSheet } from "@/components/EditExpenseSheet";
import { EditIncomeSheet } from "@/components/EditIncomeSheet";
import { localDataStore } from "@/lib/store";
import { newestTransactionFirst, transactionTimestamp } from "@/lib/transactionDates";
import type { Id } from "../convex/_generated/dataModel";

const original = new Date(2026, 1, 23, 0, 7, 26, 542).getTime();
const common = { _creationTime: 1, userId: "u", date: original, cardId: "card", amount: 120 };
const expense = { ...common, _id: "e", title: "Tea", category: ["Food"], for: ["Work"] };
const income = { ...common, _id: "i", source: "Cafe", category: "Pay", notes: "Shift" };

jest.mock("@/lib/store", () => ({
  localDataStore: {
    addExpense: jest.fn(),
    addIncome: jest.fn(),
    updateExpense: jest.fn(async () => expense),
    updateIncome: jest.fn(async () => income),
  },
}));
jest.mock("@/hooks/useLocalData", () => ({
  useLocalData: () => ({
    expenses: [expense],
    income: [income],
    categories: [],
    forValues: [],
    cards: [{ cardId: "card", cardName: "Daily" }],
  }),
}));
jest.mock("@/contexts/SettingsContext", () => ({ useSettings: () => ({ settings: null }) }));

const event = { preventDefault: jest.fn() } as unknown as React.FormEvent;

beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  jest.useRealTimers();
});

it("keeps the exact expense instant when the dashboard sheet edits a title", async () => {
  const onClose = jest.fn();
  const user = userEvent.setup();
  render(<EditExpenseSheet open expenseId={"e" as Id<"expenses">} onClose={onClose} />);
  const title = screen.getByDisplayValue("Tea");
  await user.type(title, " and cake");
  await user.click(screen.getByRole("button", { name: "Update Expense" }));
  expect(localDataStore.updateExpense).toHaveBeenCalledWith(
    "e",
    expect.objectContaining({
      date: original,
      title: "Tea and cake",
    }),
  );
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("keeps the exact income instant when editing the notes in a sheet", async () => {
  const user = userEvent.setup();
  render(<EditIncomeSheet open incomeId={"i" as Id<"income">} onClose={jest.fn()} />);
  await user.type(screen.getByDisplayValue("Shift"), " 2");
  await user.click(screen.getByRole("button", { name: "Update Income" }));
  expect(localDataStore.updateIncome).toHaveBeenCalledWith(
    "i",
    expect.objectContaining({
      date: original,
      notes: "Shift 2",
    }),
  );
});

it("changes only the calendar day in both edit forms, including across time offset changes", async () => {
  const a = renderHook(() => useExpenseForm({ existingExpense: expense, expenseId: expense._id }));
  const b = renderHook(() => useIncomeForm({ existingIncome: income, incomeId: income._id }));
  act(() => {
    a.result.current.handleDateChange("2026-07-15");
    b.result.current.handleDateChange("2026-07-15");
  });
  await act(async () => {
    await a.result.current.handleSubmit(event);
    await b.result.current.handleSubmit(event);
  });
  const date = new Date(2026, 6, 15, 0, 7, 26, 542).getTime();
  expect(localDataStore.updateExpense).toHaveBeenCalledWith("e", expect.objectContaining({ date }));
  expect(localDataStore.updateIncome).toHaveBeenCalledWith("i", expect.objectContaining({ date }));
});

it("uses the submit clock across midnight, resets, and explicit backdating", async () => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 0, 21, 23, 59));
  const { result } = renderHook(() => useExpenseForm());
  const second = renderHook(() => useIncomeForm());
  const fill = () =>
    act(() => {
      for (const form of [result.current, second.result.current]) {
        form.setField("amount", "12");
        form.setField("cardId", "c");
        form.setField("category", ["Food"]);
      }
      result.current.setField("title", "Tea");
      second.result.current.setField("source", "Job");
    });
  fill();
  const now = new Date(2026, 0, 22, 0, 3, 12, 123);
  jest.setSystemTime(now);
  await act(async () => {
    await result.current.handleSubmit(event);
    await second.result.current.handleSubmit(event);
  });
  expect(localDataStore.addExpense).toHaveBeenCalledWith(
    expect.objectContaining({ date: now.getTime() }),
  );
  expect(localDataStore.addIncome).toHaveBeenCalledWith(
    expect.objectContaining({ date: now.getTime() }),
  );
  fill();
  act(() => result.current.handleDateChange("2025-12-02"));
  jest.setSystemTime(new Date(2026, 0, 22, 13, 26, 0, 789));
  await act(async () => result.current.handleSubmit(event));
  expect(localDataStore.addExpense).toHaveBeenLastCalledWith(
    expect.objectContaining({
      date: new Date(2025, 11, 2, 13, 26, 0, 789).getTime(),
    }),
  );
});

it("preserves the second occurrence of a repeated hour and breaks ties by registration order", () => {
  const repeated = Date.parse("2026-11-01T01:12:34.567-08:00");
  expect(transactionTimestamp(new Date(repeated), repeated)).toBe(repeated);
  const sorted = [expense, { ...income, _creationTime: 2 }].sort(newestTransactionFirst);
  expect(sorted.map((row) => row._id)).toEqual(["i", "e"]);
});
