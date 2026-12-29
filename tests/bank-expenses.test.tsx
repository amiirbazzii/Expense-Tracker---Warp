import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BankSuggestions } from "@/components/add/BankSuggestions";
import { BankMessageSettings } from "@/components/settings/BankMessageSettings";
import { bankLabel, findTransfers, matchCard, readInbox, suggestCategories } from "@/components/add/bankInbox";
import { recordCardTransfer } from "@/hooks/useCardTransfer";
import { localDataStore } from "@/lib/store";

let mockCurrency = "IRR";
jest.mock("@/contexts/SettingsContext", () => ({
  useSettings: () => ({ settings: { currency: mockCurrency, calendar: "gregorian" } }),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { _id: "u1" } }) }));
jest.mock("@/hooks/useCardTransfer", () => ({ recordCardTransfer: jest.fn() }));
jest.mock("@/lib/store", () => ({ localDataStore: { addExpense: jest.fn(), addIncome: jest.fn() } }));

const blu = { id: "1-10", date: 1720012345678, bank: "blu" as const, title: "Cafe", amount: 270000, last4: "8123" };
const mellat = { id: "2-20", date: blu.date + 5000, bank: "mellat" as const, title: "", amount: 125000, last4: "" };
const props = {
  kind: "expense" as const, history: [],
  activeCards: [{ name: "بلو ۸۱۲۳", _id: "b1" }, { name: "Blu 3456", _id: "b2" }],
  catSuggestions: async () => ["Lunch"],
  createCategory: jest.fn(),
  forSuggestions: async () => ["Ali"],
  createForValue: jest.fn(),
};
const originalAgent = navigator.userAgent;
const agent = (value: string) => Object.defineProperty(navigator, "userAgent", { value, configurable: true });
const postMessage = jest.fn();
function setup(options: Partial<React.ComponentProps<typeof BankSuggestions>> | "settings" = {}) {
  const port = Object.assign(new EventTarget(), { start: jest.fn(), postMessage });
  window.spendlySmsPort = port as unknown as MessagePort;
  const view = render(options === "settings" ? <BankMessageSettings /> : <BankSuggestions {...props} {...options} />);
  function reply(status = "ready", user = "u1", rows: unknown[] = [blu, mellat, blu], extraExpenses: string[] = []) {
    act(() => {
      port.dispatchEvent(new MessageEvent("message", {
        data: JSON.stringify({ status, user, rows: status === "ready" ? rows : [], extraExpenses }),
      }));
    });
  }
  return { ...view, reply };
}

beforeEach(() => {
  agent("Android");
  jest.clearAllMocks();
  mockCurrency = "IRR";
});
afterEach(() => {
  agent(originalAgent);
  delete window.spendlySmsPort;
});

it("never mounts in an ordinary browser, or with a port outside Android", () => {
  const plain = render(<><BankSuggestions {...props} /><BankMessageSettings /></>);
  expect(plain.container).toBeEmptyDOMElement();
  plain.unmount();
  agent("iPhone");
  const { container } = setup();
  expect(container).toBeEmptyDOMElement();
  expect(postMessage).not.toHaveBeenCalled();
});

it.each(["expense", "income"] as const)("hides the entire %s section until this tab has suggestions", kind => {
  const { container, reply, unmount } = setup({ kind });
  const deposit = { ...mellat, kind: "income" };
  const current = kind === "expense" ? blu : deposit;
  const other = kind === "expense" ? deposit : blu;
  expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ action: "open", user: "u1" }));
  reply("ready", "someone-else", [current]);
  expect(container).toBeEmptyDOMElement();
  for (const status of ["off", "denied", "error", "ready"]) {
    reply(status, "u1", []);
    expect(container).toBeEmptyDOMElement();
  }
  reply("ready", "u1", [other]);
  expect(container).toBeEmptyDOMElement();
  reply("ready", "u1", [current, other]);
  expect(screen.queryByLabelText("Bank message settings")).toBeNull();
  fireEvent.click(screen.getByText("Dismiss all"));
  fireEvent.click(screen.getByText("Dismiss 1"));
  expect(container).toBeEmptyDOMElement();
  reply("ready", "u1", [{ ...current, id: "10-123" }]);
  expect(screen.getByText("Dismiss all")).toBeInTheDocument();
  reply("ready", "u1", []);
  expect(container).toBeEmptyDOMElement();
  unmount();
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "close", user: "u1" }));
});

