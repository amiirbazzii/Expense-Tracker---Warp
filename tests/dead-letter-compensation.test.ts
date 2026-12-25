/**
 * Issue 3 — a mutation the server rejects for good must not leave the UI
 * presenting its optimistic rows as saved. Rows are flagged `failed` (never
 * silently deleted); the user can retry or discard; a rejected delete stops
 * hiding the server's copy.
 */

jest.mock("../convex/_generated/api", () => ({
  api: {
    expenses: { createExpense: "expenses:createExpense", updateExpense: "expenses:updateExpense", deleteExpense: "expenses:deleteExpense", createCategory: "expenses:createCategory", createForValue: "f", archiveCategory: "a", deleteCategory: "d", getExpenses: "expenses:getExpenses", getCategories: "c", getForValues: "fv" },
    cardsAndIncome: { createIncome: "income:createIncome", updateIncome: "u", deleteIncome: "di", addCard: "cards:addCard", updateCard: "uc", deleteCard: "cards:deleteCard", transferFunds: "transferFunds", archiveIncomeCategory: "ai", deleteIncomeCategory: "dic", createIncomeCategory: "cic", getIncome: "i", getMyCards: "m", getIncomeCategories: "ic" },
    investments: { record: "investments:record", list: "investments:list" },
    loans: { createLoan: "l", updateLoan: "ul", deleteLoan: "dl", payInstallment: "loans:payInstallment", getLoans: "gl" },
    userSettings: { update: "userSettings:update" },
  },
}));

jest.mock("convex/browser", () => ({
  ConvexClient: jest.fn().mockImplementation(() => ({
    mutation: (...args: any[]) => (globalThis as any).__convexMutation(...args),
    query: (...args: any[]) => (globalThis as any).__convexQuery(...args),
    close: jest.fn(),
  })),
}));

jest.mock("localforage", () => ({
  createInstance: jest.fn(({ storeName }: { storeName: string }) => {
    const all: Map<string, Map<string, any>> = ((globalThis as any).__dlStores ??= new Map());
    if (!all.has(storeName)) all.set(storeName, new Map());
    const store = () => all.get(storeName)!;
    return {
      getItem: jest.fn(async (key: string) => { const v = store().get(key); return v === undefined ? null : JSON.parse(JSON.stringify(v)); }),
      setItem: jest.fn(async (key: string, value: any) => { store().set(key, JSON.parse(JSON.stringify(value))); return value; }),
      removeItem: jest.fn(async (key: string) => store().delete(key)),
      clear: jest.fn(async () => store().clear()),
      keys: jest.fn(async () => Array.from(store().keys())),
      ready: jest.fn(() => Promise.resolve()),
    };
  }),
}));

import { localDataStore } from "../src/lib/store/LocalDataStore";
import { mutationQueue, MAX_ATTEMPTS } from "../src/lib/queue/MutationQueueManager";
import { localStorageManager } from "../src/lib/storage/LocalStorageManager";
import { syncEngine } from "../src/lib/sync/SyncEngine";
import { hydrationService } from "../src/lib/sync/HydrationService";
import { getTombstonedIds } from "../src/lib/sync/tombstones";
import { recordCardTransfer } from "../src/hooks/useCardTransfer";
import { rejectionReason } from "../src/lib/sync/rejectionReason";

let mutationImpl: (fn: string, args: any) => Promise<any>;
let expensesOnServer: any[];
const hydrationClient = { query: (...a: any[]) => (globalThis as any).__convexQuery(...a) } as any;

const reject = (msg: string) => async () => { throw new Error(`[CONVEX M(x)] Server Error\nUncaught ConvexError: ${msg}`); };
// Control queue draining without a connectivity event starting a competing drain.
const setOnline = (online: boolean) => Reflect.set(syncEngine, "isOnline", online);
const drainUntilDead = async () => { for (let i = 0; i < MAX_ATTEMPTS; i++) await syncEngine.drainNow(); };

