"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useAuth } from "@/contexts/AuthContext";
import { pendingStep } from "@/lib/onboarding";
import Onboarding from "./onboarding/Screen";
import Add from "./add/Screen";
import Report from "./dashboard/Screen";
import Settings from "./settings/Screen";
import Cards from "./cards/Screen";
import Investments from "./investments/Screen";
import Loans from "./loans/Screen";
import EditExpense from "./expenses/edit/Screen";
import EditIncome from "./income/edit/Screen";
import AskAI from "./ask-ai/Screen";

// Every authenticated entry point loads the same client bundle. Switching
// screens then needs neither a route payload nor a new JavaScript chunk.
const screens = {
  "/onboarding": Onboarding,
  "/add": Add,
  "/dashboard": Report,
  "/settings": Settings,
  "/cards": Cards,
  "/loans": Loans,
  "/investments": Investments,
  "/expenses/edit": EditExpense,
  "/income/edit": EditIncome,
  "/ask-ai": AskAI,
};

export type AppPath = keyof typeof screens;

export default function AppShell() {
  return (
    <ProtectedRoute>
      <ActiveScreen />
    </ProtectedRoute>
  );
}

// Mount after local session restoration, once Next has attached its history
// listeners. A replaceState during initial hydration can leave a stale pathname.
function ActiveScreen() {
  const pathname = usePathname();
  const { user } = useAuth();
  // Both the Android host and the offline splash open /add on a cold start.
  const resumeSetup = pathname === "/add" && !!user && !!pendingStep(user._id);

  // Legacy shortcuts still open directly from the installed app.
  useEffect(() => {
    if (resumeSetup) {
      window.history.replaceState(null, "", "/onboarding");
    } else if (pathname === "/income" || pathname === "/expenses") {
      const tab = pathname === "/income" ? "income" : "expense";
      window.history.replaceState(null, "", `/add?tab=${tab}`);
    }
  }, [pathname, resumeSetup]);

  if (resumeSetup) return null;
  const Screen = screens[pathname as AppPath];
  return Screen ? <Screen /> : null;
}