it("manages consent, Android permission, retry and disabling in Settings without requesting the inbox", () => {
  const { reply, unmount, container } = setup("settings");
  expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ action: "status", user: "u1" }));
  reply("ready", "someone-else");
  expect(container).toBeEmptyDOMElement();
  reply("off");
  expect(screen.getByText("Bank messages")).toBeInTheDocument();
  expect(screen.getByText("Off")).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByText("On"));
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "enable", user: "u1" }));
  reply("denied");
  fireEvent.click(screen.getByText("Allow SMS in Android settings"));
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "settings", user: "u1" }));
  reply("error");
  fireEvent.click(screen.getByText("Retry reading bank messages"));
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "retry", user: "u1" }));
  reply("ready", "u1", []);
  expect(screen.getByText("On")).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByText("Off"));
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "disable", user: "u1" }));
  unmount();
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "close", user: "u1" }));
});

it("sorts, deduplicates, uses only unambiguous active cards and rejects broken messages", () => {
  expect(readInbox("not json", "u1")).toBeNull();
  expect(readInbox(JSON.stringify({ user: "u1", status: "ready", rows: [{}] }), "u1")).toBeNull();
  expect(matchCard({ ...blu, last4: "" }, props.activeCards)).toBe("");
  expect(matchCard(blu, [{ name: "Mellat 8123", _id: "m" }])).toBe("");
  const { reply } = setup();
  reply();
  const cards = screen.getAllByRole("button", { name: /Blu|Mellat/ });
  expect(cards).toHaveLength(2);
  expect(cards[0]).toHaveTextContent("Mellat");
  expect(cards[1]).toHaveTextContent("Blu");
  expect(cards[0].parentElement).toHaveClass("overflow-x-auto", "snap-x");
});

it("drops missing and nonpositive amounts while keeping valid messages in the same scan", () => {
  const rejected = [null, undefined, 0, -1].map((amount, i) => ({ ...blu, id: "9-" + i, amount }));
  const scan = (rows: unknown[]) => readInbox(JSON.stringify({ user: "u1", status: "ready", rows }), "u1");
  expect(scan(rejected)?.rows).toEqual([]);
  expect(scan([blu, ...rejected, mellat])?.rows).toEqual([mellat, blu]);
});

it("preserves the SMS instant, leaves category and For to the user, saves once and clears only that suggestion", async () => {
  const user = userEvent.setup();
  setup().reply();
  await user.click(screen.getByRole("button", { name: /Blu/ }));
  expect(screen.getByDisplayValue("270,000")).toBeInTheDocument();
  expect(screen.getByRole("combobox")).toHaveValue("b1");
  expect(screen.getByRole("button", { name: "Save expense" })).toBeDisabled();
  await user.clear(screen.getByLabelText("Title"));
  await user.type(screen.getByLabelText("Title"), "Dinner");
  await user.click(screen.getByLabelText("Categories *"));
  await user.click(await screen.findByText("Lunch"));
  await user.click(screen.getByLabelText("For (Optional)"));
  await user.click(await screen.findByText("Ali"));
  await user.click(screen.getByRole("button", { name: "Save expense" }));
  expect(localDataStore.addExpense).toHaveBeenCalledTimes(1);
  expect(localDataStore.addExpense).toHaveBeenCalledWith({
    amount: blu.amount, title: "Dinner", category: ["Lunch"], for: ["Ali"], date: blu.date, cardId: "b1",
  });
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "handled", user: "u1", id: blu.id }));
  expect(screen.queryByText("Review expense")).toBeNull();
  expect(screen.queryByRole("button", { name: /Blu/ })).toBeNull();
  expect(screen.getByRole("button", { name: /Mellat/ })).toBeInTheDocument();
});

