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

export default function RegisterPage() {
  const { errorText, t } = useI18n();
  const [isLoading, setIsLoading] = useState(false);
  const isOnline = useOnlineStatus();
  const { register, user } = useAuth();
  const router = useRouter();

  // An in-flight submission owns navigation while the local session resolves.
  useEffect(() => {
    if (user && !isLoading) router.replace("/add");
  }, [user, isLoading, router]);

  const handleSubmit = async (username: string, password: string, confirmPassword: string) => {
    if (!username.trim() || !password.trim() || !confirmPassword.trim()) {
      toast.error(t("Please fill out all fields to continue."));
      return;
    }

    if (password !== confirmPassword) {
      toast.error(t("The passwords you entered do not match. Please try again."));
      return;
    }

    if (password.length < 6) {
      toast.error(t("For security, your password must be at least 6 characters long."));
      return;
    }

    if (!isOnline && !(await connectivity.verify())) {
      toast.error(t("Connect to the internet to sign in or create an account."));
      return;
    }

    setIsLoading(true);
    try {
      await register(username.trim(), password);
      router.replace("/onboarding");
    } catch (error: unknown) {
      const message = error instanceof ConvexError ? (error.data as { message: string }).message : error instanceof Error ? error.message : "Account creation failed. Please try again.";
      if (message.toLowerCase().includes("username already exists")) {
        toast.error(t("This username is already taken. Please choose another or sign in."));
      } else {
        toast.error(errorText(message));
      }
      setIsLoading(false);
    }
  };

  if (user && !isLoading) return null;
  return <AccountEntry registering submitting={isLoading} onSubmit={handleSubmit} />;
}