beforeEach(async () => {
  ((globalThis as any).__dlStores as Map<string, Map<string, any>>)?.forEach((s) => s.clear());
  expensesOnServer = [];
  mutationImpl = async (fn) => (fn === "expenses:createExpense" ? "cloud_e1" : fn === "cards:addCard" ? "cloud_c1" : { ok: true });
  (globalThis as any).__convexMutation = (fn: string, args: any) => mutationImpl(fn, args);
  (globalThis as any).__convexQuery = async (fn: string) => (fn === "expenses:getExpenses" ? expensesOnServer : []);
  hydrationService.reset();
  localDataStore.reset();
  (localStorageManager as any).initializedFor = null;
  await localDataStore.init("user-1");
  syncEngine.start("https://example.convex.cloud", "token-1");
  setOnline(false); // enqueue without draining
});

afterEach(() => syncEngine.stop());

describe("Issue 3 — rejected create", () => {
  it("flags the row as failed instead of leaving it looking saved, and lets the user discard it", async () => {
    const created = await localDataStore.addExpense({ amount: 500, title: "Phantom", category: ["Food"], for: [], date: 1 });
    mutationImpl = reject("Amount must be a positive number");
    setOnline(true);
    await drainUntilDead();

    expect(await mutationQueue.getDeadLetters()).toHaveLength(1);
    const row = await localStorageManager.getEntityById<any>("expenses", created._id);
    expect(row).not.toBeNull(); // never silently deleted
    expect(row.syncStatus).toBe("failed");
    expect(localDataStore.getSnapshot().expenses[0].syncStatus).toBe("failed");

    // Hydration must neither overwrite nor remove a failed row.
    await hydrationService.hydrate(hydrationClient, "token-1", { force: true });
    expect((await localStorageManager.getEntityById<any>("expenses", created._id))?.syncStatus).toBe("failed");

    await syncEngine.discardDeadLetters();
    expect(await mutationQueue.getDeadLetters()).toHaveLength(0);
    expect(await localStorageManager.getEntityById("expenses", created._id)).toBeNull();
    expect(localDataStore.getSnapshot().expenses).toHaveLength(0);
  });

  it("retry delivers the row once the server accepts it", async () => {
    const created = await localDataStore.addExpense({ amount: 5, title: "Later ok", category: ["Food"], for: [], date: 1 });
    mutationImpl = reject("Card not found or not authorized");
    setOnline(true);
    await drainUntilDead();
    expect((await localStorageManager.getEntityById<any>("expenses", created._id)).syncStatus).toBe("failed");

    mutationImpl = async () => "cloud_e1";
    await mutationQueue.retryDeadLetters();
    await syncEngine.drainNow();
    const row = await localStorageManager.getEntityById<any>("expenses", created._id);
    expect(row.syncStatus).toBe("synced");
    expect(row.cloudId).toBe("cloud_e1");
    expect(await mutationQueue.getDeadLetters()).toHaveLength(0);
  });
});