it.each([["Categories *", "Lunch"], ["For (Optional)", "Ali"]])(
  "reveals %s options when the Android keyboard shrinks the sheet",
  async (label, option) => {
    const user = userEvent.setup();
    setup().reply();
    await user.click(screen.getByRole("button", { name: /Blu/ }));
    await user.click(screen.getByLabelText(label));
    const menu = (await screen.findByText(option)).closest("button")!.parentElement!;
    const reveal = jest.fn();
    menu.closest<HTMLElement>("div:has(input)")!.scrollIntoView = reveal;
    const bounds = jest.spyOn(menu, "getBoundingClientRect");
    bounds.mockReturnValue({ bottom: window.innerHeight - 20 } as DOMRect);
    fireEvent.resize(window);
    expect(reveal).not.toHaveBeenCalled();
    bounds.mockReturnValue({ bottom: window.innerHeight + 40 } as DOMRect);
    fireEvent.resize(window);
    expect(reveal).toHaveBeenCalledWith(expect.objectContaining({ block: "center" }));
    expect(localDataStore.addExpense).not.toHaveBeenCalled();
  },
);

it("leaves missing values blank and keeps an unconfirmed expense until explicitly dismissed", async () => {
  const user = userEvent.setup();
  setup().reply();
  const open = screen.getByRole("button", { name: /Mellat/ });
  await user.click(open);
  expect(screen.getByLabelText("Title")).toHaveValue("");
  expect(screen.getByLabelText("Amount")).toHaveValue("125,000");
  expect(screen.getByRole("combobox")).toHaveValue("");
  await user.click(screen.getByLabelText("Close"));
  expect(postMessage).toHaveBeenCalledTimes(1);
  await user.click(open);
  await user.click(screen.getByText("Dismiss without saving"));
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "handled", user: "u1", id: mellat.id }));
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
  expect(open).not.toBeInTheDocument();
});

it("does not save toman as another currency or drop the row after a failed save", async () => {
  mockCurrency = "USD";
  const user = userEvent.setup();
  setup().reply();
  await user.click(screen.getByRole("button", { name: /Blu/ }));
  expect(screen.getByLabelText("Amount")).toHaveValue("");
  await user.type(screen.getByLabelText("Amount"), "15");
  await user.click(screen.getByLabelText("Categories *"));
  await user.click(await screen.findByText("Lunch"));
  jest.mocked(localDataStore.addExpense).mockRejectedValueOnce(new Error("Write failed"));
  await user.click(screen.getByText("Save expense"));
  await waitFor(() => expect(localDataStore.addExpense).toHaveBeenCalled());
  expect(screen.getByText("Review expense")).toBeInTheDocument();
  expect(postMessage).toHaveBeenCalledTimes(1);
});

const credit = { ...mellat, kind: "income" as const, title: "Client", amount: blu.amount };
const activeCards = [...props.activeCards, { name: "Mellat", _id: "m" }];

it("shows the Blu split and saves the total debit including the round-up only once", async () => {
  const user = userEvent.setup();
  const bill = { ...blu, title: "قبض برق", amount: 25000, roundUp: 3654.3 };
  setup({ activeCards }).reply("ready", "u1", [bill, { ...credit, amount: bill.amount }]);
  expect(screen.queryByText("Possible transfer")).toBeNull();
  await user.click(screen.getByText("Round-up · 3,654.3 T"));
  expect(screen.getByText(/21,345.7 T for the purchase and 3,654.3 T saved in Roundbox/)).toBeVisible();
  expect(screen.getByDisplayValue("25,000")).toBeVisible();
  expect(screen.getByLabelText("Title")).toHaveValue(bill.title);
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
  await user.click(screen.getByLabelText("Categories *"));
  await user.click(await screen.findByText("Lunch"));
  await user.click(screen.getByRole("button", { name: "Save expense" }));
  expect(localDataStore.addExpense).toHaveBeenCalledTimes(1);
  expect(localDataStore.addExpense).toHaveBeenCalledWith(expect.objectContaining({
    amount: bill.amount, title: bill.title, cardId: "b1",
  }));
  expect(localDataStore.addIncome).not.toHaveBeenCalled();
  expect(recordCardTransfer).not.toHaveBeenCalled();
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "handled", user: "u1", id: bill.id }));
});

it("reviews a paid installment as an expense even with a matching deposit", async () => {
  const user = userEvent.setup();
  const paid = { ...blu, bank: "pasargad", last4: "", detail: "installment", title: "Loan installment" };
  setup({ activeCards: [...activeCards, { name: "پاسارگاد", _id: "p" }] }).reply("ready", "u1", [paid, credit]);
  expect(screen.queryByText("Possible transfer")).toBeNull();
  await user.click(screen.getByText("Loan installment"));
  expect(screen.getByText(/won’t change your loan schedule/)).toBeVisible();
  expect(screen.getByRole("combobox")).toHaveValue("p");
  expect(screen.getByLabelText("Title")).toHaveValue(paid.title);
  expect(screen.getByRole("button", { name: "Save expense" })).toBeDisabled();
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
});

