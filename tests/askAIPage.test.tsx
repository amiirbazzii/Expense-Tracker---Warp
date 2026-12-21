import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ANSWER_TIMEOUT_MS } from "@/features/ask-ai/request";
import { dataStore } from "@/lib/storage/idb";
import Page from "@/app/ask-ai/Screen";

jest.mock("@/app/ask-ai/chat.module.css", () => ({}));
const mockSave = jest.fn().mockResolvedValue(1);
const mockFetch = jest.fn();
const mockConnectivity = {
  isOnline: true,
  subscribe: jest.fn((_listener: (online: boolean) => void) => jest.fn()),
};
jest.mock("@/lib/connectivity", () => ({
  get connectivity() { return mockConnectivity; },
}));
jest.mock("convex/browser", () => jest.requireActual("convex/browser"));

beforeEach(() => {
  process.env.NEXT_PUBLIC_CONVEX_URL = "https://example.convex.cloud";
  mockConnectivity.isOnline = true;
  jest.clearAllMocks();
  global.fetch = mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({ status: "success", value: "{}" }),
  });
});

afterEach(() => {
  jest.useRealTimers();
});
const mockRecent: unknown[] = [];
jest.mock("convex/react", () => ({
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
const mockData = { expenses: [] as unknown[], income: [] };
jest.mock("@/hooks/useLocalData", () => ({
  useLocalData: () => mockData,
}));

test("chat follows keyboard resize and pan, preserves reading position and releases listeners", () => {
  const original = Object.getOwnPropertyDescriptor(window, "visualViewport");
  const viewport = Object.assign(new EventTarget(), {
    height: 844, offsetTop: 0, scale: 1,
  });
  Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
  try {
    const view = render(<Page />);
    const chat = screen.getByRole("main");
    const messages = screen.getByRole("log").parentElement!;
    Object.defineProperties(messages, {
      clientHeight: { value: 500 },
      scrollHeight: { value: 1200 },
    });
    expect(chat.style.height).toBe("844px");
    messages.scrollTop = 700;
    viewport.height = 464;
    viewport.dispatchEvent(new Event("resize"));
    expect(chat.style.height).toBe("464px");
    expect(messages.scrollTop).toBe(1200);
    messages.scrollTop = 80;
    viewport.offsetTop = 52;
    viewport.dispatchEvent(new Event("scroll"));
    expect(chat.style.top).toBe("52px");
    expect(messages.scrollTop).toBe(80);
    viewport.scale = 2;
    viewport.dispatchEvent(new Event("resize"));
    expect(chat.style.height).toBe("");
    expect(chat.style.top).toBe("");
    view.unmount();
    viewport.scale = 1;
    viewport.dispatchEvent(new Event("scroll"));
    viewport.dispatchEvent(new Event("resize"));
    expect(chat.style.height).toBe("");
  } finally {
    if (original) Object.defineProperty(window, "visualViewport", original);
    else Reflect.deleteProperty(window, "visualViewport");
  }
});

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
  expect(button("New chat")).toBeEnabled();
  finish();
  fireEvent.click(button("New chat"));
  expect(screen.queryByText(question)).toBeNull();
  view.unmount();
  render(<Page />);
  expect(screen.queryByText(question)).toBeNull();
  fireEvent.click(button("Chat history"));
  fireEvent.click(await screen.findByText(question));
  expect(await screen.findByText(/چه بازه‌ای/)).toBeInTheDocument();
});
jest.mock("../convex/_generated/api", () => ({ api: { askAI: { parse: "askAI:parse" } } }));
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
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      status: "error",
      errorMessage: "Limit",
      errorData: { code: "HOURLY_LIMIT", retryAt },
    }),
  });
  render(<Page />);
  const input = screen.getByRole("textbox");
  expect(input).toHaveAttribute("maxlength", "500");
  fireEvent.change(input, { target: { value: "آ".repeat(501) } });
  expect(screen.getByText("500/500")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("16:23:11");
  expect(input).toHaveValue("آ".repeat(500));
});

