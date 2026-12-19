import { act, renderHook } from "@testing-library/react";
import { useCardTransfer } from "@/hooks/useCardTransfer";
import { localStorageManager } from "@/lib/storage/LocalStorageManager";
import { mutationQueue } from "@/lib/queue/MutationQueueManager";

jest.mock("@/lib/store", () => ({ localDataStore: { refresh: jest.fn() } }));
jest.mock("@/lib/storage/LocalStorageManager", () => ({
  localStorageManager: {
    saveExpense: jest.fn(async () => ({ id: "e" })),
    saveIncome: jest.fn(async () => ({ id: "i" })),
  },
}));
jest.mock("@/lib/queue/MutationQueueManager", () => ({ mutationQueue: { enqueue: jest.fn() } }));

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
