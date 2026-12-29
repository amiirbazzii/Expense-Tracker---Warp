// Only newly registered accounts should resume setup on launch. An empty
// local card list can also mean a returning account is still syncing.
export type SetupStep = "preferences" | "cards";

export function pendingStep(userId: string): SetupStep | null {
  try {
    const step = localStorage.getItem(`spendly-setup:${userId}`);
    return step === "preferences" || step === "cards" ? step : null;
  } catch {
    return null;
  }
}

export function rememberStep(userId: string, step: SetupStep | null) {
  try {
    const key = `spendly-setup:${userId}`;
    if (step) localStorage.setItem(key, step);
    else localStorage.removeItem(key);
  } catch {
    // Setup can still finish in this tab if storage is unavailable.
  }
}