function sendQuestion(question: string) {
  render(<Page />);
  const input = screen.getByRole("textbox");
  const send = screen.getByRole("button", { name: "Send" });
  fireEvent.change(input, { target: { value: question } });
  fireEvent.click(send);
  return { input, send };
}

test.each(["tap", "Enter"])("keeps the composer focused and scrolls on %s and the reply", async (method) => {
  let respond!: () => void;
  mockFetch.mockImplementationOnce(() => new Promise((resolve) => {
    respond = () => resolve({
      ok: true,
      json: async () => ({ status: "success", value: "{}" }),
    });
  }));
  render(<Page />);
  const input = screen.getByRole("textbox");
  const send = screen.getByRole("button", { name: "Send" });
  const list = screen.getByRole("log").parentElement!;
  let height = 900;
  Object.defineProperty(list, "scrollHeight", { get: () => height });
  input.focus();
  fireEvent.change(input, { target: { value: "چقدر هدیه خریدم؟" } });
  if (method === "tap") {
    expect(fireEvent.pointerDown(send, { pointerType: "touch" })).toBe(false);
    fireEvent.click(send);
  } else {
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
  }
  expect(input).toHaveFocus();
  expect(input).not.toHaveAttribute("readonly");
  expect(list.scrollTop).toBe(900);
  fireEvent.change(input, { target: { value: "پیام بعدی" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expect(send).toBeDisabled();
  list.scrollTop = 0;
  height = 1300;
  await act(async () => respond());
  expect(screen.getByText(/چه بازه‌ای/)).toBeInTheDocument();
  expect(list.scrollTop).toBe(1300);
  expect(input).toHaveFocus();
  expect(input).toHaveValue("پیام بعدی");
  expect(send).toBeEnabled();
});

test("a failed request leaves the new draft intact and the original question visible", async () => {
  let fail!: () => void;
  mockFetch.mockImplementationOnce(() => new Promise((_, reject) => {
    fail = () => reject(new TypeError("Failed to fetch"));
  }));
  const { input } = sendQuestion("How much did I spend?");
  fireEvent.change(input, { target: { value: "Next question" } });
  await act(async () => fail());
  expect(screen.getByRole("alert")).toHaveTextContent(/internet/);
  expect(screen.getByText("How much did I spend?")).toBeInTheDocument();
  expect(input).toHaveValue("Next question");
});

test("a slow local history write doesn't block a follow-up after the answer appears", async () => {
  let finish!: () => void;
  const write = jest.spyOn(dataStore, "setItem").mockImplementationOnce(
    () => new Promise<void>((resolve) => { finish = resolve; }),
  );
  try {
    const { input, send } = sendQuestion("How much did I spend?");
    expect(await screen.findByText(/Which period/)).toBeInTheDocument();
    expect(write).toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "This month" } });
    expect(send).toBeEnabled();
  } finally {
    finish?.();
    write.mockRestore();
  }
});

test("offline questions stay in the composer without queuing a request", async () => {
  mockConnectivity.isOnline = false;
  const question = "چقدر هدیه خریدم؟";
  const { input, send } = sendQuestion(question);
  expect(await screen.findByRole("alert")).toHaveTextContent(/اینترنت.*هوش مصنوعی/);
  expect(input).toHaveValue(question);
  expect(send).toBeEnabled();
  expect(mockFetch).not.toHaveBeenCalled();
  expect(mockSave).not.toHaveBeenCalled();
  mockConnectivity.isOnline = true;
  fireEvent.click(send);
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("alert")).toBeNull();
});

test.each(["timeout", "disconnect"])("aborts a stalled AI request on %s", async (reason) => {
  jest.useFakeTimers();
  mockFetch.mockImplementationOnce((_url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason));
  }));
  const question = "How much did I spend?";
  const { input, send } = sendQuestion(question);
  expect(screen.getByRole("status")).toBeInTheDocument();
  await act(async () => {
    if (reason === "timeout") await jest.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS);
    else mockConnectivity.subscribe.mock.calls[0][0](false);
  });
  expect(mockFetch.mock.calls[0][1].signal.aborted).toBe(true);
  expect(mockConnectivity.subscribe.mock.results[0].value).toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent(/internet.*Ask AI/);
  expect(screen.queryByRole("status")).toBeNull();
  expect(input).toHaveValue(question);
  expect(send).toBeEnabled();
  expect(mockSave).not.toHaveBeenCalled();
});