describe("Refund accounting", () => {
  it("holds the local limit across two offline refunds, editing, unlinking and deletion", async () => {
    const card = await localStorageManager.saveCard({ name: "Store card" });
    const other = await localStorageManager.saveCard({ name: "Bank" });
    const original = { title: "Shop", amount: 100, cardId: card.id, date: 10, category: ["Food"], for: ["Ali"] };
    const purchase = await localDataStore.addExpense(original);
    const data = { ...original, title: "Refund", amount: 60, originalExpenseId: purchase._id,
      refund: true as const, date: 20, cardId: other.id, category: ["Refund"], for: [] };
    const [a, b] = await Promise.allSettled([localDataStore.addExpense(data), localDataStore.addExpense(data)]);
    expect([a.status, b.status].sort()).toEqual(["fulfilled", "rejected"]);
    const first = localDataStore.getSnapshot().expenses.find(e => e.amount < 0)!;
    expect(first).toMatchObject({ originalExpenseId: purchase._id, amount: -60, date: 20, category: ["Food"], for: ["Ali"] });
    const second = await localDataStore.addExpense({ ...data, amount: 40 });
    const balances = () => localDataStore.getSnapshot().cards.map(c => c.balance).sort((x,y) => x-y);
    expect(balances()).toEqual([-100,100]);
    await expect(localDataStore.updateExpense(first._id, { ...data, amount: 61 })).rejects.toThrow(/exceed/);
    await expect(localDataStore.updateExpense(purchase._id, { ...original, amount: 99 })).rejects.toThrow(/exceed/);
    await expect(localDataStore.deleteExpense(purchase._id)).rejects.toThrow(/Unlink/);
    await localDataStore.updateExpense(first._id, { ...data, amount: 50 });
    expect(balances()).toEqual([-100,90]);
    await localDataStore.deleteExpense(second._id);
    expect(balances()).toEqual([-100,50]);
    await localDataStore.updateExpense(first._id, { ...data, originalExpenseId: undefined });
    expect((await mutationQueue.getAll()).at(-1)?.payload).toMatchObject({ originalExpenseId: null });
    await localDataStore.deleteExpense(purchase._id);
    expect(balances()).toEqual([0,60]);
  });

  it("resolves offline purchase ids on upload and fresh hydration, keeping receipt keys local", async () => {
    const card = await localStorageManager.saveCard({ name: "Tejarat" });
    await localStorageManager.markEntityAsSynced("cards", card.id, "cloud_card_a");
    const data = { amount: 100, title: "Shop", cardId: card.id, date: 1, category: ["Food"], for: [] };
    const purchase = await localDataStore.addExpense({ ...data, receiptKeys: ["local"] });
    await localDataStore.addExpense({ ...data, amount: 40, refund: true, originalExpenseId: purchase._id, date: 4 });
    const upload = jest.fn().mockResolvedValueOnce("cloud_buy").mockResolvedValueOnce("cloud_credit");
    mutationImpl = upload;
    setOnline(true);
    await syncEngine.drainNow();
    expect(upload.mock.calls[0][1]).not.toHaveProperty("receiptKeys");
    expect(upload.mock.calls[1][1]).toMatchObject({ originalExpenseId: "cloud_buy", amount: 40, refund: true });
    const synced = { ...data, cardId: "cloud_card_a", _creationTime: 1, updatedAt: Date.now() + 5000 };
    expensesOnServer = [
      { ...synced, _id: "cloud_credit", amount: -20, originalExpenseId: "cloud_buy" },
      { ...synced, _id: "cloud_buy" },
    ];
    await hydrationService.hydrate(hydrationClient, "token-1", { force: true });
    const rows = await localStorageManager.getExpenses();
    expect(rows.find(r => r.amount < 0)).toMatchObject({ originalExpenseId: purchase._id, amount: -20 });
    expect(rows.find(r => r.amount > 0)?.receiptKeys).toEqual(["local"]);
  });

  it("keeps the refund sign on a fresh sync and uses a positive magnitude when editing", async () => {
    const expense = { title: "Store", category: ["Food"], for: [], date: 3, cardId: "cloud_card_a" };
    expensesOnServer = [{ ...expense, _id: "cloud_refund", _creationTime: 3, amount: -150 }];
    await hydrationService.hydrate(hydrationClient, "token-1", { force: true });
    const [row] = await localStorageManager.getExpenses();
    expect(row).toMatchObject({ amount: -150, refund: true, syncStatus: "synced" });
    await localDataStore.updateExpense(row.id, { ...expense, refund: true, amount: 125 });
    expect((await localStorageManager.getExpenses())[0].amount).toBe(-125);
    expect(await mutationQueue.getAll()).toMatchObject([{
      action: "expenses:updateExpense", payload: { amount: 125, refund: true },
    }]);
  });

  it("never queues a refund with an invalid sign, destination or category", async () => {
    const data = { amount: 150, refund: true as const, title: "Store", category: ["Refund"], for: [], date: 3, cardId: "card" };
    for (const invalid of [{ amount: -1 }, { amount: 0 }, { cardId: "" }, { category: [] }, { category: ["Card Transfer"] }]) {
      await expect(localDataStore.addExpense({ ...data, ...invalid })).rejects.toThrow("Invalid refund");
    }
    expect(await localStorageManager.getExpenses()).toEqual([]);
    expect(await mutationQueue.getAll()).toEqual([]);
  });

  it("credits only the selected card and queues one expense on create, edit and delete", async () => {
    const card = await localStorageManager.saveCard({ name: "Visa" });
    const spare = await localStorageManager.saveCard({ name: "Cash" });
    await localStorageManager.saveIncome({ amount: 1000, cardId: card.id, source: "Test", category: "Salary", date: 1 });
    await localStorageManager.saveExpense({ amount: 400, title: "Purchase", category: ["Food"], for: [], date: 2, cardId: card.id });
    const data = { amount: 125.5, refund: true as const, title: "Store", category: ["Refund"], for: [], date: 3, cardId: card.id };
    const saved = await localDataStore.addExpense(data);
    const balance = (id: string) => localDataStore.getSnapshot().cards.find(c => c.cardId === id);
    expect(saved.amount).toBe(-125.5);
    expect(balance(card.id)).toMatchObject({ totalIncome: 1000, totalExpenses: 274.5, balance: 725.5 });
    expect(balance(spare.id)?.balance).toBe(0);
    expect(localDataStore.getSnapshot().expenses.find(e => e._id === saved._id)?.balanceAfterTransaction).toBe(725.5);
    expect(localDataStore.getSnapshot().income).toHaveLength(1);
    expect(await mutationQueue.getAll()).toMatchObject([{
      action: "expenses:createExpense", payload: { amount: 125.5, refund: true, cardId: card.id },
    }]);
    await localDataStore.updateExpense(saved._id, { ...data, amount: 200, cardId: spare.id, category: ["Food"] });
    expect(balance(card.id)?.balance).toBe(600);
    expect(balance(spare.id)).toMatchObject({ totalIncome: 0, totalExpenses: -200, balance: 200 });
    await localDataStore.deleteExpense(saved._id);
    expect(balance(spare.id)?.balance).toBe(0);
    expect(localDataStore.getSnapshot().income).toHaveLength(1);
  });

  it("removes the credit from a rejected refund and restores it only once after retry", async () => {
    const card = await localStorageManager.saveCard({ name: "Visa" });
    await localStorageManager.markEntityAsSynced("cards", card.id, "cloud_card_a");
    const refund = { amount: 125, refund: true as const, title: "Store", category: ["Refund"], for: [], date: 3, cardId: card.id };
    await localDataStore.addExpense(refund);
    mutationImpl = reject("Card not found or not authorized");
    setOnline(true);
    await drainUntilDead();
    expect(localDataStore.getSnapshot().cards[0].balance).toBe(0);
    const send = jest.fn(async () => "cloud_e1");
    mutationImpl = send;
    await mutationQueue.retryDeadLetters();
    await syncEngine.drainNow();
    expect(send).toHaveBeenCalledWith("expenses:createExpense", expect.objectContaining({
      amount: 125, refund: true, cardId: "cloud_card_a",
    }));
    expect(localDataStore.getSnapshot().cards[0]).toMatchObject({ totalIncome: 0, totalExpenses: -125, balance: 125 });
    expect(localDataStore.getSnapshot().income).toEqual([]);
  });
});