it("requires a destination card and an explicit save for a merchant refund", async () => {
  const user = userEvent.setup();
  const store = { ...credit, bank: "other", title: "Digikala", detail: "refund" };
  setup({ activeCards }).reply("ready", "u1", [store, blu]);
  await user.click(screen.getByRole("button", { name: /Digikala.*Refund/ }));
  expect(screen.getByText(/Check that the refund reached your card/)).toBeVisible();
  expect(screen.getByText("Review refund")).toBeVisible();
  expect(screen.getByLabelText("Title")).toHaveValue("Digikala");
  expect(screen.getByRole("combobox")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Save refund" })).toBeDisabled();
  await user.selectOptions(screen.getByRole("combobox"), "m");
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
  await user.click(screen.getByText("Save refund"));
  expect(localDataStore.addIncome).not.toHaveBeenCalled();
  expect(localDataStore.addExpense).toHaveBeenCalledTimes(1);
  expect(localDataStore.addExpense).toHaveBeenCalledWith(expect.objectContaining({
    amount: credit.amount, refund: true, category: ["Refund"], title: "Digikala", cardId: "m", date: credit.date,
  }));
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "handled", user: "u1", id: credit.id }));
});

it("keeps matched refunds out of transfers and discloses the grouped receipts", async () => {
  const user = userEvent.setup();
  const refund = { ...credit, kind: "expense", title: "Digikala", detail: "refund", receiptCount: 2 };
  setup({ activeCards }).reply("ready", "u1", [refund, { ...blu, kind: "income" }]);
  expect(screen.queryByText("Possible transfer")).toBeNull();
  await user.click(screen.getByText("Refund"));
  expect(screen.getByText(/2 matching receipts/)).toBeVisible();
  expect(screen.getByRole("combobox")).toHaveValue("m");
  await user.click(screen.getByText("Dismiss without saving"));
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "handled", user: "u1", id: credit.id }));
  expect(localDataStore.addIncome).not.toHaveBeenCalled();
  expect(recordCardTransfer).not.toHaveBeenCalled();
});

it("never offers a refund as income, including messages from an older reader", () => {
  const { container, reply } = setup({ kind: "income", activeCards });
  reply("ready", "u1", [{ ...credit, detail: "refund" }]);
  expect(container).toBeEmptyDOMElement();
});

it("saves only the reviewed income and learns a matching category without auto-selecting it", async () => {
  const user = userEvent.setup();
  const history = [{ source: "client", date: 1, category: "Freelance" }];
  setup({ kind: "income", activeCards, history }).reply("ready", "u1", [credit, { ...blu, amount: 1000 }]);
  expect(screen.queryByRole("button", { name: /Blu/ })).toBeNull();
  await user.click(screen.getByRole("button", { name: /Mellat/ }));
  expect(screen.getByLabelText("Source")).toHaveValue("Client");
  expect(screen.getByRole("combobox")).toHaveValue("m");
  expect(screen.getByRole("button", { name: "Save income" })).toBeDisabled();
  await user.click(screen.getByText("Freelance"));
  await user.type(screen.getByPlaceholderText("Notes (Optional)"), "Test");
  await user.click(screen.getByText("Save income"));
  expect(localDataStore.addIncome).toHaveBeenCalledTimes(1);
  expect(screen.queryByLabelText("Bank income")).toBeNull();
  expect(localDataStore.addIncome).toHaveBeenCalledWith({
    amount: credit.amount, source: "Client", date: credit.date, cardId: "m", category: "Freelance", notes: "Test",
  });
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "handled", user: "u1", id: credit.id }));
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
});

it("keeps a failed income for retry, leaves unknown source empty, and supports category selection", async () => {
  const user = userEvent.setup();
  setup({ kind: "income", activeCards }).reply("ready", "u1", [{ ...credit, title: "", assumedRial: true }]);
  await user.click(screen.getByText("Check currency"));
  expect(screen.getByText(/assumed rials/)).toBeInTheDocument();
  expect(screen.getByLabelText("Source")).toHaveValue("");
  await user.type(screen.getByLabelText("Source"), "Work");
  await user.click(screen.getByLabelText("Category *"));
  await user.click(await screen.findByText("Lunch"));
  jest.mocked(localDataStore.addIncome).mockRejectedValueOnce(new Error("failed"));
  await user.click(screen.getByText("Save income"));
  expect(localDataStore.addIncome).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Review income")).toBeInTheDocument();
  expect(postMessage).toHaveBeenCalledTimes(1);
});

