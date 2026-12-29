"use client";

import { useI18n } from "@/i18n/useI18n";
import { LanguageSelect } from "@/components/LanguageSelect";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { ConvexError } from "convex/values";
import { motion } from "framer-motion";
import { toast } from "sonner";
import Link from "next/link";
import { Button } from "@/components/Button";

export default function RegisterPage() {
  const { errorText, t } = useI18n();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { register, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    setMounted(true);
  }, []);

  // Set the moment registration starts, so the "already signed in" redirect
  // below cannot fire for the account we are in the middle of creating.
  // A ref, not state: it has to be readable synchronously by an effect that
  // may run before any re-render.
  const headingToOnboarding = useRef(false);

  // Someone who is already signed in has no business on this page — send them
  // into the app. Skipped right after registering, because that flow owns the
  // navigation (to /onboarding) and this would otherwise race it: `register()`
  // sets the token, the getCurrentUser query resolves `user` a moment later,
  // and this effect replaced the onboarding route with /add before it ever
  // rendered. That is why new users never saw onboarding.
  useEffect(() => {
    if (user && !headingToOnboarding.current) {
      router.replace("/add");
    }
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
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

    setIsLoading(true);
    headingToOnboarding.current = true;
    try {
      await register(username.trim(), password);
      toast.success(t("Welcome! Your account has been created successfully."));
      // replace, not push: signing up should not leave the register form in
      // history behind the onboarding screen.
      router.replace("/onboarding");
    } catch (error: unknown) {
      // Registration failed — this page is live again, so re-arm the redirect.
      headingToOnboarding.current = false;
      const message = error instanceof ConvexError ? (error.data as { message: string }).message : error instanceof Error ? error.message : "Account creation failed. Please try again.";
      if (message.toLowerCase().includes("username already exists")) {
        toast.error(t("This username is already taken. Please choose another or sign in."));
      } else {
        toast.error(errorText(message));
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (user && !headingToOnboarding.current) {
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
            {t("Create an Account")}
          </h2>
          <p className="mt-2 text-center text-sm text-ink-secondary">
            {t("Already have an account?")}{" "}
            <Link
              href="/login"
              className="font-medium text-ink-link hover:text-ink-link-hover"
            >
              {t("Sign in")}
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
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-border-default placeholder-ink-tertiary text-ink-primary bg-surface-raised focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent focus:z-10 sm:text-sm"
                placeholder={t("Password (at least 6 characters)")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={!mounted || isLoading}
              />
            </div>
            <div>
              <label htmlFor="confirmPassword" className="sr-only">
                {t("Confirm Password")}
              </label>
              <input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                required
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-border-default placeholder-ink-tertiary text-ink-primary bg-surface-raised rounded-b-md focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent focus:z-10 sm:text-sm"
                placeholder={t("Confirm Password")}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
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
              {t("Create account")}
            </Button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