describe("Issue 3 — rejected transfer", () => {
  const transfer = {
    token: "test", fromCard: "source", toCard: "target", fromCardName: "Source",
    toCardName: "Target", amount: 500, fee: 2, date: 123,
  };

  it("sends one request, keeps local ids private, and links all three rows after retry", async () => {
    await recordCardTransfer(transfer);
    const [queued] = await mutationQueue.getAll();
    const error = Object.assign(new Error("[Request ID: abc503] Server Error"), {
      data: "One or both cards not found or not authorized.",
    });
    const server = jest.fn().mockRejectedValue(error);
    mutationImpl = server;
    setOnline(true);
    await drainUntilDead();
    expect(await mutationQueue.size()).toBe(0);
    expect(server).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    const request = {
      token: "token-1", fromCardId: "source", toCardId: "target", amount: 500,
      fee: 2, date: 123, idempotencyKey: queued.id,
    };
    expect(server).toHaveBeenCalledWith("transferFunds", request);
    const dead = await mutationQueue.getDeadLetters();
    expect(dead).toHaveLength(1);
    expect(rejectionReason(dead[0])).toContain("card is unavailable");
    expect(localDataStore.getSnapshot().expenses.map(e => e.syncStatus)).toEqual(["failed", "failed"]);
    expect(localDataStore.getSnapshot().income[0].syncStatus).toBe("failed");

    server.mockResolvedValue({ expenseId: "debit", incomeId: "credit", feeExpenseId: "fee" });
    await mutationQueue.retryDeadLetters();
    await syncEngine.drainNow();
    expect(server).toHaveBeenCalledTimes(MAX_ATTEMPTS + 1);
    expect(server).toHaveBeenLastCalledWith("transferFunds", request);
    expect(await mutationQueue.size()).toBe(0);
    expect(await mutationQueue.getDeadLetters()).toHaveLength(0);
    for (const [table, id, cloudId] of [
      ["expenses", queued.payload.localExpenseId, "debit"],
      ["income", queued.payload.localIncomeId, "credit"],
      ["expenses", queued.payload.localFeeExpenseId, "fee"],
    ]) {
      expect(await localStorageManager.getEntityById(table, id)).toMatchObject({ syncStatus: "synced", cloudId });
    }
  });

  it("keeps a legacy rejection parked through restart and retries only its principal", async () => {
    const fee = await localStorageManager.saveExpense({
      amount: 2, title: "Transfer fee", category: ["Bank fees"], for: [], cardId: "source", date: 123,
    });
    await localStorageManager.markEntityAsSynced("expenses", fee.id, "existing-fee");
    const queued = await mutationQueue.enqueue("transferFunds", {
      fromCardId: "source", toCardId: "target", amount: 500, date: 123,
      localExpenseId: "local_debit", localIncomeId: "local_credit",
    });
    const server = jest.fn().mockRejectedValue(new Error("[CONVEX M(cardsAndIncome:transferFunds)] [Request ID: 502abc] Server Error"));
    mutationImpl = server;
    setOnline(true);
    await drainUntilDead();
    server.mockClear().mockResolvedValue({ expenseId: "debit", incomeId: "credit" });
    syncEngine.stop();
    syncEngine.start("https://example.convex.cloud", "token-1");
    await syncEngine.drainNow();
    expect(server).not.toHaveBeenCalled();
    const dead = await mutationQueue.getDeadLetters();
    expect(dead).toHaveLength(1);
    expect(rejectionReason(dead[0])).toContain("Any fee already saved");
    await mutationQueue.retryDeadLetters();
    await syncEngine.drainNow();
    expect(server).toHaveBeenCalledTimes(1);
    expect(server).toHaveBeenCalledWith("transferFunds", {
      fromCardId: "source", toCardId: "target", amount: 500, date: 123,
      token: "token-1", idempotencyKey: queued.id,
    });
    expect(await localStorageManager.getExpenses()).toMatchObject([{ id: fee.id, cloudId: "existing-fee" }]);
  });

  it("discards the failed fee along with the unsynced principal", async () => {
    await recordCardTransfer(transfer);
    mutationImpl = reject("Invalid transfer fee.");
    setOnline(true);
    await drainUntilDead();
    expect(rejectionReason((await mutationQueue.getDeadLetters())[0])).toContain("fee must be");
    await syncEngine.discardDeadLetters();
    expect(localDataStore.getSnapshot().expenses).toHaveLength(0);
    expect(localDataStore.getSnapshot().income).toHaveLength(0);
  });

  it("flags both optimistic rows and removes them on discard", async () => {
    const expense = await localStorageManager.saveExpense({ amount: 500, title: "Transfer to Cash", category: ["Card Transfer"], for: [], date: 1, cardId: "card_a" });
    const income = await localStorageManager.saveIncome({ amount: 500, source: "Transfer from Visa", category: "Card Transfer", date: 1, cardId: "card_b" });
    await mutationQueue.enqueue("transferFunds", { token: "t", fromCardId: "card_a", toCardId: "card_b", amount: 500, localExpenseId: expense.id, localIncomeId: income.id });
    mutationImpl = reject("Insufficient funds for the transfer.");
    setOnline(true);
    await drainUntilDead();

    expect((await localStorageManager.getEntityById<any>("expenses", expense.id)).syncStatus).toBe("failed");
    expect((await localStorageManager.getEntityById<any>("income", income.id)).syncStatus).toBe("failed");

    await syncEngine.discardDeadLetters();
    expect(await localStorageManager.getEntityById("expenses", expense.id)).toBeNull();
    expect(await localStorageManager.getEntityById("income", income.id)).toBeNull();
    await localDataStore.refresh();
    // Balances no longer include the phantom transfer.
    expect(localDataStore.getSnapshot().expenses).toHaveLength(0);
    expect(localDataStore.getSnapshot().income).toHaveLength(0);
  });
});