test("network failure after receiving headers preserves the question", async () => {
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: async () => { throw new TypeError("Failed to fetch"); },
  });
  const { input } = sendQuestion("How much this month?");
  expect(await screen.findByRole("alert")).toHaveTextContent(/internet.*Ask AI/);
  expect(input).toHaveValue("How much this month?");
  expect(mockSave).not.toHaveBeenCalled();
});

test("a model clarification can be reopened and answered in the same conversation", async () => {
  const question = "هزینه رفت‌وآمد این ماه چقدر بود؟";
  const prompt = "منظورت از رفت‌وآمد کدوم دسته‌هاست؟";
  const respond = (plan:unknown) => mockFetch.mockResolvedValueOnce({
    ok:true, json:async()=>({status:"success",value:JSON.stringify(plan)}),
  });
  respond({kind:"clarify",question:prompt});
  const {input} = sendQuestion(question);
  expect(await screen.findByText(prompt)).toBeInTheDocument();
  expect(input).toHaveAttribute("placeholder","جوابت رو اینجا بنویس…");
  fireEvent.click(screen.getByRole("button",{name:"New chat"}));
  fireEvent.click(screen.getByRole("button",{name:"Chat history"}));
  fireEvent.click(await screen.findByText(question));
  respond({kind:"expense",operation:"sum",terms:["مترو"],person:""});
  fireEvent.change(input,{target:{value:"فقط مترو"}});
  fireEvent.click(screen.getByRole("button",{name:"Send"}));
  expect(await screen.findByText(/تراکنشی پیدا نشد/)).toBeInTheDocument();
  const requests=mockFetch.mock.calls.map(call=>JSON.parse(call[1].body).args[0]);
  expect(requests[1].questionId).toBe(requests[0].questionId);
  expect(requests[1].history).toEqual([{role:"user",content:question},{role:"assistant",content:prompt}]);
  expect(mockSave.mock.calls.at(-1)[0].turns.map((t:{pending:boolean})=>t.pending)).toEqual([true,false]);
});

test("an expense follow-up survives sync and reopening, without sending another model request", async () => {
  const item = {
    _id: "expense", _creationTime: 1, title: "تولد", category: ["هدیه"],
    for: ["رضا"], amount: 1234, date: Date.now(),
  };
  mockData.expenses.push(item, { ...item, title: "خرید دیگر", for: ["سارا"] });
  try {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: "success", value: JSON.stringify({
        kind: "expense", operation: "sum", terms: ["هدیه"], person: "رضا",
      }) }),
    });
    const question = "این ماه چقدر برای رضا هدیه خریدم؟";
    const view = render(<Page />);
    const send = (text: string) => {
      fireEvent.change(screen.getByRole("textbox"), {target:{value:text}});
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    };
    send(question);
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
    const {chatId, turns} = mockSave.mock.calls[0][0];
    expect(turns[0]).not.toHaveProperty("selection");
    expect(screen.queryByText("تولد")).toBeNull();
    view.unmount();
    mockRecent.push({chatId, turns, updatedAt: Date.now()+100});
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Chat history" }));
    fireEvent.click(await screen.findByText(question));
    send("چی بوده این هزینه؟");
    expect(await screen.findByText("تولد")).toBeInTheDocument();
    expect(screen.getByText("برای رضا")).toBeInTheDocument();
    expect(screen.queryByText("خرید دیگر")).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockSave.mock.calls[1][0].turns[1]).not.toHaveProperty("selection");
  } finally {
    mockRecent.length = 0;
    mockData.expenses.length = 0;
  }
});