it("dismisses only the confirmed snapshot including overflow, preserving new arrivals and the other tab", async () => {
  const user = userEvent.setup();
  const { reply } = setup();
  const income = { ...credit, id: "5-34" };
  reply("ready", "u1", [blu, mellat, income], ["7-89"]);
  await user.click(screen.getByText("Dismiss all"));
  await user.click(screen.getByText("Cancel"));
  expect(postMessage).toHaveBeenCalledTimes(1);
  await user.click(screen.getByText("Dismiss all"));
  reply("ready", "u1", [{ ...blu, bank: "sepah", id: "4-55" }, blu, mellat, income], ["7-89"]);
  await user.click(screen.getByText("Dismiss 3"));
  expect(JSON.parse(postMessage.mock.lastCall![0])).toEqual({
    action: "handled", user: "u1", ids: [mellat.id, blu.id, "7-89"],
  });
  expect(screen.getByText(/Sepah/)).toBeInTheDocument();
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
  expect(localDataStore.addIncome).not.toHaveBeenCalled();
});

it("pairs only unique, close, equal transactions on distinct matched cards", () => {
  expect(findTransfers([blu, credit], activeCards).size).toBe(2);
  for (const rows of [
    [blu, { ...credit, date: blu.date + 300001 }],
    [blu, { ...credit, assumedRial: true }],
    [blu, { ...credit, amount: 1 }],
    [blu, { ...credit, bank: blu.bank, last4: blu.last4 }],
    [blu, credit, { ...blu, id: "3-31" }],
    [blu, credit, { ...credit, id: "4-41" }],
  ]) expect(findTransfers(rows, activeCards).size).toBe(0);
  expect(findTransfers([blu, credit], props.activeCards).size).toBe(0);
});

it("requires confirmation before recording a transfer and handles both SMS only after success", async () => {
  const user = userEvent.setup();
  setup({ kind: "income", activeCards }).reply("ready", "u1", [blu, credit]);
  await user.click(screen.getByText("Possible transfer"));
  expect(recordCardTransfer).not.toHaveBeenCalled();
  jest.mocked(recordCardTransfer).mockRejectedValueOnce(new Error("failed"));
  await user.click(screen.getByText("Record transfer"));
  expect(postMessage).toHaveBeenCalledTimes(1);
  await user.click(screen.getByText("Record transfer"));
  expect(recordCardTransfer).toHaveBeenCalledWith(expect.objectContaining({
    date: blu.date, fromCard: "b1", toCard: "m", amount: blu.amount,
  }));
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "handled", user: "u1", ids: [blu.id, credit.id] }));
  expect(localDataStore.addIncome).not.toHaveBeenCalled();
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
});

it("can override a suggested transfer and review only one side", async () => {
  const user = userEvent.setup();
  setup({ activeCards }).reply("ready", "u1", [blu, credit]);
  await user.click(screen.getByText("Possible transfer"));
  await user.click(screen.getByText("Review as expense"));
  await user.click(screen.getByText("Dismiss without saving"));
  expect(recordCardTransfer).not.toHaveBeenCalled();
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "handled", user: "u1", id: blu.id }));
});

it("matches normalized Persian labels and ignores failed rows and transfers", () => {
  const history = [
    { title: "کافه", date: 1, category: ["Old"] },
    { title: "کافه", date: 7, category: ["Coffee"] },
    { title: "کافه", date: 9, category: ["Card Transfer"] },
    { title: "کافه", date: 8, category: ["Wrong"], syncStatus: "failed" as const },
  ];
  expect(suggestCategories(history, " كافه ")).toEqual(["Coffee"]);
  expect(suggestCategories(history, "")).toEqual([]);
  expect(suggestCategories(history, "کاف")).toEqual([]);
});