describe("Issue 3 — rejected delete", () => {
  it("drops the tombstone so the next hydration restores the server's row", async () => {
    const created = await localDataStore.addExpense({ amount: 1, title: "Kept upstream", category: ["Food"], for: [], date: 1 });
    setOnline(true);
    await syncEngine.drainNow(); // linked to cloud_e1
    setOnline(false);
    expect(await localDataStore.deleteExpense(created._id)).toBe(true);
    expect(await getTombstonedIds("expenses")).toEqual(new Set(["cloud_e1"]));

    mutationImpl = reject("You are not authorized to delete this expense");
    setOnline(true);
    await drainUntilDead();
    expect(await getTombstonedIds("expenses")).toEqual(new Set());

    expensesOnServer = [{ _id: "cloud_e1", _creationTime: 1, amount: 1, title: "Kept upstream", category: ["Food"], for: [], date: 1 }];
    await hydrationService.hydrate(hydrationClient, "token-1", { force: true });
    expect(await localStorageManager.getEntities("expenses")).toHaveLength(1);
  });
});

describe("Issue 3 — rejected edit", () => {
  it("flags the edited row and never dead-letters silently", async () => {
    const created = await localDataStore.addExpense({ amount: 1, title: "Edit me", category: ["Food"], for: [], date: 1 });
    setOnline(true);
    await syncEngine.drainNow();
    setOnline(false);
    await localDataStore.updateExpense(created._id, { amount: -5, title: "Edit me", category: ["Food"], for: [], date: 1 });
    mutationImpl = reject("Amount must be a positive number");
    setOnline(true);
    await drainUntilDead();
    const row = await localStorageManager.getEntityById<any>("expenses", created._id);
    expect(row.syncStatus).toBe("failed");
    expect(row.amount).toBe(-5); // local data kept for the user to see/fix
    expect((await mutationQueue.getDeadLetters())[0].lastError).toContain("Amount must be a positive number");
  });
});

