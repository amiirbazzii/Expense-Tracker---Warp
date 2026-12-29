"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { Button } from "@/components/Button";
import { LanguageSelect } from "@/components/LanguageSelect";
import { useI18n } from "@/i18n/useI18n";

interface EntryProps {
  registering?: boolean;
  submitting: boolean;
  onSubmit: (username: string, password: string, confirmation: string) => void;
}

const fieldClass = "appearance-none rounded-none relative block w-full px-3 py-2 border border-border-default placeholder-ink-tertiary text-ink-primary bg-surface-raised focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent focus:z-10 sm:text-sm";

export function AccountEntry({ registering, submitting, onSubmit }: EntryProps) {
  const { t } = useI18n();
  const { loading } = useAuth();
  const online = useOnlineStatus();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const disabled = loading || submitting;

  return (
    <main className="min-h-screen flex items-center justify-center bg-surface-page px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-md w-full space-y-8"
      >
        <LanguageSelect compact />
        <div>
          <h1 className="mt-6 text-center text-3xl font-extrabold text-ink-primary">
            {registering ? t("Create an Account") : t("Welcome Back")}
          </h1>
          {!loading && !online && (
            <p className="mt-2 text-center text-sm text-sync-syncing bg-sync-syncing/10 p-2 rounded" role="status">
              {t("Connect to the internet to sign in or create an account.")}
            </p>
          )}
          <p className="mt-2 text-center text-sm text-ink-secondary">
            {registering ? t("Already have an account?") : t("New here?")}{" "}
            <Link
              href={registering ? "/login" : "/register"}
              className="font-medium text-ink-link hover:text-ink-link-hover"
              onClick={(event) => {
                if (submitting) event.preventDefault();
              }}
            >
              {registering ? t("Sign in") : t("Create an account")}
            </Link>
          </p>
        </div>

        <form
          method="post"
          className="mt-8 space-y-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (!disabled) onSubmit(username, password, confirmation);
          }}
        >
          <fieldset className="rounded-md shadow-sm -space-y-px" disabled={disabled}>
            <div>
              <label htmlFor="username" className="sr-only">{t("Username")}</label>
              <input
                type="text" name="username" id="username"
                autoComplete="username" autoCapitalize="none" required
                className={`${fieldClass} rounded-t-md`}
                placeholder={t("Username")}
                value={username} onChange={(event) => setUsername(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="password" className="sr-only">{t("Password")}</label>
              <input
                type="password" name="password" id="password"
                autoComplete={registering ? "new-password" : "current-password"} required
                className={registering ? fieldClass : `${fieldClass} rounded-b-md`}
                placeholder={registering ? t("Password (at least 6 characters)") : t("Password")}
                aria-describedby={registering ? "passwordHint" : undefined}
                value={password} onChange={(event) => setPassword(event.target.value)}
              />
              {registering && <span id="passwordHint" className="sr-only">{t("Use at least 6 characters.")}</span>}
            </div>
            {registering && (
              <div>
                <label htmlFor="confirmPassword" className="sr-only">{t("Confirm Password")}</label>
                <input
                  type="password" name="confirmPassword" id="confirmPassword"
                  autoComplete="new-password" required
                  className={`${fieldClass} rounded-b-md`}
                  placeholder={t("Confirm Password")}
                  value={confirmation} onChange={(event) => setConfirmation(event.target.value)}
                />
              </div>
            )}
          </fieldset>

          <Button type="submit" size="medium" className="w-full" disabled={disabled} loading={submitting}>
            {registering ? t("Create account") : t("Sign in")}
          </Button>

          {!registering && (
            <div className="text-center">
              <Link href="/forgot-password" className="font-medium text-ink-link hover:text-ink-link-hover text-sm">
                {t("Forgot Password?")}
              </Link>
            </div>
          )}
        </form>
      </motion.div>
    </main>
  );
}
