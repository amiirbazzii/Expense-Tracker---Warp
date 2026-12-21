import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DashboardPage from "@/app/dashboard/Screen";

jest.mock("@/contexts/SettingsContext", () => ({
  useSettings: () => ({ settings: { currency: "IRR", calendar: "gregorian" } }),
}));
jest.mock("@/hooks/useLocalData", () => {
  const date = new Date().setHours(12, 0, 0, 0);
  const previous = new Date().setDate(0);
  const data = {
    cards: [{ cardId: "a", cardName: "Blu" }, { cardId: "b", cardName: "Cash" }],
    expenses: [
      { date, cardId: "a", category: ["Investment"], for: "Me", amount: 100 },
      { date: previous, cardId: "b", category: ["Investment"], for: "Family", amount: 50 },
      { date, cardId: "a", category: ["Food"], for: "Me", amount: 25 },
    ],
    income: [
      { date, cardId: "a", category: "Salary", amount: 500 },
      { date, cardId: "b", category: "Investment", amount: 200 },
    ],
    isLoading: false,
  };
  return { useLocalData: () => data };
});

// Exercise the real report, sheet and category chart without the app shell or canvas.
jest.mock("@/components/AppHeader", () => () => null);
jest.mock("@/components/BottomNav", () => ({ BottomNav: () => null }));
jest.mock("@/features/dashboard/components/TotalBalanceCard/TotalBalanceCard", () => ({
  TotalBalanceCard: () => null,
}));
jest.mock("@/features/loans/hooks/useLoanData", () => ({ useLoanData: () => ({ loans: [] }) }));
jest.mock("@/features/loans/components/DashboardLoanSection", () => ({
  DashboardLoanSection: () => null,
}));
jest.mock("@/features/dashboard/components/CategoryList", () => ({ CategoryList: () => null }));
jest.mock("@/features/dashboard/components/Charts/DailySpendingChart", () => ({
  DailySpendingChart: () => null,
}));
jest.mock("framer-motion", () => ({
  ...jest.requireActual("framer-motion"),
  AnimatePresence: ({ children }: React.PropsWithChildren) => children,
  animate: () => ({ stop: jest.fn() }),
}));

beforeAll(() => {
  Object.defineProperty(SVGElement.prototype, "getTotalLength", { value: () => 600 });
});

function setup() {
  const user = userEvent.setup();
  render(<DashboardPage />);
  const click = (name: string | RegExp) => user.click(screen.getByRole("button", { name }));
  const switchTo = (name: RegExp) => user.click(screen.getByRole("tab", { name }));
  const filter = () => click(/^Filter/);
  const sheet = () => within(screen.getByRole("group", { name: /Category/ }));
  const select = (name: string) => user.click(sheet().getByRole("button", { name }));
  return { click, switchTo, filter, sheet, select };
}

function expectTotals(expenses: number, income: number) {
  const expensesTab = within(screen.getByRole("tab", { name: /Expenses/ }));
  const incomeTab = within(screen.getByRole("tab", { name: /Income/ }));
  expect(expensesTab.getByText(`${expenses} T`)).toBeInTheDocument();
  expect(incomeTab.getByText(`${income} T`)).toBeInTheDocument();
}

it("keeps both tab totals and their separate selections through Apply and switching", async () => {
  const { click, filter, select, sheet, switchTo } = setup();
  await filter();
  await click("All time");
  await select("Investment");
  expect(screen.getByText("2 results")).toBeInTheDocument();
  expect(screen.getByText("150 T")).toBeInTheDocument();
  await click("Apply filters");
  expectTotals(150, 700);
  await switchTo(/Income/);
  expectTotals(150, 700);
  expect(screen.getByRole("tab", { name: /Expenses Filtered/ })).toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: /Income Filtered/ })).not.toBeInTheDocument();
  await click("Filter (1)");
  expect(sheet().getByRole("button", { name: "Investment" })).toHaveAttribute("aria-pressed", "false");
  await select("Salary");
  await click("Apply filters");
  expectTotals(150, 500);
  await switchTo(/Expenses/);
  expectTotals(150, 500);
  await click("Filter (2)");
  expect(sheet().getByRole("button", { name: "Investment" })).toHaveAttribute("aria-pressed", "true");
  await click("Family");
  await click("Apply filters");
  expectTotals(50, 500);
  await switchTo(/Income/);
  expectTotals(50, 500);
  expect(screen.getByRole("tab", { name: /Income Filtered/ })).toBeInTheDocument();
  await click("Clear filters");
  // The common date goes back to this month, where Family has no expenses.
  expectTotals(0, 700);
  await switchTo(/Expenses/);
  await click("Filter (2)");
  expect(screen.getByRole("button", { name: "Family", pressed: true })).toBeInTheDocument();
});

it("keeps removable selections on an empty card and discards a cancelled reset", async () => {
  const { click, filter, switchTo } = setup();
  await filter();
  await click("All time");
  await click("Family");
  await click("Apply filters");
  await switchTo(/Income/);
  await click("Blu");
  expectTotals(0, 500);
  await switchTo(/Expenses/);
  expect(screen.getByText("No expenses match these filters")).toBeInTheDocument();
  await click("Filter (2)");
  expect(screen.getByRole("button", { name: "Family", pressed: true })).toBeInTheDocument();
  await click("Reset");
  await click("Close");
  await click("All");
  expectTotals(50, 700);
  await click("Clear filters");
  expectTotals(125, 700);
  expect(screen.queryByRole("tab", { name: /Filtered/ })).not.toBeInTheDocument();
});

it("does not carry a focused chart segment into another tab with the same category name", async () => {
  const { click, switchTo } = setup();
  await click("Investment");
  expect(screen.getByText("Total Investment")).toBeInTheDocument();
  await switchTo(/Income/);
  expect(screen.getByText("Total")).toBeInTheDocument();
  expect(screen.getByText("700 T", { selector: "text" })).toBeInTheDocument();
});

it("disables the tabs behind the open sheet and restores keyboard focus on dismissal", async () => {
  const user = userEvent.setup();
  render(<DashboardPage />);
  const tabs = screen.getByRole("tablist");
  const trigger = screen.getByRole("button", { name: "Filter" });
  trigger.focus();
  await user.keyboard("{Enter}");
  expect(tabs.closest("[inert]")).not.toBeNull();
  const close = screen.getByRole("button", { name: "Close" });
  expect(close.closest("[inert]")).toBeNull();
  close.focus();
  await user.keyboard("{Escape}");
  expect(tabs.closest("[inert]")).toBeNull();
  await waitFor(() => expect(trigger).toHaveFocus());
});