it.each([
  ["sepah", "بانک سپه"], ["resalat", "رسالت"], ["mellat", "Bank Mellat"], ["melli", "ملی"],
  ["pasargad", "Pasargad"], ["tobank", "توبانک"], ["wepod", "وی‌پاد"], ["blu", "Blu"], ["hibank", "های بانک"],
])("matches %s cards without a suffix", (bank, name) => {
  const scan = readInbox(JSON.stringify({ user: "u1", status: "ready", rows: [{ ...blu, bank, last4: "" }] }), "u1");
  expect(matchCard(scan!.rows[0], [{ _id: "a", name }])).toBe("a");
});

it("keeps the web and native bank lists compatible, leaving unknown banks unassigned", () => {
  const directory = readFileSync("android/app/src/main/java/dev/spendly/app/BankDirectory.java", "utf8");
  const entries = [...directory.matchAll(/^    ([A-Z]+)(?:\("([^"]+)"|;)/gm)];
  expect(entries.some(([, key]) => key === "OTHER")).toBe(true);
  entries.forEach(([, key, displayName]) => {
    const bank = key.toLowerCase();
    const result = readInbox(JSON.stringify({ user: "u1", status: "ready", rows: [{ ...blu, bank }] }), "u1");
    expect(result?.rows[0].bank).toBe(bank);
    expect(bankLabel(result!.rows[0])).toBe(`${displayName ?? "Other bank"} • ${blu.last4}`);
  });
  expect(matchCard({ ...blu, bank: "other" }, props.activeCards)).toBe("");
});

const polDebit = { ...mellat, bank: "tejarat" as const, amount: 8_002_000, detail: "pol" as const };
const polCredit = { ...blu, last4: "", kind: "income" as const, title: "", amount: 8_000_000, detail: "pol" as const };
const polCards = [{ _id: "from", name: "تجارت" }, { _id: "to", name: "Blu" }];
const largeDebit = { ...polDebit, amount: 120_024_000 };
const signedCredit = { ...polCredit, detail: undefined, bank: "pasargad" as const, amount: 120_000_000 };
const signedCards = [polCards[0], { _id: "to", name: "پاسارگاد" }];

it("matches proportional fees across banks when only one message identifies POL", () => {
  for (const bank of ["pasargad", "resalat", "sepah", "melli", "blu", "mellat"] as const) {
    const deposit = { ...signedCredit, bank };
    for (const rows of [
      [largeDebit, deposit],
      [deposit, { ...largeDebit, date: deposit.date - 30_000 }],
      [largeDebit, { ...deposit, detail: "pol" as const }],
      [{ ...largeDebit, detail: undefined }, { ...deposit, detail: "pol" as const }],
    ]) {
      const pairs = findTransfers(rows, signedCards);
      expect(pairs.get(largeDebit.id)?.fee).toBe(24_000);
      expect(pairs.get(deposit.id)).toBe(pairs.get(largeDebit.id));
    }
  }
  const rounded = findTransfers([{ ...largeDebit, amount: 1_000_200.1 }, { ...signedCredit, amount: 1_000_000.1 }], signedCards);
  expect(rounded.get(largeDebit.id)?.fee).toBe(200);
});

it("does not infer a transfer from two debits, conflicting candidates or weak evidence", () => {
  for (const rows of [
    [largeDebit, { ...largeDebit, id: "100-501" }],
    [largeDebit, { ...largeDebit, id: "100-501" }, signedCredit],
    [largeDebit, signedCredit, { ...signedCredit, id: "100-501" }],
    [largeDebit, { ...signedCredit, assumedRial: true }],
    [largeDebit, { ...signedCredit, date: largeDebit.date + 300_001 }],
    [largeDebit, { ...signedCredit, amount: 119_999_999 }],
    [{ ...largeDebit, detail: undefined }, signedCredit],
    [largeDebit, { ...signedCredit, bank: largeDebit.bank }],
    [largeDebit, { ...signedCredit, bank: "other" as const }],
  ]) expect(findTransfers(rows, signedCards).size).toBe(0);
});

it.each(["expense", "income"] as const)("shows a one-sided POL label match from %s and waits for confirmation", async kind => {
  const user = userEvent.setup();
  setup({ kind, activeCards: signedCards }).reply("ready", "u1", [signedCredit, largeDebit]);
  await user.click(screen.getByText("Possible transfer"));
  expect(screen.getByText("Possible fee · 24,000 T")).toBeVisible();
  expect(screen.getByLabelText("From card")).toHaveValue("from");
  expect(screen.getByLabelText("To card")).toHaveValue("to");
  expect(recordCardTransfer).not.toHaveBeenCalled();
  await user.click(screen.getByText("Record transfer and fee"));
  expect(recordCardTransfer).toHaveBeenCalledTimes(1);
  expect(recordCardTransfer).toHaveBeenCalledWith(expect.objectContaining({
    fromCard: "from", toCard: "to", amount: signedCredit.amount, fee: 24_000, date: largeDebit.date,
  }));
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({
    action: "handled", user: "u1", ids: [largeDebit.id, signedCredit.id],
  }));
});

it.each(["expense", "income"] as const)("lets the user supply the missing side for a lone POL %s", async kind => {
  const user = userEvent.setup();
  const outgoing = kind === "expense";
  const row = outgoing ? polDebit : polCredit;
  setup({ kind, activeCards: polCards }).reply("ready", "u1", [row]);
  expect(screen.queryByText("Possible transfer")).toBeNull();
  await user.click(screen.getByRole("button", { name: /Tejarat|Blu/ }));
  await user.click(screen.getByText("Review as transfer"));
  const amount = screen.getByLabelText(outgoing ? "Amount received" : "Total debited including fee");
  expect(amount).toHaveValue("");
  const missing = screen.getByLabelText(outgoing ? "To card" : "From card");
  expect(missing).toHaveValue("");
  await user.selectOptions(missing, outgoing ? "to" : "from");
  expect(screen.getByRole("button", { name: "Record transfer" })).toBeDisabled();
  fireEvent.change(amount, { target: { value: outgoing ? "8002001" : "7999999" } });
  expect(screen.getByRole("alert")).toBeVisible();
  await user.click(screen.getByText("No fee"));
  expect(screen.getByRole("button", { name: "Record transfer" })).toBeEnabled();
  fireEvent.change(amount, { target: { value: outgoing ? "۸۰۰۰۰۰۰" : "۸۰۰۲۰۰۰" } });
  expect(recordCardTransfer).not.toHaveBeenCalled();
  await user.click(screen.getByText("Record transfer and fee"));
  expect(recordCardTransfer).toHaveBeenCalledWith(expect.objectContaining({
    fromCard: "from", toCard: "to", amount: polCredit.amount, fee: 2000, date: row.date,
  }));
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "handled", user: "u1", id: row.id }));
});

