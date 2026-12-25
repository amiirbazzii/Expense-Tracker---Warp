import { act, renderHook } from "@testing-library/react";
import { recordCardTransfer, useCardTransfer } from "@/hooks/useCardTransfer";
import { localStorageManager } from "@/lib/storage/LocalStorageManager";
import { mutationQueue } from "@/lib/queue/MutationQueueManager";

jest.mock("@/lib/store", () => ({ localDataStore: { refresh: jest.fn() } }));
jest.mock("@/lib/storage/LocalStorageManager", () => ({
  localStorageManager: {
    deleteExpense: jest.fn(),
    deleteIncome: jest.fn(),
    saveExpense: jest.fn(async () => ({ id: "e" })),
    saveIncome: jest.fn(async () => ({ id: "i" })),
  },
}));
jest.mock("@/lib/queue/MutationQueueManager", () => ({ mutationQueue: { enqueue: jest.fn() } }));

beforeEach(() => { jest.clearAllMocks(); });

it("queues the exact same timestamp as both local transfer records", async () => {
  const { result } = renderHook(() => useCardTransfer());
  act(() => {
    result.current.setFromCard("from");
    result.current.setToCard("to");
    result.current.setAmount("50");
  });
  await act(async () => result.current.handleTransfer([], "token"));
  const [expense] = jest.mocked(localStorageManager.saveExpense).mock.calls[0];
  expect(expense.date).toEqual(expect.any(Number));
  expect(localStorageManager.saveIncome).toHaveBeenCalledWith(
    expect.objectContaining({ date: expense.date }),
  );
  expect(mutationQueue.enqueue).toHaveBeenCalledWith(
    "transferFunds",
    expect.objectContaining({ date: expense.date, localExpenseId: "e", localIncomeId: "i" }),
  );
});

it("rolls back both provisional rows when a transfer cannot be queued", async () => {
  jest.mocked(mutationQueue.enqueue).mockRejectedValueOnce(new Error("queue failed"));
  await expect(recordCardTransfer({
    fromCard: "a", fromCardName: "Blu", toCard: "b", toCardName: "Melli",
    amount: 100, date: 1720012345678, token: "test",
  })).rejects.toThrow("queue failed");
  expect(localStorageManager.deleteExpense).toHaveBeenCalledWith("e");
  expect(localStorageManager.deleteIncome).toHaveBeenCalledWith("i");
});

const transferWithFee = {
  fromCard: "a", fromCardName: "Tejarat", toCard: "b", toCardName: "Blu",
  amount: 8_000_000, fee: 2000, date: 1720012345678, token: "test",
};

it("balances the gross debit, net credit, and one reportable fee on the source card", async () => {
  const { date, amount, fee } = transferWithFee;
  await recordCardTransfer(transferWithFee);
  expect(localStorageManager.saveExpense).toHaveBeenCalledTimes(2);
  expect(localStorageManager.saveExpense).toHaveBeenNthCalledWith(1, expect.objectContaining({
    category: ["Card Transfer"], amount, date, cardId: "a",
  }));
  expect(localStorageManager.saveExpense).toHaveBeenNthCalledWith(2, expect.objectContaining({
    category: ["Bank fees"], amount: fee, date, cardId: "a",
  }));
  expect(localStorageManager.saveIncome).toHaveBeenCalledWith(expect.objectContaining({
    amount, date, cardId: "b", category: "Card Transfer",
  }));
  expect(mutationQueue.enqueue).toHaveBeenCalledTimes(1);
  expect(mutationQueue.enqueue).toHaveBeenCalledWith(
    "transferFunds", expect.objectContaining({
      amount, fee, fromCardId: "a", toCardId: "b", date,
      localExpenseId: "e", localIncomeId: "i", localFeeExpenseId: "e",
    }),
  );
});

it("rolls back the fee and both sides together if the queue write fails", async () => {
  jest.mocked(mutationQueue.enqueue).mockRejectedValueOnce(new Error("write failed"));
  await expect(recordCardTransfer(transferWithFee)).rejects.toThrow("write failed");
  expect(localStorageManager.deleteExpense).toHaveBeenCalledTimes(2);
  expect(localStorageManager.deleteIncome).toHaveBeenCalledWith("i");
  expect(mutationQueue.enqueue).toHaveBeenCalledTimes(1);
});