describe("Issue 3 — rejected rows and money", () => {
  it("excludes failed rows from card balances while keeping them listed", async () => {
    const card = await localStorageManager.saveCard({ name: "Visa" });
    const other = await localStorageManager.saveCard({ name: "Cash" });
    await localStorageManager.markEntityAsSynced("cards", card.id, "cloud_card_a");
    await localStorageManager.markEntityAsSynced("cards", other.id, "cloud_card_b");
    const expense = await localStorageManager.saveExpense({ amount: 500, title: "Transfer to Cash", category: ["Card Transfer"], for: [], date: 1, cardId: card.id });
    const income = await localStorageManager.saveIncome({ amount: 500, source: "Transfer from Visa", category: "Card Transfer", date: 1, cardId: other.id });
    await mutationQueue.enqueue("transferFunds", { token: "t", fromCardId: card.id, toCardId: other.id, amount: 500, localExpenseId: expense.id, localIncomeId: income.id });
    await localDataStore.refresh();
    const before = Object.fromEntries(localDataStore.getSnapshot().cards.map((c) => [c.cardName, c.balance]));
    expect(before).toEqual({ Visa: -500, Cash: 500 }); // optimistic while pending

    mutationImpl = reject("Insufficient funds for the transfer.");
    setOnline(true);
    await drainUntilDead();
    const after = Object.fromEntries(localDataStore.getSnapshot().cards.map((c) => [c.cardName, c.balance]));
    expect(after).toEqual({ Visa: 0, Cash: 0 }); // rejected: no money moved
    // ...but the rows are still there for the user to see, retry or discard.
    expect(localDataStore.getSnapshot().expenses.map((e) => e.syncStatus)).toEqual(["failed"]);
    expect(localDataStore.getSnapshot().income.map((e) => e.syncStatus)).toEqual(["failed"]);
  });
});
