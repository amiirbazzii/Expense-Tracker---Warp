import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Onboarding from "@/app/onboarding/Screen";
import { LanguageContext } from "@/i18n/useI18n";
import { pendingStep, rememberStep } from "@/lib/onboarding";

const mockSave = jest.fn();
const mockAdd = jest.fn();
let mockSettings: { currency: string; calendar: string } | null;
let mockCards: { cardName: string; isArchived?: boolean }[];
jest.mock("@/app/onboarding/onboarding.module.css", () => ({}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { _id: "one" } }) }));
jest.mock("@/contexts/SettingsContext", () => ({
  useSettings: () => ({ settings: mockSettings, updateSettings: mockSave, isLoading: false }),
}));
jest.mock("@/hooks/useLocalData", () => ({
  useLocalData: () => ({ cards: mockCards, isLoading: false }),
}));
jest.mock("@/lib/store", () => ({
  localDataStore: { getSnapshot: () => ({ cards: mockCards }), addCard: (name: string) => mockAdd(name) },
}));

beforeEach(() => {
  const values = new Map<string, string>();
  jest.mocked(localStorage.getItem).mockImplementation((key) => values.get(key) ?? null);
  jest.mocked(localStorage.setItem).mockImplementation((key, value) => { values.set(key, value); });
  jest.mocked(localStorage.removeItem).mockImplementation((key) => { values.delete(key); });
  window.scrollTo = jest.fn();
  window.history.replaceState(null, "", "/onboarding");
  mockCards = [];
  mockSettings = null;
  mockSave.mockReset().mockResolvedValue(undefined);
  mockAdd.mockReset().mockImplementation(async (name) => { mockCards.push({ cardName: name }); });
});

const button = (name: string) => screen.getByRole("button", { name });

test("the step title replaces the app header and announces progress when moving in either direction", async () => {
  const user = userEvent.setup();
  render(<Onboarding />);
  const title = () => screen.getByRole("heading", { level: 1 });
  expect(title()).toHaveTextContent("Welcome to Spendly");
  expect(title()).toHaveAccessibleDescription("Step 1 of 2");
  expect(screen.queryByText("Account setup")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Go back" })).not.toBeInTheDocument();
  await user.click(button("Continue"));
  expect(title()).toHaveFocus();
  expect(title()).toHaveTextContent("How do you pay?");
  expect(title()).toHaveAccessibleDescription("Step 2 of 2");
  await user.click(button("Cash"));
  await user.click(button("Go back"));
  expect(title()).toHaveFocus();
  expect(title()).toHaveAccessibleDescription("Step 1 of 2");
  expect(mockAdd).not.toHaveBeenCalled();
  await user.click(button("Continue"));
  expect(screen.getByRole("textbox")).toHaveValue("Cash");
});

test("Persian setup uses local defaults, previews choices and goes straight to Add with cash", async () => {
  const user = userEvent.setup();
  render(<LanguageContext.Provider value="fa"><Onboarding /></LanguageContext.Provider>);
  expect(screen.getByText("مرحلهٔ ۱ از ۲")).toBeVisible();
  expect(screen.getByText("به اسپندلی خوش آمدید")).toBeVisible();
  expect(button("تومان")).toHaveAttribute("aria-pressed", "true");
  expect(button("شمسی")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("-۸۵٬۰۰۰ تومان")).toBeVisible();
  await user.click(button("EUR"));
  await user.click(button("میلادی"));
  expect(screen.getByText("-€۴٫۲۵")).toBeVisible();
  expect(mockSave).not.toHaveBeenCalled();
  await user.click(button("ادامه"));
  expect(mockSave).toHaveBeenCalledWith({ currency: "EUR", calendar: "gregorian", language: "fa" });
  expect(mockAdd).not.toHaveBeenCalled();
  expect(screen.getByText("مرحلهٔ ۲ از ۲")).toBeVisible();
  await user.click(button("پول نقد"));
  await user.click(button("شروع ثبت تراکنش"));
  expect(mockAdd).toHaveBeenCalledWith("پول نقد");
  expect(location.pathname).toBe("/add");
  expect(pendingStep("one")).toBeNull();
});

test("resumes the saved step for this user, keeps edits on back and includes the unsubmitted name", async () => {
  const user = userEvent.setup();
  mockSettings = { currency: "GBP", calendar: "jalali" };
  rememberStep("one", "preferences");
  expect(pendingStep("two")).toBeNull();
  const view = render(<Onboarding />);
  expect(button("GBP")).toHaveAttribute("aria-pressed", "true");
  expect(button("Jalali")).toHaveAttribute("aria-pressed", "true");
  await user.click(button("Continue"));
  view.unmount();
  render(<Onboarding />);
  const input = screen.getByRole("textbox");
  await user.clear(input);
  expect(button("Start tracking")).toBeDisabled();
  await user.type(input, " Personal {Enter}");
  await user.type(input, "personal");
  expect(button("Start tracking")).toBeDisabled();
  expect(screen.getByText("Choose a different name for each card.")).toBeVisible();
  await user.clear(input);
  await user.type(input, "۱۲۳۴-۵۶۷۸-۹۰۱۲-۳۴۵۶");
  expect(button("Start tracking")).toBeDisabled();
  await user.clear(input);
  await user.type(input, " Work ");
  const back = new Event("spendly:back", { cancelable: true });
  fireEvent(window, back);
  expect(back.defaultPrevented).toBe(true);
  await user.click(button("Continue"));
  expect(screen.getByRole("textbox")).toHaveValue(" Work ");
  await user.click(button("Start tracking"));
  expect(mockAdd.mock.calls).toEqual([["Personal"], ["Work"]]);
  expect(location.pathname).toBe("/add");
});

test("stored active cards are reused and removing a draft never deletes an existing card", async () => {
  const user = userEvent.setup();
  mockCards = [{ cardName: "Everyday" }];
  rememberStep("one", "cards");
  render(<Onboarding />);
  await user.click(button("Cash"));
  await user.click(button("Add another card"));
  await user.click(button("Remove card 2"));
  await user.click(button("Start tracking"));
  expect(mockAdd).not.toHaveBeenCalled();
  expect(location.pathname).toBe("/add");
});

test("a failed preference write stays on the form, and partial card saves retry only missing cards", async () => {
  const user = userEvent.setup();
  rememberStep("one", "preferences");
  mockSave.mockRejectedValueOnce(new Error("not saved"));
  render(<Onboarding />);
  await user.click(button("Continue"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(pendingStep("one")).toBe("preferences");
  expect(button("USD")).toHaveAttribute("aria-pressed", "true");
  expect(button("Gregorian")).toHaveAttribute("aria-pressed", "true");
  await user.click(button("Continue"));
  await user.click(button("Add another card"));
  await user.click(button("Cash"));
  mockAdd.mockImplementationOnce(async (name) => { mockCards.push({ cardName: name }); })
    .mockRejectedValueOnce(new Error("not saved"));
  await user.click(button("Start tracking"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(location.pathname).toBe("/onboarding");
  expect(pendingStep("one")).toBe("cards");
  await user.click(button("Start tracking"));
  await waitFor(() => expect(location.pathname).toBe("/add"));
  expect(mockAdd.mock.calls).toEqual([["Main card"], ["Cash"], ["Cash"]]);
});
