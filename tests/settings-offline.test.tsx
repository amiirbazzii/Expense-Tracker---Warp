/**
 * Phase-4 settings offline-first flow:
 *  - a settings change persists locally first and enqueues a sync mutation;
 *  - a remount (offline reload) renders the persisted values;
 *  - the server copy hydrates the local record only when nothing is pending.
 */

jest.mock("localforage", () => ({
  createInstance: jest.fn(({ storeName }: { storeName: string }) => {
    const all: Map<string, Map<string, any>> = ((globalThis as any).__settingsStores ??=
      new Map());
    if (!all.has(storeName)) all.set(storeName, new Map());
    const store = () => all.get(storeName)!;
    return {
      getItem: jest.fn(async (key: string) => store().get(key) ?? null),
      setItem: jest.fn(async (key: string, value: any) => {
        store().set(key, JSON.parse(JSON.stringify(value)));
        return value;
      }),
      removeItem: jest.fn(async (key: string) => store().delete(key)),
      clear: jest.fn(async () => store().clear()),
      keys: jest.fn(async () => Array.from(store().keys())),
      ready: jest.fn(() => Promise.resolve()),
    };
  }),
}));

jest.mock("../convex/_generated/api", () => ({
  api: { userSettings: { get: "userSettings:get", update: "userSettings:update" } },
}));

const mockDrainNow = jest.fn().mockResolvedValue(undefined);
jest.mock("../src/lib/sync/SyncEngine", () => ({
  syncEngine: { drainNow: (...args: any[]) => mockDrainNow(...args) },
}));

let mockOnlineSettings: any = undefined; // Convex query result (offline: undefined)
jest.mock("convex/react", () => ({
  useQuery: () => mockOnlineSettings,
  useMutation: () => jest.fn(),
}));

jest.mock("../src/contexts/AuthContext", () => ({
  useAuth: () => ({ token: "token-1", isOfflineMode: true }),
}));

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { SettingsProvider, useSettings } from "../src/contexts/SettingsContext";
import { mutationQueue } from "../src/lib/queue/MutationQueueManager";
import { LanguageSelect } from "@/components/LanguageSelect";
import { LanguageWrapper } from "@/components/LanguageWrapper";
import { useI18n } from "@/i18n/useI18n";
import { getLocalSettings, saveLocalSettings } from "../src/lib/settings/localSettingsStore";

let captured: ReturnType<typeof useSettings>;

function Probe() {
  captured = useSettings();
  const { settings, isLoading } = captured;
  return createElement(
    "div",
    null,
    isLoading ? "loading" : (settings?.currency ?? "none"),
  );
}

const mount = () =>
  render(createElement(SettingsProvider, null, createElement(Probe)));

beforeEach(async () => {
  ((globalThis as any).__settingsStores as Map<string, Map<string, any>>)?.forEach(
    (store) => store.clear(),
  );
  mockOnlineSettings = undefined;
  mockDrainNow.mockClear();
});

describe("settings offline-first", () => {
  it("persists an offline change locally and queues it for sync", async () => {
    mount();
    await waitFor(() => expect(screen.getByText("none")).toBeInTheDocument());

    await act(async () => {
      await captured.updateSettings({ currency: "EUR", calendar: "jalali" });
    });

    expect(screen.getByText("EUR")).toBeInTheDocument();

    // Local record written…
    const stored = await getLocalSettings();
    expect(stored).toMatchObject({ currency: "EUR", calendar: "jalali" });

    // …and the sync mutation is queued with the change.
    const queued = await mutationQueue.getAll();
    const update = queued.find((m) => m.action === "userSettings:update");
    expect(update?.payload).toMatchObject({ currency: "EUR", calendar: "jalali" });
    expect(mockDrainNow).toHaveBeenCalled();
  });

  it("keeps the values after an offline reload (fresh mount, no network)", async () => {
    const first = mount();
    await waitFor(() => expect(screen.getByText("none")).toBeInTheDocument());
    await act(async () => {
      await captured.updateSettings({ currency: "IRR", language: "fa" });
    });
    first.unmount();

    // "Reload": a brand-new provider, still offline (query stays undefined).
    mount();
    await waitFor(() => expect(screen.getByText("IRR")).toBeInTheDocument());
    expect(captured.settings?.language).toBe("fa");
    expect(captured.isLoading).toBe(false);
    expect(captured.isUsingOfflineSettings).toBe(true);
  });

  it("does not let the server copy revert a change that is still queued", async () => {
    mount();
    await waitFor(() => expect(screen.getByText("none")).toBeInTheDocument());
    await act(async () => {
      await captured.updateSettings({ currency: "GBP" });
    });

    // Reconnect: the live query returns the server's stale copy while the
    // update is still in the queue.
    mockOnlineSettings = {
      _id: "srv",
      currency: "USD",
      calendar: "gregorian",
      language: "en",
      updatedAt: 1,
    };
    const remount = mount();
    await waitFor(() => expect(captured.settings?.currency).toBe("GBP"));
    remount.unmount();

    // Once the queue is empty (delivered), the server copy hydrates locally.
    await mutationQueue.clear();
    mockOnlineSettings = { ...mockOnlineSettings, currency: "EUR" };
    mount();
    await waitFor(() => expect(captured.settings?.currency).toBe("EUR"));
    const stored = await getLocalSettings();
    expect(stored?.currency).toBe("EUR");
  });

  it("resolves isLoading offline even when nothing was ever cached", async () => {
    mount();
    await waitFor(() => expect(captured.isLoading).toBe(false));
    expect(captured.settings).toBeNull();
  });
});

