import { fireEvent, render, screen } from "@testing-library/react";
import AppShell from "@/app/add/page";
import { BottomNav } from "@/components/BottomNav";
import { navigate } from "@/lib/appNavigation";

jest.mock("next/navigation", () => ({ usePathname: () => location.pathname }));
jest.mock("framer-motion", () => ({
  motion: {
    a: ({ whileTap: _tap, ...props }: React.ComponentProps<"a"> & { whileTap?: unknown }) => <a {...props} />,
  },
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ token: "local", user: { _id: "one" }, loading: false }),
}));
jest.mock("@/app/add/Screen", () => function Screen() { return <h1>Add transaction</h1>; });
jest.mock("@/app/onboarding/Screen", () => function Screen() { return <h1>Setup</h1>; });
jest.mock("@/app/dashboard/Screen", () => function Screen() { return <h1>Dashboard</h1>; });
jest.mock("@/app/settings/Screen", () => function Screen() { return <h1>Settings</h1>; });
jest.mock("@/app/ask-ai/Screen", () => function Screen() { return <h1>Ask AI</h1>; });
jest.mock("@/app/cards/Screen", () => function Screen() { return <h1>Cards</h1>; });
jest.mock("@/app/investments/Screen", () => function Screen() { return <h1>Portfolio</h1>; });
jest.mock("@/app/loans/Screen", () => function Screen() { return <h1>Loans</h1>; });
jest.mock("@/app/expenses/edit/Screen", () => function Screen() { return <h1>Edit expense</h1>; });
jest.mock("@/app/income/edit/Screen", () => function Screen() { return <h1>Edit income</h1>; });

beforeEach(() => {
  window.history.replaceState(null, "", "/add");
  window.scrollTo = jest.fn();
});

test("tabs change the local screen without Next route requests or duplicate history entries", () => {
  const fetch = jest.fn(() => new Promise<Response>(() => {}));
  global.fetch = fetch;
  const view = () => <><AppShell /><BottomNav /></>;
  const { rerender } = render(view());
  const length = history.length;
  for (const [tab, path, title] of [
    ["Report", "/dashboard", "Dashboard"],
    ["Portfolio", "/investments", "Portfolio"],
    ["Settings", "/settings", "Settings"],
    ["Add", "/add", "Add transaction"],
  ]) {
    const link = screen.getByRole("link", { name: tab });
    expect(link).toHaveAttribute("href", path);
    expect(fireEvent.click(link)).toBe(false);
    expect(location.pathname).toBe(path);
    rerender(view()); // Next updates usePathname after pushState in the browser.
    expect(screen.getByRole("heading")).toHaveTextContent(title);
    expect(link).toHaveAttribute("aria-current", "page");
    fireEvent.click(link);
  }
  expect(history.length).toBe(length + 4);
  expect(fetch).not.toHaveBeenCalled();
});

test("edit links retain record IDs and legacy shortcuts use the correct Add tab", () => {
  navigate("/expenses/edit?id=local_123");
  const { rerender } = render(<AppShell />);
  expect(screen.getByRole("heading")).toHaveTextContent("Edit expense");
  expect(location.search).toBe("?id=local_123");
  history.replaceState(null, "", "/income");
  rerender(<AppShell />);
  expect(location.pathname + location.search).toBe("/add?tab=income");
});

test("only the account with unfinished setup resumes it on a cold launch", () => {
  const get = jest.mocked(localStorage.getItem);
  get.mockImplementation((key) => key === "spendly-setup:two" ? "cards" : null);
  const { rerender } = render(<AppShell />);
  expect(screen.getByRole("heading")).toHaveTextContent("Add transaction");
  get.mockImplementation((key) => key === "spendly-setup:one" ? "cards" : null);
  rerender(<AppShell />);
  expect(location.pathname).toBe("/onboarding");
  rerender(<AppShell />);
  expect(screen.getByRole("heading")).toHaveTextContent("Setup");
  get.mockReset();
});
