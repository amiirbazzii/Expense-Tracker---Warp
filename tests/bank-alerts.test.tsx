import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BankSuggestions } from "@/components/add/BankSuggestions";
import { useTransactionOptions } from "@/hooks/useTransactionOptions";
import { BankAlertBridge } from "@/components/add/BankAlertBridge";
import { BankMessageSettings } from "@/components/settings/BankMessageSettings";
import { localDataStore } from "@/lib/store";

let mockUser: string | null = "alice";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: mockUser ? { _id: mockUser } : null, loading: false }),
}));
jest.mock("@/contexts/SettingsContext", () => ({
  useSettings: () => ({ settings: { currency: "IRR", calendar: "gregorian" }, isLoading: false }),
}));
jest.mock("@/hooks/useLocalData", () => ({
  useLocalData: () => ({
    isLoading: false, cards: [{ cardId: "b1", cardName: "Blu 1234" }], expenses: [], income: [],
    forValues: [], categories: [{ name: "Lunch" }, { name: "Salary", type: "income" }],
  }),
}));
jest.mock("@/hooks/useCardTransfer", () => ({ recordCardTransfer: jest.fn() }));
jest.mock("@/lib/store", () => ({ localDataStore: { addExpense: jest.fn(), addIncome: jest.fn() } }));

const debit = { id: "1-10", date: 1720012345678, bank: "blu", title: "Cafe", amount: 15000, last4: "1234" };
const credit = { ...debit, id: "2-20", date: debit.date + 1000, amount: 25000, title: "Work", kind: "income" };
const originalAgent = navigator.userAgent;
let post: jest.Mock;
let port: EventTarget;

function deliver(payload: object) {
  act(() => {
    port.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({
      user: "alice", status: "ready", rows: [credit, debit], ...payload,
    }) }));
  });
}

beforeEach(() => {
  mockUser = "alice";
  jest.clearAllMocks();
  Object.defineProperty(navigator, "userAgent", { value: "Android", configurable: true });
  post = jest.fn();
  port = Object.assign(new EventTarget(), { start: jest.fn(), postMessage: post });
  window.spendlySmsPort = port as MessagePort;
});

afterEach(() => {
  delete window.spendlySmsPort;
  Object.defineProperty(navigator, "userAgent", { value: originalAgent, configurable: true });
});

it("does not offer notifications with an older APK and handles the separate opt-in and blocked states", () => {
  render(<BankMessageSettings />);
  deliver({});
  expect(screen.queryByRole("switch")).toBeNull();
  deliver({ alerts: "off" });
  const toggle = screen.getByRole("switch", { name: "Transaction alerts" });
  expect(toggle).toHaveAttribute("aria-checked", "false");
  fireEvent.click(toggle);
  expect(post).toHaveBeenLastCalledWith(JSON.stringify({ action: "alertsOn", user: "alice" }));
  deliver({ alerts: "blocked" });
  fireEvent.click(screen.getByText("Allow access in Android settings"));
  expect(post).toHaveBeenLastCalledWith(JSON.stringify({ action: "alertSettings", user: "alice" }));
  deliver({ alerts: "on" });
  expect(toggle).toHaveAttribute("aria-checked", "true");
  fireEvent.click(toggle);
  expect(post).toHaveBeenLastCalledWith(JSON.stringify({ action: "alertsOff", user: "alice" }));
  deliver({ status: "off", alerts: "off" });
  expect(screen.queryByRole("switch")).toBeNull();
});

it("connects after a cold start and ignores normal scans, stale targets and other accounts", () => {
  delete window.spendlySmsPort;
  render(<BankAlertBridge />);
  window.spendlySmsPort = port as MessagePort;
  fireEvent(window, new Event("spendly:sms-ready"));
  expect(post).toHaveBeenCalledWith(JSON.stringify({ action: "session", user: "alice" }));
  deliver({});
  deliver({ reviewId: debit.id, user: "bob" });
  deliver({ reviewId: "3-30" });
  deliver({ reviewId: debit.id, status: "denied" });
  expect(screen.queryByText(/Review (income|expense)/)).toBeNull();
  deliver({ reviewId: debit.id });
  expect(screen.getByText("Review expense")).toBeVisible();
  expect(screen.getByDisplayValue("15,000")).toBeVisible();
  expect(screen.getByRole("combobox")).toHaveValue("b1");
  fireEvent.click(screen.getByLabelText("Close"));
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
  expect(post).toHaveBeenCalledTimes(1);
});

it("keeps a draft across a second tap, then saves only the confirmed income", async () => {
  const user = userEvent.setup();
  render(<BankAlertBridge />);
  deliver({ reviewId: credit.id });
  await user.clear(screen.getByLabelText("Source"));
  await user.type(screen.getByLabelText("Source"), "Payroll");
  deliver({ reviewId: credit.id });
  deliver({ reviewId: debit.id });
  expect(screen.getByLabelText("Source")).toHaveValue("Payroll");
  await user.click(screen.getByLabelText("Category *"));
  await user.click(await screen.findByText("Salary"));
  await user.click(screen.getByText("Save income"));
  await waitFor(() => expect(localDataStore.addIncome).toHaveBeenCalledTimes(1));
  expect(localDataStore.addIncome).toHaveBeenCalledWith(expect.objectContaining({
    amount: 25000, source: "Payroll", cardId: "b1", date: credit.date,
  }));
  expect(post).toHaveBeenLastCalledWith(JSON.stringify({ action: "handled", ids: [credit.id], user: "alice" }));
  expect(screen.getByText("Review expense")).toBeInTheDocument();
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
});

it("drops the open review on sign-out and never replays it on a later login", () => {
  const view = render(<BankAlertBridge />);
  deliver({ reviewId: debit.id });
  expect(screen.getByText("Review expense")).toBeInTheDocument();
  mockUser = null;
  view.rerender(<BankAlertBridge />);
  expect(post).toHaveBeenLastCalledWith(JSON.stringify({ action: "signedOut" }));
  mockUser = "alice";
  view.rerender(<BankAlertBridge />);
  expect(screen.queryByText("Review expense")).toBeNull();
});

it("keeps the original review when a notification targets an already open bank suggestion", () => {
  function Add() {
    const fields = useTransactionOptions();
    return <BankSuggestions {...fields} kind="expense" history={fields.localExpenses} />;
  }
  render(<><Add /><BankAlertBridge /></>);
  deliver({});
  fireEvent.click(screen.getByText("Blu • 1234"));
  fireEvent.change(screen.getByDisplayValue("Cafe"), { target: { value: "Tea" } });
  deliver({ reviewId: debit.id });
  expect(screen.getAllByText("Review expense")).toHaveLength(1);
  expect(screen.getByDisplayValue("Tea")).toBeInTheDocument();
  const back = new Event("spendly:back", { cancelable: true });
  fireEvent(window, back);
  expect(back.defaultPrevented).toBe(true);
  expect(localDataStore.addExpense).not.toHaveBeenCalled();
});