it("keeps a partial repayment as an expense, even if an equal deposit arrives", async () => {
  const user = userEvent.setup();
  const partial = { ...blu, detail: "partialRepayment", title: "Partial loan repayment", amount: 345678.9 };
  setup({ activeCards }).reply("ready", "u1", [partial, { ...credit, amount: partial.amount }]);
  expect(screen.queryByText("Possible transfer")).toBeNull();
  await user.click(screen.getByText("Partial loan repayment"));
  expect(screen.getByLabelText("Amount")).toHaveValue("345,678.9");
  expect(screen.getByLabelText("Title")).toHaveValue("Partial loan repayment");
  expect(screen.getByText(/won’t mark the full installment/)).toBeInTheDocument();
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
});

it("allows a small positive fee only for unique close POL pairs", () => {
  const pair = findTransfers([polDebit, polCredit], polCards);
  expect(pair.get(polDebit.id)).toEqual({ debit: polDebit, credit: polCredit, from: polCards[0], to: polCards[1], fee: 2000 });
  expect(pair.get(polCredit.id)).toBe(pair.get(polDebit.id));
  const exact = findTransfers([{ ...polDebit, amount: polCredit.amount }, polCredit], polCards);
  expect(exact.get(polDebit.id)?.fee).toBe(0);
  for (const rows of [
    [polDebit, { ...polCredit, detail: undefined }],
    [{ ...polDebit, detail: undefined }, polCredit],
    [polDebit, { ...polCredit, amount: polDebit.amount + 1 }],
    [polDebit, { ...polCredit, amount: polCredit.amount - 1 }],
    [{ ...polDebit, amount: 1500 }, { ...polCredit, amount: 500 }],
    [polDebit, { ...polCredit, date: polDebit.date + 300001 }],
    [polDebit, { ...polCredit, bank: polDebit.bank }],
    [polDebit, polCredit, { ...polCredit, id: "34-44" }],
    [polDebit, polCredit, { ...polDebit, id: "33-43" }],
  ]) expect(findTransfers(rows, polCards).size).toBe(0);
});

