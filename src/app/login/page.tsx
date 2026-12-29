"use client";

import { useI18n } from "@/i18n/useI18n";
import { AccountEntry } from "../AccountEntry";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { ConvexError } from "convex/values";
import { toast } from "sonner";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { connectivity } from "@/lib/connectivity";

export default function LoginPage() {
  const { errorText, t } = useI18n();
  const [isLoading, setIsLoading] = useState(false);
  const isOnline = useOnlineStatus();
  const { login, user } = useAuth();
  const router = useRouter();

  // An in-flight submission owns navigation while the local session resolves.
  useEffect(() => {
    if (user && !isLoading) router.replace("/add");
  }, [user, isLoading, router]);

  const handleSubmit = async (username: string, password: string) => {
    if (!username.trim() || !password.trim()) {
      toast.error(t("Please enter your username and password."));
      return;
    }

    // Check if offline — re-probe first so a stale "offline" reading (e.g.
    // some VPN configurations) never blocks a login that would succeed.
    if (!isOnline && !(await connectivity.verify())) {
      toast.error(t("You're offline. Please connect to the internet to log in."));
      return;
    }

    setIsLoading(true);
    try {
      await login(username.trim(), password);
      toast.success(t("Welcome back!"));
      router.replace("/add");
    } catch (error: unknown) {
      const message = error instanceof ConvexError ? (error.data as { message: string }).message : error instanceof Error ? error.message : "Login failed. Please try again.";
      // The server intentionally returns one generic error for both an unknown
      // username and a wrong password, so we can't (and shouldn't) tell the
      // user which one it was — doing so lets anyone probe for valid accounts.
      if (message.toLowerCase().includes("invalid username or password")) {
        toast.error(t("Invalid username or password. Please try again."));
      } else {
        toast.error(errorText(message));
      }
      setIsLoading(false);
    }
  };

  if (user && !isLoading) return null;
  return <AccountEntry submitting={isLoading} onSubmit={handleSubmit} />;
}
