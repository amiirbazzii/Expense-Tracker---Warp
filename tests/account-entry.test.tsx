import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import LoginPage from "@/app/login/page";
import RegisterPage from "@/app/register/page";
import { LanguageWrapper } from "@/components/LanguageWrapper";

const mockReplace = jest.fn();
const mockLogin = jest.fn();
const mockRegister = jest.fn();
const mockVerify = jest.fn();
let mockOnline = true;

jest.mock("next/navigation", () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: null, loading: false, login: mockLogin, register: mockRegister }),
}));
jest.mock("@/contexts/SettingsContext", () => ({ useSettings: () => ({ settings: null }) }));
jest.mock("@/hooks/useOnlineStatus", () => ({ useOnlineStatus: () => mockOnline }));
jest.mock("@/lib/connectivity", () => ({ connectivity: { verify: () => mockVerify() } }));

beforeEach(() => {
  const values = new Map<string, string>();
  jest.mocked(localStorage.getItem).mockImplementation((key) => values.get(key) ?? null);
  jest.mocked(localStorage.setItem).mockImplementation((key, value) => { values.set(key, value); });
  mockOnline = true;
  mockLogin.mockResolvedValue(undefined);
  mockRegister.mockResolvedValue(undefined);
});

afterEach(() => {
  document.documentElement.removeAttribute("lang");
  document.documentElement.removeAttribute("dir");
  jest.mocked(localStorage.getItem).mockReset();
  jest.mocked(localStorage.setItem).mockReset();
});

test("first sign-in starts in English and a failed login can be retried without losing the username", async () => {
  const user = userEvent.setup();
  mockLogin.mockRejectedValueOnce(new Error("Invalid username or password"));
  render(<LanguageWrapper><LoginPage /></LanguageWrapper>);

  expect(document.documentElement).toHaveAttribute("lang", "en");
  expect(document.documentElement).toHaveAttribute("dir", "ltr");
  expect(screen.getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("heading", { name: "Welcome Back" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/register");
  expect(screen.getByRole("link", { name: "Forgot Password?" })).toHaveAttribute("href", "/forgot-password");
  const username = screen.getByLabelText("Username");
  const password = screen.getByLabelText("Password");
  expect(password).toHaveAttribute("autocomplete", "current-password");
  await user.type(username, " demo ");
  await user.type(password, "mistyped{Enter}");
  expect(toast.error).toHaveBeenCalledWith("Invalid username or password. Please try again.");
  expect(mockReplace).not.toHaveBeenCalled();
  expect(username).toHaveValue(" demo ");

  await user.clear(password);
  await user.type(password, "test-password{Enter}");
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/add"));
  expect(mockLogin).toHaveBeenLastCalledWith("demo", "test-password");
});

test("English account creation validates passwords and opens setup only after registration", async () => {
  const user = userEvent.setup();
  render(<LanguageWrapper><RegisterPage /></LanguageWrapper>);
  const password = screen.getByLabelText("Password");
  const confirm = screen.getByLabelText("Confirm Password");
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  expect(password).toHaveAttribute("placeholder", "Password (at least 6 characters)");
  await user.type(screen.getByLabelText("Username"), "demo");
  await user.type(password, "short");
  expect(password).toHaveAccessibleDescription("Use at least 6 characters.");
  await user.type(confirm, "short{Enter}");
  expect(toast.error).toHaveBeenCalledWith("For security, your password must be at least 6 characters long.");
  await user.type(password, "er{Enter}");
  expect(toast.error).toHaveBeenCalledWith("The passwords you entered do not match. Please try again.");
  expect(mockRegister).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();

  await user.type(confirm, "er{Enter}");
  expect(mockRegister).toHaveBeenCalledWith("demo", "shorter");
  expect(mockReplace).toHaveBeenCalledWith("/onboarding");
});

test("choosing English on a previously Persian device survives the switch to registration", async () => {
  const user = userEvent.setup();
  localStorage.setItem("spendly-language", "fa");
  const first = render(<LanguageWrapper><LoginPage /></LanguageWrapper>);
  expect(document.documentElement).toHaveAttribute("dir", "rtl");
  expect(screen.getByRole("heading", { name: "خوش برگشتید" })).toBeVisible();
  expect(screen.getByRole("link", { name: "ساخت حساب" })).toHaveAttribute("href", "/register");
  await user.type(screen.getByRole("textbox"), "demo");
  await user.click(screen.getByRole("button", { name: "English" }));
  expect(screen.getByLabelText("Username")).toHaveValue("demo");
  expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/register");
  first.unmount();
  render(<LanguageWrapper><RegisterPage /></LanguageWrapper>);
  expect(screen.getByRole("heading", { name: "Create an Account" })).toBeVisible();
  expect(document.documentElement).toHaveAttribute("dir", "ltr");
});

test("offline sign-in shows an English explanation and rechecks connectivity before submitting", async () => {
  const user = userEvent.setup();
  mockOnline = false;
  mockVerify.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(<LanguageWrapper><LoginPage /></LanguageWrapper>);
  expect(screen.getByRole("status")).toHaveTextContent("Connect to the internet to sign in or create an account.");
  await user.type(screen.getByLabelText("Username"), "demo");
  await user.type(screen.getByLabelText("Password"), "test-password{Enter}");
  expect(mockLogin).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith("You're offline. Please connect to the internet to log in.");
  await user.keyboard("{Enter}");
  expect(mockLogin).toHaveBeenCalledTimes(1);
  expect(mockReplace).toHaveBeenCalledWith("/add");
});
