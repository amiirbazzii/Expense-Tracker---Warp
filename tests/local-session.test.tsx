import { act, render, screen } from "@testing-library/react";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";

let mockServerUser: undefined | null | { _id: string; username: string };
const mockClear = jest.fn(async () => {});
jest.mock("convex/react", () => ({
  useQuery: (_query: unknown, args: unknown) => args === "skip" ? undefined : mockServerUser,
  useMutation: () => jest.fn(),
}));
jest.mock("../convex/_generated/api", () => ({ api: { auth: {} } }));
jest.mock("@/hooks/useOnlineStatus", () => ({ useOnlineStatus: () => true }));
jest.mock("@/lib/localDataReset", () => ({}));
jest.mock("@/lib/sync/SyncEngine", () => ({}));
jest.mock("@/lib/auth/OfflineTokenManager", () => ({
  offlineTokenManager: {
    validateToken: async () => ({
      isValid: true,
      token: { userId: "one", username: "cached" },
    }),
    getDecryptedAuthToken: async () => "saved",
    clearToken: () => mockClear(),
  },
}));

function Session() {
  const { user, token, loading } = useAuth();
  return <p>{loading ? "wait" : user?.username ?? "signed out"} / {token}</p>;
}

test("local identity is ready before server validation and revoked on an explicit rejection", async () => {
  jest.useFakeTimers();
  try {
    const view = () => <AuthProvider><Session /></AuthProvider>;
    const { rerender } = render(view());
    await act(async () => {});
    expect(screen.getByText("cached / saved")).toBeInTheDocument();
    mockServerUser = null;
    rerender(view());
    await act(async () => {});
    expect(mockClear).toHaveBeenCalledTimes(1);
    expect(screen.getByText("signed out /")).toBeInTheDocument();
    await jest.advanceTimersByTimeAsync(0);
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});
