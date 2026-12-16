import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConvexError } from "convex/values";
import Page from "@/app/ask-ai/page";

jest.mock("@/app/ask-ai/chat.module.css", () => ({}));
const mockSave = jest.fn().mockResolvedValue(1);
const mockParse = jest.fn().mockResolvedValue("{}");
const mockRecent: unknown[] = [];
jest.mock("convex/react", () => ({
  useAction: () => mockParse,
  useQuery: () => mockRecent,
  useMutation: () => mockSave,
}));
jest.mock("next/navigation", () => ({
  usePathname: () => "/ask-ai",
  useRouter: () => ({}),
}));
jest.mock("@/hooks/useSyncStatus", () => ({ useSyncStatus: () => "synced" }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "test" }, token: "test" }),
}));
jest.mock("@/contexts/SettingsContext", () => ({
  useSettings: () => ({ settings: { calendar: "jalali", currency: "IRR" } }),
}));
jest.mock("@/hooks/useLocalData", () => ({
  useLocalData: () => ({ expenses: [], income: [] }),
}));

test("new chat and remount start blank, history restores a pending question", async () => {
  let finish!: () => void;
  mockSave.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const view = render(<Page />);
  const question = "چقدر هدیه خریدم؟";
  const button = (name: string) => screen.getByRole("button", { name });
  expect(button("Send")).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: question },
  });
  fireEvent.click(button("Send"));
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  expect(screen.getByText(/چه بازه‌ای/)).toBeInTheDocument();
  expect(screen.getAllByText(question)).toHaveLength(1);
  expect(screen.queryByRole("status")).toBeNull();
  finish();
  await waitFor(() => expect(button("New chat")).toBeEnabled());
  fireEvent.click(button("New chat"));
  expect(screen.queryByText(question)).toBeNull();
  view.unmount();
  render(<Page />);
  expect(screen.queryByText(question)).toBeNull();
  fireEvent.click(button("Chat history"));
  fireEvent.click(await screen.findByText(question));
  expect(await screen.findByText(/چه بازه‌ای/)).toBeInTheDocument();
});
jest.mock("../convex/_generated/api", () => ({ api: { askAI: {} } }));
jest.mock("@/lib/storage/idb", () => {
  const db = new Map();
  return {
    idbReady: Promise.resolve(),
    dataStore: {
      getItem: async (k: string) => db.get(k),
      setItem: async (k: string, v: unknown) => db.set(k, v),
    },
  };
});

test("caps the draft at 500 and preserves it when quota is exhausted", async () => {
  const retryAt = new Date(2026, 11, 16, 16, 23, 11).valueOf();
  mockParse.mockRejectedValueOnce(
    new ConvexError({ code: "HOURLY_LIMIT", retryAt }),
  );
  render(<Page />);
  const input = screen.getByRole("textbox");
  expect(input).toHaveAttribute("maxlength", "500");
  fireEvent.change(input, { target: { value: "آ".repeat(501) } });
  expect(screen.getByText("500/500")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("16:23:11");
  expect(input).toHaveValue("آ".repeat(500));
});
