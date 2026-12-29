"use client";

import { useI18n } from "@/i18n/useI18n";
import { LanguageSelect } from "@/components/LanguageSelect";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { ConvexError } from "convex/values";
import { motion } from "framer-motion";
import { toast } from "sonner";
import Link from "next/link";
import { Button } from "@/components/Button";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { connectivity } from "@/lib/connectivity";

export default function LoginPage() {
  const { errorText, t } = useI18n();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const isOnline = useOnlineStatus();
  const { login, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (user) {
      router.replace("/add");
    }
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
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
      router.push("/add");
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
    } finally {
      setIsLoading(false);
    }
  };

  if (user) {
    return null;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-page px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-md w-full space-y-8"
      >
        <LanguageSelect compact />
        <div>
          <h2 className="mt-6 text-center text-3xl font-extrabold text-ink-primary">
            {t("Welcome Back")}
          </h2>
          {mounted && !isOnline && (
            <div className="mt-2 text-center text-sm text-sync-syncing bg-sync-syncing/10 p-2 rounded">
              {t("📱 Offline Mode - Using cached credentials")}
            </div>
          )}
          <p className="mt-2 text-center text-sm text-ink-secondary">
            {t("New here?")}{" "}
            <Link
              href="/register"
              className="font-medium text-ink-link hover:text-ink-link-hover"
            >
              {t("Create an account")}
            </Link>
          </p>
        </div>
        {/* Block native submission before React attaches the submit handler. */}
        <form method="post" className="mt-8 space-y-6" onSubmit={handleSubmit}>
          <div className="rounded-md shadow-sm -space-y-px">
            <div>
              <label htmlFor="username" className="sr-only">
                {t("Username")}
              </label>
              <input
                id="username"
                name="username"
                type="text"
                required
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-border-default placeholder-ink-tertiary text-ink-primary bg-surface-raised rounded-t-md focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent focus:z-10 sm:text-sm"
                placeholder={t("Username")}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={!mounted || isLoading}
              />
            </div>
            <div>
              <label htmlFor="password" className="sr-only">
                {t("Password")}
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-border-default placeholder-ink-tertiary text-ink-primary bg-surface-raised rounded-b-md focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent focus:z-10 sm:text-sm"
                placeholder={t("Password")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={!mounted || isLoading}
              />
            </div>
          </div>

          <div>
            <Button
              type="submit"
              size="medium"
              disabled={!mounted || isLoading}
              loading={isLoading}
              className="w-full"
            >
              {t("Sign in")}
            </Button>
          </div>

          <div className="text-center">
            <Link
              href="/forgot-password"
              className="font-medium text-ink-link hover:text-ink-link-hover text-sm"
            >
              {t("Forgot Password?")}
            </Link>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