describe("language preference", () => {
  function Example() {
    const { t } = useI18n();
    return <span>{t("Add Expense")}</span>;
  }

  function showSelector(compact = false) {
    return render(
      <SettingsProvider>
        <LanguageWrapper>
          <Probe />
          <LanguageSelect compact={compact} />
          <Example />
          <input aria-label="Draft" />
        </LanguageWrapper>
      </SettingsProvider>,
    );
  }

  beforeEach(() => {
    const storage = new Map<string, string>();
    jest.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
    jest.mocked(localStorage.setItem).mockImplementation((key, value) => {
      storage.set(key, value);
    });
  });

  afterEach(() => {
    delete window.spendlySmsPort;
    document.documentElement.removeAttribute("dir");
    document.documentElement.removeAttribute("lang");
    jest.mocked(localStorage.getItem).mockReset();
    jest.mocked(localStorage.setItem).mockReset();
  });

  it("sends the active language to Android when the port connects and on subsequent switches", async () => {
    localStorage.setItem("spendly-language", "fa");
    showSelector(true);
    await screen.findByText("ثبت هزینه");
    const postMessage = jest.fn();
    window.spendlySmsPort = { postMessage } as unknown as MessagePort;
    window.dispatchEvent(new Event("spendly:sms-ready"));
    expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "language", language: "fa" }));
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "language", language: "en" }));
  });

  it("switches direction without discarding a draft and saves only the language change", async () => {
    await saveLocalSettings({ language: "en", calendar: "jalali", currency: "IRR" });
    const first = showSelector();
    await screen.findByText("IRR");
    fireEvent.change(screen.getByLabelText("Draft"), { target: { value: "Payment" } });
    fireEvent.click(screen.getByRole("button", { name: "فارسی" }));
    await screen.findByText("ثبت هزینه");
    expect(document.documentElement).toHaveAttribute("lang", "fa");
    expect(document.documentElement).toHaveAttribute("dir", "rtl");
    expect(screen.getByLabelText("Draft")).toHaveValue("Payment");
    expect(await getLocalSettings()).toMatchObject({ language: "fa", calendar: "jalali", currency: "IRR" });
    await waitFor(() => expect(mockDrainNow).toHaveBeenCalled());
    expect((await mutationQueue.getAll())[0].payload).toEqual({ token: "token-1", language: "fa" });
    first.unmount();

    localStorage.setItem("spendly-language", "en");
    showSelector();
    await screen.findByText("ثبت هزینه");
    expect(screen.getByRole("button", { name: "فارسی" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    await screen.findByText("Add Expense");
    expect(document.documentElement).toHaveAttribute("dir", "ltr");
    expect(document.documentElement).toHaveAttribute("lang", "en");
  });

  it("remembers a login-page choice locally and carries it into a new account's first write", async () => {
    const guest = showSelector(true);
    await screen.findByText("none");
    fireEvent.click(screen.getByRole("button", { name: "فارسی" }));
    expect(screen.getByText("ثبت هزینه")).toBeInTheDocument();
    expect(await mutationQueue.getAll()).toHaveLength(0);
    guest.unmount();
    showSelector();
    await screen.findByText("none");
    expect(screen.getByText("ثبت هزینه")).toBeInTheDocument();
    await act(async () => captured.updateSettings({ currency: "EUR" }));
    expect(await getLocalSettings()).toMatchObject({ currency: "EUR", language: "fa" });
  });
});