it.each(["expense", "income"] as const)("reviews principal, gross and fee from %s before saving both sides", async kind => {
  const user = userEvent.setup();
  setup({ kind, activeCards: polCards }).reply("ready", "u1", [polDebit, polCredit]);
  await user.click(screen.getByText("Possible transfer"));
  expect(screen.getByText("Possible fee · 2,000 T")).toBeInTheDocument();
  expect(screen.getByText("From Tejarat")).toHaveTextContent("8,002,000 T");
  expect(screen.getByLabelText("From card")).toHaveValue("from");
  expect(screen.getByLabelText("To card")).toHaveValue("to");
  expect(recordCardTransfer).not.toHaveBeenCalled();
  await user.click(screen.getByText("Record transfer and fee"));
  expect(recordCardTransfer).toHaveBeenCalledWith(expect.objectContaining({
    fromCard: "from", toCard: "to", amount: 8000000, fee: 2000, date: polDebit.date,
  }));
  expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({
    action: "handled", user: "u1", ids: [polDebit.id, polCredit.id],
  }));
});

it("leaves ambiguous cards empty on POL transfers and requires two distinct selections", async () => {
  const user = userEvent.setup();
  setup({ activeCards: [...polCards, { _id: "other", name: "Blu 1111" }] }).reply("ready", "u1", [polCredit, polDebit]);
  await user.click(screen.getByText("Possible transfer"));
  const save = screen.getByRole("button", { name: "Record transfer and fee" });
  expect(screen.getByLabelText("To card")).toHaveValue("");
  expect(save).toBeDisabled();
  await user.selectOptions(screen.getByLabelText("To card"), "from");
  expect(save).toBeDisabled();
  await user.selectOptions(screen.getByLabelText("To card"), "other");
  expect(save).toBeEnabled();
  await user.click(screen.getByText("Review as expense"));
  expect(screen.getByLabelText("Amount")).toHaveValue("8,002,000");
  expect(recordCardTransfer).not.toHaveBeenCalled();
});

it("preselects one strong match without saving or changing the destination, and lets the user search and unlink", async () => {
  const user = userEvent.setup();
  const row = { ...credit, title: "Digikala", detail: "refund" };
  const base = { _creationTime: 1, userId: "u1", cardId: "m", for: ["Ali"], date: row.date - 86400000, category: ["Books"] };
  const purchases = [
    { ...base, _id: "old", title: "دیجی‌کالا", amount: credit.amount },
    { ...base, _id: "other", cardId: "b1", title: "Laptop", amount: credit.amount * 2 },
  ];
  setup({ activeCards, purchases }).reply("ready", "u1", [row]);
  await user.click(screen.getByRole("button", { name: /Refund/ }));
  expect(screen.getByRole("radio", { name: /دیجی/ })).toBeChecked();
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
  await user.click(screen.getByRole("radio", { name: /without linking/ }));
  expect(screen.getByRole("radio", { name: /without linking/ })).toBeChecked();
  await user.click(screen.getByText("Search other expenses"));
  await user.type(screen.getByLabelText("Search purchases"), "laptop");
  await user.click(screen.getByRole("radio", { name: /Laptop/ }));
  expect(screen.getByRole("combobox")).toHaveValue("m");
  await user.click(screen.getByText("Save refund"));
  expect(localDataStore.addExpense).toHaveBeenCalledWith(expect.objectContaining({
    originalExpenseId: "other", refund: true, cardId: "m", category: ["Books"], for: ["Ali"], date: row.date,
  }));
});

it("uses Android back to cancel review before leaving the page, without saving or dismissing", async () => {
  const { reply } = setup();
  reply();
  fireEvent.click(screen.getByRole("button", { name: /Blu/ }));
  expect(screen.getByText("Review expense")).toBeInTheDocument();
  const back = () => fireEvent(window, new Event("spendly:back", { cancelable: true }));
  expect(back()).toBe(false);
  await waitFor(() => expect(screen.queryByText("Review expense")).toBeNull());
  expect(back()).toBe(true);
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
  expect(postMessage).not.toHaveBeenCalledWith(expect.stringContaining('"handled"'));
  expect(screen.getByRole("button", { name: /Blu/ })).toBeInTheDocument();
});
